"""Read public X posts from independent mirrors using only the standard library."""

import json
import re
import time
import xml.etree.ElementTree as ET
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from http.client import HTTPException
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


_RSS = "ruf.st"  # nitter.mizuki.st redirects here, but keeps its original feed links.
_BACKUP = "www.sotwe.com"
_LIMIT = 2 * 1024 * 1024


def _read(url: str) -> str:
    request = Request(url, headers={"User-Agent": "ResetRadar/1.0 RSS Reader"})
    with urlopen(request, timeout=12) as response:
        if response.url != url:
            raise ValueError("unexpected redirect")
        data = response.read(_LIMIT + 1)
    if len(data) > _LIMIT:
        raise ValueError("oversized feed")
    return data.decode("utf-8-sig")


def _post(handle: str, post_id: str, text: str, seconds: int) -> dict | None:
    if not re.fullmatch(r"[1-9][0-9]{16,19}", post_id):
        return None
    # X Snowflake IDs contain the creation time. Reject dates that would
    # move an old post's relative "tomorrow" into the wrong calendar day.
    created = ((int(post_id) >> 22) + 1288834974657) // 1000
    if abs(created - seconds) > 1 or created > time.time() + 60:
        return None
    text = " ".join(text.split())
    if not text or len(text) > 25000 or re.match(r"^RT\s+(?:by\s+)?@", text, re.I):
        return None
    return {
        "id": post_id, "author": handle, "text": text,
        "published": datetime.fromtimestamp(created, UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }


def _rss(page: str, handle: str):
    if "<!DOCTYPE" in page or "<!ENTITY" in page:
        raise ValueError("unexpected XML declarations")
    for item in ET.fromstring(page).findall("channel/item"):
        author = item.findtext("{http://purl.org/dc/elements/1.1/}creator", "").strip()
        if author.lower() != "@" + handle.lower():
            continue
        guid = item.findtext("guid", "").strip()
        url = item.findtext("link", "").strip()
        try:
            link = urlsplit(url)
            date = parsedate_to_datetime(item.findtext("pubDate", ""))
            if date.tzinfo is None:
                continue
            seconds = int(date.timestamp())
        except (ValueError, OverflowError, OSError):
            continue
        post_id = link.path.rsplit("/", 1)[-1]
        if link.hostname not in {_RSS, "nitter.mizuki.st"} or guid not in {post_id, url}:
            continue
        if link.path.lower() != f"/{handle.lower()}/status/{post_id}":
            continue
        # The description can contain quoted posts, with a different author.
        text = re.sub(r"^R to @\w+:\s*", "", item.findtext("title", "").strip())
        yield _post(handle, post_id, text, seconds)


# The backup profile embeds JSON literals and aliases in a Nuxt payload.
# Only recognise top-level tweet entries. Never execute the page's scripts.
_VALUE = r'(?:"(?:[^"\\]|\\.)*"|[\w$]+)'
_TWEET = re.compile(
    rf'[\[,]{{id:({_VALUE}),retweetCount:[^{{}}]{{1,320}}?,createdAt:({_VALUE}),'
    rf'text:({_VALUE}),inReplyToStatusId:{_VALUE},inReplyToUserId:{_VALUE},'
    rf'user:{{fullname:{_VALUE},username:({_VALUE}),'
)


def _sotwe(page: str, handle: str):
    script = page.partition("window.__NUXT__=(function(")[2].partition("</script>")[0]
    names, _, body = script.partition("){")
    body, _, args = body.rpartition("}(")
    if not args.endswith("));"):
        raise ValueError("unrecognised profile")
    values = json.loads("[" + re.sub(r"^void 0,", "null,", args[:-3]) + "]")
    aliases = dict(zip(names.split(","), values, strict=True))

    def value(token):
        return aliases[token] if token in aliases else json.loads(token)

    timeline = body.partition("timeline:{data:{" + handle.lower() + ":")[2]
    for match in _TWEET.finditer(timeline):
        try:
            post_id, ms, text, author = map(value, match.groups())
        except ValueError:
            continue
        if not isinstance(author, str) or author.lower() != handle.lower():
            continue
        if isinstance(post_id, str) and isinstance(ms, int) and isinstance(text, str):
            yield _post(handle, post_id, text, ms // 1000)


def fetch(handle: str) -> tuple[list[dict], str]:
    """Return original posts newest first and the domain that supplied them."""
    handle = handle.removeprefix("@")
    if not re.fullmatch(r"[A-Za-z0-9_]{1,15}", handle):
        raise ValueError("invalid X handle")
    errors = []
    for domain, path, parse in (
        (_RSS, f"{handle}/rss", _rss),
        (_BACKUP, handle, _sotwe),
    ):
        try:
            page = _read(f"https://{domain}/{path}")
            posts = {p["id"]: p for p in parse(page, handle) if p}
            if posts:
                return sorted(posts.values(), key=lambda p: p["published"], reverse=True), domain
            errors.append(f"{domain} (empty)")
        except (OSError, HTTPException, ET.ParseError, ValueError, RecursionError) as error:
            errors.append(f"{domain} ({getattr(error, 'code', type(error).__name__)})")
    raise RuntimeError(f"@{handle}: " + ", ".join(errors))
