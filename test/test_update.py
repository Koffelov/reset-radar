# © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
import io
import json
import unittest
from contextlib import redirect_stdout
from datetime import UTC, datetime, timedelta
from unittest.mock import patch

from monitor import update


NOW = datetime(2026, 12, 27, 2, 39, tzinfo=UTC)
TIBO = "thsottiaux"
LATEST = "2026-12-27T01:21:52Z"
AVATAR = "https://pbs.twimg.com/profile_images/1234567890/Ab-3_efG_normal.jpg"
BASE = {
    "schema": 1,
    "attempted": LATEST,
    "sources": {TIBO: {"ok": True, "checked": LATEST, "latest": LATEST, "via": "old"}},
    "posts": [{
        "id": "1", "author": TIBO, "published": LATEST,
        "events": [{"kind": "done", "at": LATEST, "plan": "Plus", "summary": "Сброс Plus."}],
    }],
}


def post(handle, id, text, published=LATEST):
    return {"id": id, "author": handle, "text": text, "published": published}


def refresh(fetcher, base=BASE):
    with redirect_stdout(io.StringIO()):
        return update.refresh(base, NOW, fetcher)


def outage(handle):
    raise RuntimeError(f"No feed for {handle}")


class RefreshTests(unittest.TestCase):
    def test_deadline_crossing_bypasses_the_normal_wait_only_once(self):
        deadline = NOW + timedelta(minutes=10)
        sources = {h: {"ok": True, "checked": update.iso(NOW)} for h in update.HANDLES}
        event = {"kind": "announced", "at": update.iso(deadline)}
        report = {"sources": sources, "posts": [{"author": TIBO, "events": [event]}]}
        self.assertFalse(update.refresh_due(report, NOW))
        self.assertTrue(update.refresh_due(report, deadline))
        sources[TIBO]["checked"] = update.iso(deadline)
        self.assertFalse(update.refresh_due(report, deadline + timedelta(minutes=1)))
        sources[TIBO]["checked"] = update.iso(NOW)
        event["kind"] = "hint"
        self.assertFalse(update.refresh_due(report, deadline))

    def test_reviewed_reply_survives_missing_rss_without_faking_a_feed_check(self):
        then = datetime(2026, 12, 28, 0, 4, 56, tzinfo=UTC)
        self.assertEqual(list(update.reviewed_posts(then - timedelta(seconds=1))), [])
        with redirect_stdout(io.StringIO()):
            report = update.refresh(BASE, then, outage)
            self.assertEqual(update.refresh(report, then, outage), report)
        reply = report["posts"][0]
        self.assertEqual(reply["id"], "2137338978378641753")
        self.assertEqual(reply["published"], "2026-12-28T00:04:56Z")
        event, = reply["events"]
        self.assertEqual((event["kind"], event["at"], event["plan"]),
                         ("done", "2026-12-28T00:00:00Z", ""))
        self.assertFalse(report["sources"][TIBO]["ok"])
        self.assertEqual(report["sources"][TIBO]["checked"], LATEST)
        report["sources"] = {h: {"ok": True, "checked": update.iso(then)} for h in update.HANDLES}
        self.assertFalse(update.refresh_due(report, then))
        self.assertTrue(update.refresh_due({**report, "posts": BASE["posts"]}, then))
        with patch.object(update, "EXCLUDED_IDS", {reply["id"]}):
            self.assertEqual(list(update.reviewed_posts(then)), [])
        with redirect_stdout(io.StringIO()):
            expired = update.refresh(report, then + timedelta(days=91), outage)
        self.assertEqual(expired["posts"], [])

    def test_schedule_skips_only_recent_successful_checks(self):
        sources = {h: {"ok": True, "checked": update.iso(NOW)} for h in update.HANDLES}
        report = {"sources": sources}
        self.assertFalse(update.refresh_due(report, NOW + timedelta(minutes=49)))
        self.assertTrue(update.refresh_due(report, NOW + timedelta(minutes=50)))
        self.assertTrue(update.refresh_due(report, NOW - timedelta(seconds=1)))
        for invalid in [None, {}, {"ok": False, "checked": update.iso(NOW)},
                        {"ok": True, "checked": "bad date"}, {"ok": True, "checked": LATEST}]:
            with self.subTest(source=invalid):
                sources[TIBO] = invalid
                self.assertTrue(update.refresh_due(report, NOW))

    @patch.object(update, "SNAPSHOT")
    @patch.object(update, "refresh")
    @patch.object(update, "previous")
    def test_skipped_schedule_never_writes_or_fetches_feeds(self, previous, fetch, snapshot):
        now = datetime.now(UTC)
        previous.return_value = {
            "sources": {h: {"ok": True, "checked": update.iso(now)} for h in update.HANDLES},
            "posts": list(update.reviewed_posts(now)),
        }
        with patch("sys.argv", ["update", "--resume", "--if-due"]), redirect_stdout(io.StringIO()):
            update.main()
        fetch.assert_not_called()
        snapshot.write_text.assert_not_called()

    @patch.object(update, "EXCLUDED_IDS", frozenset({"1"}))
    def test_removed_item_does_not_return_from_feed_or_backup(self):
        def reappear(handle):
            return [post(handle, "1", "Codex reset landed.")], "feed", None
        self.assertEqual(refresh(outage)["posts"], [])
        self.assertEqual(refresh(reappear)["posts"], [])

    def test_outage_preserves_history_and_last_success(self):
        report = refresh(outage)
        self.assertEqual(report["posts"], BASE["posts"])
        self.assertEqual(report["attempted"], update.iso(NOW))
        self.assertEqual(report["sources"][TIBO], {**BASE["sources"][TIBO], "ok": False})
        self.assertTrue(BASE["sources"][TIBO]["ok"])
        self.assertEqual(set(report["sources"]), set(update.HANDLES))
        self.assertFalse(any(s["ok"] for s in report["sources"].values()))

    def test_partial_outage_and_repeat_run(self):
        def fetch(handle):
            if handle != "OpenAI":
                return outage(handle)
            return [
                post(handle, "2", "Codex reset tomorrow at 4pm PST.", "2026-12-27T02:15:00Z"),
                post(handle, "3", "Unrelated content", "2026-12-27T02:10:00Z"),
                post(TIBO, "4", "Reset landed."),
            ], "mirror", None

        report = refresh(fetch)
        self.assertEqual(refresh(fetch, report), report)
        self.assertEqual([p["id"] for p in report["posts"]], ["2", "1"])
        self.assertNotIn("text", report["posts"][0])
        self.assertEqual(report["posts"][0]["events"][0]["at"], "2026-12-28T00:00:00Z")
        self.assertEqual(report["sources"]["OpenAI"], {
            "ok": True, "checked": update.iso(NOW), "latest": "2026-12-27T02:15:00Z",
            "via": "mirror",
        })
        self.assertFalse(report["sources"][TIBO]["ok"])

    def test_older_mirror_cannot_advance_last_success(self):
        def fetch(handle):
            if handle != TIBO:
                return outage(handle)
            return [post(TIBO, "5", "Hello", "2026-12-26T17:00:00Z")], "stale", None

        report = refresh(fetch)
        self.assertEqual(report["sources"][TIBO], {**BASE["sources"][TIBO], "ok": False})
        self.assertEqual(report["posts"], BASE["posts"])

    def test_only_valid_avatars_from_current_reports_replace_previous_value(self):
        def profile(avatar, published=LATEST):
            def fetch(handle):
                if handle != TIBO:
                    return outage(handle)
                return [post(TIBO, "6", "Hello", published)], "ruf.st", avatar
            return fetch

        report = refresh(profile(AVATAR))
        self.assertEqual(report["sources"][TIBO]["avatar"], AVATAR)
        self.assertNotIn("avatar", report["sources"]["OpenAI"])
        newer = AVATAR.replace("Ab-3", "xyz")
        for attempt in [outage, profile(None), profile("https://other.invalid/test.jpg"),
                        profile(newer, "2026-12-26T17:00:00Z")]:
            self.assertEqual(refresh(attempt, report)["sources"][TIBO]["avatar"], AVATAR)
        self.assertEqual(refresh(profile(newer), report)["sources"][TIBO]["avatar"], newer)
        report["sources"][TIBO]["avatar"] = "https://other.invalid/fake.jpg"
        self.assertNotIn("avatar", refresh(outage, report)["sources"][TIBO])

    def test_removes_expired_history_from_snapshot_and_feed(self):
        cutoff = NOW - timedelta(days=update.ROLLING_DAYS)
        old = update.iso(cutoff - timedelta(seconds=1))
        base = {**BASE, "posts": [
            {**BASE["posts"][0], "id": "6", "published": update.iso(cutoff)},
            {**BASE["posts"][0], "id": "7", "published": old},
        ]}

        def fetch(handle):
            if handle != "OpenAIDevs":
                return outage(handle)
            return [post(handle, "8", "Codex reset landed.", old)], "archive", None

        self.assertEqual([p["id"] for p in refresh(fetch, base)["posts"]], ["6"])

    @patch.object(update.time, "sleep")
    @patch.object(update, "urlopen")
    def test_previous_retries_before_accepting_a_valid_snapshot(self, read, sleep):
        read.side_effect = [
            TimeoutError(), io.BytesIO(b"not JSON"), io.BytesIO(json.dumps(BASE).encode())
        ]
        self.assertEqual(update.previous(), BASE)
        self.assertEqual(read.call_count, 3)
        self.assertEqual(sleep.call_count, 2)

    @patch.object(update.time, "sleep")
    @patch.object(update, "urlopen")
    def test_invalid_prior_snapshot_fails_closed(self, read, sleep):
        for invalid in [[], {"schema": 1, "posts": []}, {**BASE, "schema": 2}, {**BASE, "posts": {}}]:
            with self.subTest(data=invalid):
                read.reset_mock()
                sleep.reset_mock()
                read.side_effect = [io.BytesIO(json.dumps(invalid).encode()) for _ in range(3)]
                with self.assertRaises(RuntimeError):
                    update.previous()
                self.assertEqual(read.call_count, 3)
                self.assertEqual(sleep.call_count, 2)
