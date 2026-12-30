# © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
import unittest

from monitor.rules import analyze, rollout_deadline


def parse(text, published="2026-12-27T01:21:52Z", author="thsottiaux", id="1"):
    return analyze(dict(id=id, author=author, text=text, published=published))


class TestRules(unittest.TestCase):
    def test_explicit_pause_signal_is_independent_of_a_reset(self):
        for text in ("No more Codex resets for now.", "This was the last reset for a while!",
                     "There will be no more resets for some time.", "Codex reset. Last one for a bit.",
                     "We’re pausing global resets for a bit.", "Final holiday reset for a little while."):
            with self.subTest(text=text):
                event, = parse(text)
                self.assertEqual((event["kind"], event["at"], event["plan"]), ("pause", None, ""))
                self.assertIs(event["pause"], True)
        for text, kind in [
            ("Reset landed. Last one for a bit, enjoy!", "done"),
            ("We just reset Codex limits. No more resets for a while.", "done"),
            ("Reset by 4pm PST tomorrow. This is the last one for a while.", "announced"),
            ("We will reset again tomorrow. Last one for now.", "announced"),
        ]:
            with self.subTest(text=text):
                event, = parse(text)
                self.assertEqual(event["kind"], kind)
                self.assertIs(event["pause"], True)
        message = {"author": "thsottiaux", "id": "test", "published": "2026-12-30T01:37:03Z",
                   "text": "OK. We’re going, will be propagated by 6pm PST. Last one for a bit."}
        self.assertEqual(analyze(message), [])
        promise = {"author": "thsottiaux", "published": "2026-12-29T00:58:05Z",
                   "events": parse("We will reset again tomorrow", "2026-12-29T00:58:05Z")}
        event, = rollout_deadline(message, [promise])
        self.assertIs(event["pause"], True)

    def test_ambiguous_or_limited_statements_do_not_lower_the_gauge(self):
        for text in (
            "Last one for a bit.", "My password reset landed. Last one for a bit.",
            "It's not the last reset for a while.", "Last reset for a bit?",
            "Maybe the last Codex reset for now.", "RT @x: No more Codex resets for now.",
            "API reset landed. Last one for a bit.", "Codex reset landed for Plus. Last one for now.",
            "Reset landed. Last one for a bit, for Pro.", "I saw a Claude reset. Last one for now.",
            "No more banked resets for now.", "This was not a reset. Last one for now.",
            "We won't pause resets for a while.", "No reset tomorrow.",
            "We might reset. Last one for a while.", "I will post a video. Last one for now.",
        ):
            with self.subTest(text=text):
                self.assertFalse(any(e.get("pause") for e in parse(text)))
        self.assertEqual(parse("No more Codex resets for now.", author="OpenAI"), [])

    def test_rollout_without_reset_needs_an_open_promise_and_only_supplies_a_deadline(self):
        message = {"author": "thsottiaux", "id": "test", "published": "2026-12-30T01:37:03Z",
                   "text": "OK. We’re going, will be propagated by 6pm PST."}
        day = "2026-12-29T00:58:05Z"
        promise = {"author": "thsottiaux", "published": day,
                   "events": parse("We will reset again tomorrow", day)}
        self.assertEqual(analyze(message), [])
        self.assertEqual(rollout_deadline(message, []), [])
        event, = rollout_deadline(message, [promise])
        self.assertEqual((event["kind"], event["at"]), ("announced", "2026-12-30T02:00:00Z"))
        for change in ({"author": "OpenAI"}, {"published": "2026-12-31T01:37:03Z"},
                       {"text": "We're going, will be propagated by 6pm PST for Pro."},
                       {"text": "When is a good time?"}):
            self.assertEqual(rollout_deadline({**message, **change}, [promise]), [])
        for kind in ("done", "cancelled"):
            later = {**promise, "published": "2026-12-30T01:00:00Z", "events": [{"kind": kind}]}
            self.assertEqual(rollout_deadline(message, [promise, later]), [])

    def test_explicit_quota_changes(self):
        for text, plan in [
            ("We’ve increased Codex usage limits for Plus and Pro.", "Plus, Pro"),
            ("Codex rate limits have been doubled!", ""),
            ("We just raised the weekly limits for Codex.", ""),
            ("New Codex quota is now live for Business.", "Business"),
            ("New Codex quota now available.", ""),
            ("We've added a new quota for Codex.", ""),
            ("Codex users now have higher 5-hour limits.", ""),
        ]:
            for author in ("thsottiaux", "OpenAI", "OpenAIDevs"):
                with self.subTest(text=text, author=author):
                    event, = parse(text, author=author)
                    self.assertEqual((event["kind"], event["at"], event["plan"]), ("quota", None, plan))
                    self.assertIn("Codex", event["summary"])
                    self.assertRegex(event["summary"], "[А-Яа-я]")
                    self.assertNotRegex(event["summary"], "[0-9]")

    def test_quota_scope_and_uncertainty(self):
        for text in [
            "We raised usage limits.", "We increased Codex API limits.",
            "We increased limits for Codex subscriptions.", "Codex now has higher limits for Claude.",
            "Codex shipped. We increased ChatGPT limits.", "Can Codex limits be raised?",
            "Codex limits doubled?", "We haven't doubled Codex limits.", "Maybe Codex limits doubled.",
            "We plan to increase Codex limits.", "New Codex quota is coming soon.",
            "We increased Codex limits only if you upgrade.", "RT @x: Codex limits doubled.",
            "We added a new Codex subscription.", "Your Codex quota is exhausted.",
            "Codex limits increased latency.", "Codex limits doubled last year.",
        ]:
            with self.subTest(text=text):
                self.assertEqual(parse(text), [])
        self.assertEqual(parse("Codex limits doubled!", author="another"), [])
        self.assertEqual(parse("We increased Codex limits. Reset landed.")[0]["kind"], "done")

    def test_screenshot_contains_two_distinct_claims(self):
        confirmed, announced = parse("", id="2136995950824673692")
        for item in (confirmed, announced):
            self.assertEqual(set(item), {"kind", "at", "plan", "summary"})
            self.assertRegex(item["summary"], "[А-Яа-я]")
        self.assertEqual(confirmed["kind"], "done")
        self.assertEqual(confirmed["at"], "2026-12-27T01:21:52Z")
        self.assertEqual(confirmed["plan"], "Plus")
        self.assertEqual(announced["kind"], "announced")
        self.assertEqual(announced["at"], "2026-12-28T00:00:00Z")
        self.assertEqual(announced["plan"], "")

    def test_reviewed_announcements_and_hints(self):
        for id, kinds in {
            "2136713824992731588": ["hint"],
            "2136595292728484104": ["done", "announced"],
            "2134162240869916889": ["announced"],
            "2134413765903069224": ["done"],
            "2131494304573215049": ["announced"],
            "2131602423676641488": ["done"],
        }.items():
            with self.subTest(id=id):
                self.assertEqual([x["kind"] for x in parse("", id=id)], kinds)
        self.assertIsNone(parse("", id="2136713824992731588")[0]["at"])
        self.assertEqual(parse("", id="2136995950824673692", author="OpenAI"), [])

    def test_california_calendar(self):
        for text, published, expected in [
            ("Reset landing tomorrow by 4pm PST.", "2026-12-27T01:21:52Z", "2026-12-28T00:00:00Z"),
            ("Reset lands before 1pm PST today. Hope you have a fabulous day.",
             "2026-12-25T19:39:35Z", "2026-12-25T21:00:00Z"),
            ("Reset tomorrow at 4 pm PDT!", "2026-07-07T00:10:00Z", "2026-07-07T23:00:00Z"),
            ("Reset by 12:30 PM PT tomorrow.", "2026-03-08T00:00:00Z", "2026-03-08T19:30:00Z"),
            ("Reset tomorrow at 16:10 PT", "2026-11-01T04:00:00Z", "2026-11-02T00:10:00Z"),
            ("Reset tomorrow at 12am PST!", "2026-12-31T23:00:00Z", "2027-01-01T08:00:00Z"),
            ("Reset by 19:30 UTC today.", "2026-12-26T13:10:00Z", "2026-12-26T19:30:00Z"),
        ]:
            with self.subTest(text=text):
                item, = parse(text, published)
                self.assertEqual(item["kind"], "announced")
                self.assertEqual(item["at"], expected)

    def test_no_invented_deadlines(self):
        for text in [
            "Extra reset tomorrow.", "Maybe a reset tomorrow at 8pm PST.",
            "Reset by 4pm PST today.", "Reset tomorrow by 4pm.",
            "Reset landing Monday by 11pm PT.", "Reset tomorrow at 25:00 UTC.",
            "Reset tomorrow before 7pm PT or 8pm PT.", "Reset tomorrow at 1:65pm PST.",
            "Reset tomorrow at 4 PT.", "Reset landing by 20pm PST.",
        ]:
            with self.subTest(text=text):
                item, = parse(text)
                self.assertEqual(item["kind"], "hint")
                self.assertIsNone(item["at"])
        self.assertIsNone(parse("Reset tomorrow at 2:30am PT.", "2026-03-07T21:00:00Z")[0]["at"])
        self.assertIsNone(parse("Reset tomorrow at 1:30am PT.", "2026-10-31T21:00:00Z")[0]["at"])

    def test_confirmations_and_cancellations(self):
        for text in (
            "Reset landed.", "We just reset all Codex limits.", "Codex limits have been reset.",
            "We have reset everyone's limits for gpt-5-codex.",
            "We have reset the rate limits. Please let me know if you still see issues.",
        ):
            with self.subTest(text=text):
                item, = parse(text)
                self.assertEqual(item["kind"], "done")
                self.assertEqual(item["at"], "2026-12-27T01:21:52Z")
        for text in ("Pro reset canceled.", "We cancelled the Pro reset.", "Pro reset postponed."):
            with self.subTest(text=text):
                item, = parse(text)
                self.assertEqual(item["kind"], "cancelled")
                self.assertEqual(item["plan"], "Pro")
                self.assertIsNone(item["at"])

    def test_immediate_reset_statements_preserve_scope(self):
        for text, plan in [
            ("Reset just went live.", ""),
            ("Just pushed a reset.", ""),
            ("We've just pushed a Codex reset for Plus.", "Plus"),
            ("Resetting limits now.", ""),
            ("We're resetting all Codex usage limits right now.", ""),
            ("Resetting limits now for Pro only.", "Pro"),
            ("I just triggered a reset for Free.", "Free"),
            ("Reset just went live for Go users.", "Go"),
        ]:
            with self.subTest(text=text):
                event, = parse(text)
                self.assertEqual((event["kind"], event["at"], event["plan"]),
                                 ("done", "2026-12-27T01:21:52Z", plan))

    def test_future_or_unrelated_resets_do_not_get_confirmed(self):
        for text in [
            "We will be resetting limits tomorrow.", "If the reset just went live, let us know.",
            "We will reset limits at 4pm PST tomorrow.", "We have scheduled a reset for later.",
            "Reset live tomorrow.", "Just pushed a reset for some users.",
            "Just pushed a reset for everyone except Pro.", "Banked reset just went live.",
            "I just pushed a reset button.", "Resetting API limits now.",
            "Saved reset just went live.", "Manual reset just went live.",
            "We will have reset all Codex limits by 4pm PT tomorrow.",
        ]:
            with self.subTest(text=text):
                self.assertNotIn("done", {e["kind"] for e in parse(text)})

    def test_explicit_next_day_announcement_has_a_pacific_window(self):
        for post_id in ("1", "2137714741552595054"):
            event, = parse("We will reset again tomorrow", "2026-12-29T00:58:05Z", id=post_id)
            self.assertEqual((event["kind"], event["at"], event["plan"]), ("announced", None, ""))
            self.assertEqual(event["window"], ["2026-12-29T08:00:00Z", "2026-12-30T08:00:00Z"])
        event, = parse("We’ll reset Codex limits again tomorrow for Pro.", "2026-03-07T21:00:00Z")
        self.assertEqual((event["kind"], event["at"], event["plan"]), ("announced", None, "Pro"))
        self.assertEqual(event["window"], ["2026-03-08T08:00:00Z", "2026-03-09T07:00:00Z"])
        for text in [
            "We may reset again tomorrow.", "We will reset again tomorrow if needed.",
            "If things go well, we will reset again tomorrow.",
            "We will reset again tomorrow, unless something changes.",
            "Alex thinks we will reset again tomorrow.",
        ]:
            with self.subTest(text=text):
                event, = parse(text)
                self.assertEqual((event["kind"], event["at"]), ("hint", None))

    def test_calendar_window_has_no_fake_deadline(self):
        maybe, = parse("Maybe another reset tomorrow.")
        self.assertIsNone(maybe["at"])
        self.assertEqual(maybe["window"], ["2026-12-27T08:00:00Z", "2026-12-28T08:00:00Z"])
        today, = parse("Extra reset today.")
        self.assertEqual(today["window"][0], "2026-12-27T01:21:52Z")
        series, = parse("I could reset every single day for a few days.")
        self.assertTrue(series["series"])
        self.assertEqual(series["kind"], "hint")
        self.assertEqual(parse("No daily resets for a few days."), [])

    def test_scope(self):
        for author in ("OpenAI", "OpenAIDevs"):
            self.assertEqual(parse("Reset landed.", author=author), [])
            event, = parse("Codex Plus reset landed!", author=author)
            self.assertEqual((event["kind"], event["plan"]), ("done", "Plus"))
        self.assertEqual(parse("Codex reset landed.", author="somebody"), [])

    def test_irrelevant_or_negative(self):
        for text in [
            "API rate limits reset tomorrow at 4pm PST.", "No reset today.",
            "My 5-hour Codex quota resets at 4pm PT.", "Codex weekly reset landed.",
            "When will the reset land?", "@tibo Please reset our limits tomorrow.",
            "Your usage limits reset at 8pm PST.", "Reset hasn't landed yet.",
            "There won’t be another reset tomorrow.", "It's not true the reset was cancelled.",
            "We aren't doing a reset today.", "Will you reset Codex tomorrow",
            "RT @person: Reset landed.", "They asked for another reset today.",
            "I fixed your Git reset bug.", "ChatGPT reset landed.",
            "Reset your password before 4pm PST today.", "It is time.",
            "Banked reset landed.", "Reset may be postponed.", "https://example.org/reset/landed",
        ]:
            with self.subTest(text=text):
                self.assertEqual(parse(text), [])
