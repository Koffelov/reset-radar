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
        self.assertNotIn(reply["id"], {p["id"] for p in expired["posts"]})

    def test_observation_replaces_the_announcement_once_even_during_an_outage(self):
        observed = datetime.fromisoformat("2026-12-28T23:32:26Z")
        before = observed - timedelta(seconds=1)
        post_id = "2137685978311720999"
        with redirect_stdout(io.StringIO()):
            archive = update.refresh(BASE, before, outage)
        announcement = archive["posts"][0]
        self.assertEqual(announcement["id"], post_id)
        self.assertEqual(announcement["published"], "2026-12-28T23:03:48Z")
        event, = announcement["events"]
        self.assertEqual((event["kind"], event["at"]), ("announced", "2026-12-29T00:00:00Z"))
        archive["sources"] = {h: {"ok": True, "checked": update.iso(before)} for h in update.HANDLES}
        self.assertFalse(update.refresh_due(archive, before))
        self.assertTrue(update.refresh_due(archive, observed))
        with redirect_stdout(io.StringIO()):
            report = update.refresh(archive, observed, outage)
            self.assertEqual(update.refresh(report, observed, outage), report)
        self.assertFalse(report["sources"][TIBO]["ok"])
        reset, = [p for p in report["posts"] if p["id"] == post_id]
        event, = reset["events"]
        self.assertEqual((event["kind"], event["at"], event["plan"], event["via"]),
                         ("done", update.iso(observed), "", "LunarWerx"))

        def replay(handle):
            if handle != TIBO:
                return outage(handle)
            return [post(TIBO, post_id, "Reset by 4pm PST.", announcement["published"])], "feed", None

        with redirect_stdout(io.StringIO()):
            self.assertEqual(update.refresh(report, observed, replay)["posts"], report["posts"])
            self.assertEqual(update.refresh(report, before, outage)["posts"], archive["posts"])

    def test_reviewed_next_day_reply_backfilled_only_after_publication(self):
        published = datetime.fromisoformat("2026-12-29T00:58:05Z")
        reply_id = "2137714741552595054"
        with redirect_stdout(io.StringIO()):
            report = update.refresh(BASE, published, outage)
            earlier = update.refresh(report, published - timedelta(seconds=1), outage)
        self.assertNotIn(reply_id, {p["id"] for p in earlier["posts"]})
        self.assertEqual(report["posts"][0]["id"], reply_id)
        event, = report["posts"][0]["events"]
        self.assertEqual((event["kind"], event["at"]), ("announced", None))
        self.assertEqual(event["window"], ["2026-12-29T08:00:00Z", "2026-12-30T08:00:00Z"])
        self.assertFalse(report["sources"][TIBO]["ok"])

    def test_holiday_rollout_is_observed_before_6pm_pst_during_an_rss_outage(self):
        post_id = "2138086935554113935"
        published = datetime.fromisoformat("2026-12-30T01:37:03Z")
        observed = datetime.fromisoformat("2026-12-30T01:42:00Z")
        with redirect_stdout(io.StringIO()):
            before = update.refresh(BASE, published - timedelta(seconds=1), outage)
            announced = update.refresh(before, published, outage)
            pending = update.refresh(announced, observed - timedelta(seconds=1), outage)
            completed = update.refresh(pending, observed, outage)
            repeated = update.refresh(completed, observed + timedelta(hours=1), outage)

        self.assertNotIn(post_id, {p["id"] for p in before["posts"]})
        for report in (announced, pending):
            entry, = [p for p in report["posts"] if p["id"] == post_id]
            self.assertEqual(entry["published"], update.iso(published))
            event, = entry["events"]
            self.assertIs(event["pause"], True)
            self.assertEqual((event["kind"], event["at"]), ("announced", "2026-12-30T02:00:00Z"))
        reset, = [p for p in completed["posts"] if p["id"] == post_id]
        event, = reset["events"]
        self.assertIs(event["pause"], True)
        self.assertEqual((event["kind"], event["at"], event["plan"], event["via"]),
                         ("done", update.iso(observed), "", "Reset Alerts"))
        self.assertEqual([p for p in repeated["posts"] if p["id"] == post_id], [reset])
        for report in (before, announced, pending, completed, repeated):
            self.assertEqual(report["sources"][TIBO], {**BASE["sources"][TIBO], "ok": False})

    def test_migrate_a_pre_pause_snapshot_even_if_rss_is_down(self):
        now = datetime.fromisoformat("2026-12-30T02:05:00Z")
        for via in ("Reset Alerts", "LunarWerx"):
            with self.subTest(via=via), redirect_stdout(io.StringIO()):
                archive = update.refresh(BASE, now, outage)
                archive["sources"] = {h: {"ok": True, "checked": update.iso(now)} for h in update.HANDLES}
                measured = archive["posts"][0]["events"][0]
                measured.pop("pause")
                measured["via"] = via
                self.assertTrue(update.refresh_due(archive, now))
                migrated = update.refresh(archive, now, outage)
                self.assertEqual(migrated["posts"][0]["events"], [{**measured, "pause": True}])
                self.assertNotIn("pause", measured)
                self.assertEqual(update.refresh(migrated, now, outage), migrated)
                migrated["sources"] = archive["sources"]
                self.assertFalse(update.refresh_due(migrated, now))

    def test_rss_can_add_a_pause_to_a_measurement_without_replacing_its_time(self):
        def replay(handle):
            return [post(handle, "1", "Reset landed. Last one for a bit.")], "feed", None

        measured = {"kind": "done", "at": "2026-12-27T01:30:00Z", "plan": "", "via": "LunarWerx"}
        old = {**BASE, "posts": [{**BASE["posts"][0], "events": [measured]}]}
        new = refresh(replay, old)
        self.assertEqual(new["posts"][0]["events"], [{**measured, "pause": True}])
        self.assertNotIn("pause", measured)

    def test_schedule_skips_only_recent_successful_checks(self):
        sources = {h: {"ok": True, "checked": update.iso(NOW)} for h in update.HANDLES}
        report = {"sources": sources}
        self.assertFalse(update.refresh_due(report, NOW + timedelta(minutes=14, seconds=59)))
        self.assertTrue(update.refresh_due(report, NOW + timedelta(minutes=15)))
        self.assertTrue(update.refresh_due(report, NOW - timedelta(seconds=1)))
        for invalid in [None, {}, {"ok": False, "checked": update.iso(NOW)},
                        {"ok": True, "checked": "bad date"}, {"ok": True, "checked": LATEST}]:
            with self.subTest(source=invalid):
                sources[TIBO] = invalid
                self.assertTrue(update.refresh_due(report, NOW))

    def test_rss_and_reviewed_replies_cannot_undo_a_lunarwerx_observation(self):
        then = datetime.fromisoformat("2026-12-29T15:00:00Z")
        observed = {"kind": "done", "at": update.iso(then), "plan": "",
                    "summary": "Сброс лимитов Codex.", "via": "LunarWerx"}
        original = post(TIBO, "23", "Extra reset tomorrow.", "2026-12-29T01:00:00Z")
        reply = post(TIBO, "2137714741552595054", "We will reset again tomorrow", "2026-12-29T00:58:05Z")
        saved = [{k: p[k] for k in ("author", "published", "id")} | {"events": [observed]}
                 for p in (original, reply)]

        def replay(handle):
            if handle == TIBO:
                return [original, reply], "feed", None
            return [post(handle, "2", "Hello")], "feed", None

        with redirect_stdout(io.StringIO()):
            report = update.refresh({**BASE, "posts": saved}, then, replay)
        self.assertEqual(report["posts"][:2], saved)
        self.assertFalse(update.refresh_due(report, then))
        self.assertNotIn("excludedIds", report)
        with patch.object(update, "EXCLUDED_IDS", {original["id"], reply["id"]}):
            self.assertTrue(update.refresh_due(report, then))
            with redirect_stdout(io.StringIO()):
                filtered = update.refresh(report, then, replay)
            self.assertEqual(filtered["excludedIds"], sorted(update.EXCLUDED_IDS))
            self.assertFalse(update.EXCLUDED_IDS.intersection(p["id"] for p in filtered["posts"]))
            self.assertFalse(update.refresh_due(filtered, then))
        self.assertTrue(update.refresh_due(filtered, then))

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
