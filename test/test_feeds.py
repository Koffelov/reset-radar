# © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
import io
import unittest
from contextlib import redirect_stdout
from email.message import Message
from unittest.mock import patch
from urllib.request import HTTPSHandler
from urllib.response import addinfourl

from monitor import feeds


POST = "1741610183685046349"  # Snowflake timestamp 2024-01-01 00:00:00 UTC
ITEM = f"""<item>
    <dc:creator>@Test</dc:creator>
    <guid>{POST}</guid><title>R to @Test: Hello &amp; welcome</title>
    <pubDate>Mon, 01 Jan 2024 00:00:00 GMT</pubDate>
    <link>http://nitter.mizuki.st/Test/status/{POST}#m</link>
    <description>Quoted author: reset tomorrow.</description>
</item>"""
URL = "https://ruf.st/Test/rss"
AVATAR = "https://pbs.twimg.com/profile_images/1234567890/Ab-3_efG_400x400.jpg"
IMAGE = f"""<link>http://nitter.mizuki.st/Test</link>
<image><link>http://nitter.mizuki.st/Test</link><url>{AVATAR}</url></image>"""
MAIN_URL = "https://ruf.st/thsottiaux/rss"
REPLIES_URL = "https://ruf.st/thsottiaux/with_replies/rss"
MAIN_ITEM = ITEM.replace("Test", "thsottiaux")
REPLY_ID = str(int(POST) + (1000 << 22))
REPLY_ITEM = (MAIN_ITEM.replace(POST, REPLY_ID).replace("00:00:00", "00:00:01")
              .replace("R to @thsottiaux: Hello &amp; welcome",
                       "R to @someone: We will reset again tomorrow"))


def rss(items):
    return f'<rss xmlns:dc="http://purl.org/dc/elements/1.1/"><channel>{items}</channel></rss>'


def response(code, body="", mime="application/rss+xml"):
    headers = Message()
    headers["Content-Type"] = mime
    if code == 302:
        headers["Location"] = "https://other.invalid/example"
    result = addinfourl(io.BytesIO(body.encode()), headers, URL, code)
    result.msg = "Test response"
    return result


class FeedTests(unittest.TestCase):
    def test_tibo_combines_timelines_newest_first_and_prefers_originals(self):
        pages = {
            MAIN_URL: rss(IMAGE.replace("Test", "thsottiaux") + MAIN_ITEM),
            REPLIES_URL: rss(MAIN_ITEM.replace("Hello", "Duplicate") + REPLY_ITEM),
        }
        with patch.object(feeds, "_read", side_effect=pages.__getitem__) as read:
            posts, source, avatar = feeds.fetch("@thsottiaux")
        self.assertCountEqual([c.args[0] for c in read.call_args_list], pages)
        self.assertEqual(source, "ruf.st")
        self.assertEqual(avatar, AVATAR.replace("400x400", "normal"))
        self.assertEqual([p["id"] for p in posts], [REPLY_ID, POST])
        self.assertEqual([p["text"] for p in posts],
                         ["We will reset again tomorrow", "Hello & welcome"])

    def test_tibo_keeps_the_other_timeline_and_warns_on_partial_failure(self):
        for failed in (MAIN_URL, REPLIES_URL):
            def read(url):
                if url == failed:
                    raise TimeoutError()
                item = MAIN_ITEM if url == MAIN_URL else REPLY_ITEM
                return rss(IMAGE.replace("Test", "thsottiaux") + item)

            log = io.StringIO()
            with self.subTest(failed=failed), patch.object(feeds, "_read", side_effect=read), redirect_stdout(log):
                posts, _, avatar = feeds.fetch("thsottiaux")
                self.assertEqual([p["id"] for p in posts], [REPLY_ID if failed == MAIN_URL else POST])
                self.assertEqual(avatar, AVATAR.replace("400x400", "normal"))
                self.assertIn("::warning::", log.getvalue())
                self.assertIn(failed.removeprefix("https://"), log.getvalue())

    def test_tibo_rejects_spoofed_replies_and_reports_both_failed_timelines(self):
        pages = {
            MAIN_URL: rss(""),
            REPLIES_URL: rss(REPLY_ITEM.replace("@thsottiaux</", "@Other</")
                             + REPLY_ITEM.replace("/thsottiaux/status/", "/Other/status/")
                             + REPLY_ITEM.replace("2024", "2025")),
        }
        with patch.object(feeds, "_read", side_effect=pages.__getitem__):
            with self.assertRaises(RuntimeError) as err:
                feeds.fetch("thsottiaux")
        self.assertIn("/thsottiaux/rss", str(err.exception))
        self.assertIn("/thsottiaux/with_replies/rss", str(err.exception))

    def test_extracts_only_authored_text_and_deduplicates(self):
        with patch.object(HTTPSHandler, "https_open", return_value=response(200, rss(ITEM * 2))) as read:
            posts, source, avatar = feeds.fetch("@Test")
            self.assertEqual(source, "ruf.st")
            self.assertIsNone(avatar)
            read.assert_called_once()
            self.assertEqual(read.call_args.args[0].full_url, URL)
            self.assertEqual(posts, [{
                "id": POST, "author": "Test", "text": "Hello & welcome",
                "published": "2024-01-01T00:00:00Z",
            }])

    def test_uses_only_the_requested_rss_channel_for_profile_image(self):
        for ext in (".jpg", ".png"):
            body = rss(IMAGE.replace(".jpg", ext) + ITEM)
            with patch.object(HTTPSHandler, "https_open", side_effect=[response(200, body)]) as read:
                _, _, avatar = feeds.fetch("Test")
                self.assertEqual(avatar, AVATAR.replace("_400x400.jpg", "_normal" + ext))
                read.assert_called_once()
                self.assertEqual(read.call_args.args[0].full_url, URL)

    def test_skips_foreign_channel_and_unsafe_images(self):
        for invalid in (
            IMAGE.replace("/Test", "/Other", 1),
            IMAGE.replace("<image><link>http://nitter.mizuki.st/Test", "<image><link>http://ruf.st/Other"),
            IMAGE.replace("https://pbs.", "http://pbs."),
            IMAGE.replace("twimg.com/", "twimg.com.evil.invalid/"),
            IMAGE.replace("1234567890", "invalid"),
            IMAGE.replace("Ab-3", "../"),
            IMAGE.replace("400x400", "normal"),
            IMAGE.replace(".jpg", ".svg"),
            IMAGE.replace(".jpg", ".jpg?track=true"),
        ):
            with self.subTest(image=invalid), patch.object(feeds, "_read", return_value=rss(invalid + ITEM)):
                posts, _, avatar = feeds.fetch("Test")
                self.assertEqual(len(posts), 1)
                self.assertIsNone(avatar)

    def test_rejects_mixed_channels(self):
        mixed = rss(ITEM + "</channel><channel>" + IMAGE)
        with patch.object(feeds, "_read", return_value=mixed):
            with self.assertRaises(RuntimeError):
                feeds.fetch("Test")

    def test_discards_unreliable_items(self):
        items = [
            ITEM.replace("@Test</", "@Other</"),
            ITEM.replace("/Test/status/", "/Other/status/"),
            ITEM.replace("nitter.mizuki.st", "other.invalid"),
            ITEM.replace(POST, "999" + POST, 1),
            ITEM.replace("R to", "RT by"),
            ITEM.replace("2024", "2025"),
            ITEM.replace("00:00:00 GMT", "invalid"),
        ]
        with patch.object(feeds, "_read", return_value=rss("".join(items))):
            with self.assertRaises(RuntimeError):
                feeds.fetch("Test")

    def test_no_retry_redirect_or_fallback_after_rss_failure(self):
        for failure in [TimeoutError(), response(302), response(403), response(429), response(503)]:
            with self.subTest(failure=failure), patch.object(HTTPSHandler, "https_open", side_effect=[failure]) as read:
                with self.assertRaises(RuntimeError):
                    feeds.fetch("Test")
                read.assert_called_once()
                self.assertEqual(read.call_args.args[0].full_url, URL)

    def test_rejects_html_invalid_xml_and_empty_feed(self):
        for bad in [response(200, rss(ITEM), "text/html"), response(200, "<html/>"),
                    response(200, "<rss>"), response(200, rss(""))]:
            with patch.object(HTTPSHandler, "https_open", side_effect=[bad]) as read:
                with self.assertRaises(RuntimeError):
                    feeds.fetch("Test")
                read.assert_called_once()

    def test_rejects_bad_handles_before_request(self):
        with patch.object(feeds, "_read") as read:
            with self.assertRaises(ValueError):
                feeds.fetch("abc/../user")
            read.assert_not_called()
