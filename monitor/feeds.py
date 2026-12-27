# © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
"""Read public posts from a single RSS feed per account."""

import re
import time
import xml.etree.ElementTree as ET
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from http.client import HTTPException
from urllib.parse import urlsplit
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener


_RSS = "ruf.st"  # nitter.mizuki.st redirects here, but keeps its original feed links.
_LIMIT = 2 * 1024 * 1024
_AVATAR = re.compile(
    r"(https://pbs\.twimg\.com/profile_images/[0-9]{1,20}/[A-Za-z0-9_-]{1,64}_)"
    r"(400x400|normal)(\.(?:jpg|png))"
)


def avatar_url(value, *, from_rss=False) -> str | None:
    """Validate RSS or stored URLs, always returning the small display variant."""
    match = _AVATAR.fullmatch(value) if isinstance(value, str) else None
    if not match or match[2] != ("400x400" if from_rss else "normal"):
        return None
    return f"{match[1]}normal{match[3]}"


def _channel_avatar(channel: ET.Element, handle: str) -> str | None:
    profiles = {f"{scheme}://{host}/{handle.lower()}"
                for scheme in ("https", "http") for host in (_RSS, "nitter.mizuki.st")}
    if len(channel.findall("image")) != 1:
        return None
    for path in ("link", "image/link"):
        if channel.findtext(path, "").strip().lower() not in profiles:
            return None
    return avatar_url(channel.findtext("image/url"), from_rss=True)


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _read(url: str) -> str:
    request = Request(url, headers={"User-Agent": "ResetRadar/1.0 RSS Reader"})
    with build_opener(_NoRedirect).open(request, timeout=12) as response:
        if response.headers.get_content_type() not in {"application/rss+xml", "application/xml", "text/xml"}:
            raise ValueError("expected an RSS document")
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


def _channel(page: str) -> ET.Element:
    if "<!DOCTYPE" in page or "<!ENTITY" in page:
        raise ValueError("unexpected XML declarations")
    root = ET.fromstring(page)
    channels = root.findall("channel")
    if root.tag != "rss" or len(channels) != 1:
        raise ValueError("unexpected document type")
    return channels[0]


def _rss(channel: ET.Element, handle: str):
    for item in channel.findall("item"):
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


def fetch(handle: str) -> tuple[list[dict], str, str | None]:
    """Return original posts newest first, feed domain and optional profile image URL."""
    handle = handle.removeprefix("@")
    if not re.fullmatch(r"[A-Za-z0-9_]{1,15}", handle):
        raise ValueError("invalid X handle")
    # On failure the updater preserves history until the next scheduled check.
    try:
        channel = _channel(_read(f"https://{_RSS}/{handle}/rss"))
        posts = {p["id"]: p for p in _rss(channel, handle) if p}
    except HTTPError as error:
        error.close()
        raise RuntimeError(f"@{handle}: {_RSS} (HTTP {error.code})") from error
    except (OSError, HTTPException, ET.ParseError, ValueError) as error:
        raise RuntimeError(f"@{handle}: {_RSS} ({type(error).__name__})") from error
    if not posts:
        raise RuntimeError(f"@{handle}: {_RSS} (empty)")
    ordered = sorted(posts.values(), key=lambda p: p["published"], reverse=True)
    return ordered, _RSS, _channel_avatar(channel, handle)
