import unittest

from monitor.rules import analyze


def parse(text, published="2026-12-27T01:21:52Z", author="thsottiaux", id="1"):
    return analyze(dict(id=id, author=author, text=text, published=published))


class TestRules(unittest.TestCase):
    def test_screenshot_contains_two_distinct_claims(self):
        confirmed, announced = parse(
            "Plus reset got a bit stuck, but done now. Tomorrow there is another one "
            "to celebrate the holidays. Lands by 4pm PST.", id="2136995950824673692")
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
