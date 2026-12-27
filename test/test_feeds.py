# © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
import io
import unittest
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
    def test_extracts_only_authored_text_and_deduplicates(self):
        with patch.object(HTTPSHandler, "https_open", return_value=response(200, rss(ITEM * 2))) as read:
            posts, source = feeds.fetch("@Test")
            self.assertEqual(source, "ruf.st")
            read.assert_called_once()
            self.assertEqual(read.call_args.args[0].full_url, URL)
            self.assertEqual(posts, [{
                "id": POST, "author": "Test", "text": "Hello & welcome",
                "published": "2024-01-01T00:00:00Z",
            }])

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
