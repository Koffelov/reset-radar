import unittest
from unittest.mock import patch

from monitor import feeds


POST = "1741610183685046349"  # Snowflake timestamp 2024-01-01 00:00:00 UTC
ITEM = f"""<item>
    <dc:creator>@Test</dc:creator>
    <guid>{POST}</guid><title>R to @Test: Hello &amp; welcome</title>
    <pubDate>Mon, 01 Jan 2024 00:00:00 GMT</pubDate>
    <link>http://nitter.mizuki.st/Test/status/{POST}#m</link>
    <description>Quoted author: reset tomorrow.</description>
</item>"""
PROFILE = (
    'window.__NUXT__=(function(a,b,c){return {timeline:{data:{test:['
    '{id:b,retweetCount:0,createdAt:1704067200000,text:"A \\"post\\"",'
    'inReplyToStatusId:a,inReplyToUserId:a,user:{fullname:"Me",username:c,verified:true}}'
    ']}}}}(void 0,"' + POST + '","Test"));</script>'
)


def rss(items):
    return f'<rss xmlns:dc="http://purl.org/dc/elements/1.1/"><channel>{items}</channel></rss>'


class FeedTests(unittest.TestCase):
    def test_extracts_only_authored_text_and_deduplicates(self):
        with patch.object(feeds, "_read", return_value=rss(ITEM * 2)) as read:
            posts, source = feeds.fetch("@Test")
            self.assertEqual(source, "ruf.st")
            read.assert_called_once_with("https://ruf.st/Test/rss")
            self.assertEqual(posts, [{
                "id": POST, "author": "Test", "text": "Hello & welcome",
                "published": "2024-01-01T00:00:00Z",
            }])

    def test_discards_unreliable_items(self):
        items = [
            ITEM.replace("@Test</", "@Other</"),
            ITEM.replace("/Test/status/", "/Other/status/"),
            ITEM.replace(POST, "999" + POST, 1),
            ITEM.replace("R to", "RT by"),
            ITEM.replace("2024", "2025"),
            ITEM.replace("00:00:00 GMT", "invalid"),
        ]
        with patch.object(feeds, "_read", side_effect=[rss("".join(items)), "<html/>"]):
            with self.assertRaises(RuntimeError):
                feeds.fetch("Test")

    def test_uses_second_source_for_invalid_or_missing_rss(self):
        for bad in [TimeoutError(), "<html>", rss("")]:
            with patch.object(feeds, "_read", side_effect=[bad, PROFILE]):
                posts, domain = feeds.fetch("Test")
                self.assertEqual(domain, "www.sotwe.com")
                self.assertEqual(posts[0]["text"], 'A "post"')
                self.assertEqual(posts[0]["id"], POST)

    def test_skips_other_authors_and_reposts_in_backup(self):
        for bad in [PROFILE.replace('"Test"', '"Other"'), PROFILE.replace('text:"A', 'text:"RT @Test: A')]:
            with patch.object(feeds, "_read", side_effect=[OSError(), bad]):
                with self.assertRaises(RuntimeError):
                    feeds.fetch("Test")

    def test_rejects_bad_handles_before_request(self):
        with patch.object(feeds, "_read") as read:
            with self.assertRaises(ValueError):
                feeds.fetch("abc/../user")
            read.assert_not_called()
