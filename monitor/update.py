# © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
"""Refresh a Pages snapshot, keeping the previous report on upstream errors."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
import json
from pathlib import Path
import time
from urllib.request import urlopen

from monitor.feeds import avatar_url, fetch
from monitor.rules import BACKFILL_IDS, analyze, rollout_deadline

SNAPSHOT = Path(__file__).resolve().parents[1] / "web/data.json"
HANDLES = ("thsottiaux", "OpenAIDevs", "OpenAI")
SITE = "https://koffelov.github.io/reset-radar/data.json"
ROLLING_DAYS = 90
# Add a post ID here after a valid removal request. Never put personal details here.
EXCLUDED_IDS: frozenset[str] = frozenset()
# Reviewed public observations. A rollout deadline is not a measurement.
OBSERVED_RESETS = {
    "2137685978311720999": ("2026-12-28T23:32:26Z", "LunarWerx",
                            "LunarWerx зафиксировал сброс лимитов Codex после анонса Тибо."),
    # https://resetalerts.com/r/91 reports the first observed refill to the minute.
    "2138086935554113935": ("2026-12-30T01:42:00Z", "Reset Alerts",
                            "Reset Alerts зафиксировал сброс лимитов Codex. По словам Тибо, дальше будет пауза."),
}


def iso(date):
    return date.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def _with_pause(measurements, claims):
    """Keep the original refill time and carry the author's separate pause signal."""
    if not any(event.get("pause") for event in claims):
        return measurements
    return [{**e, "pause": True} if e.get("kind") == "done" and not e.get("plan") else e
            for e in measurements]


def reviewed_posts(now):
    """Rebuild reviewed omissions from this revision, even on --resume."""
    for post_id in BACKFILL_IDS:
        if post_id in EXCLUDED_IDS:
            continue
        # Match the second-resolution timestamps produced by feeds._post().
        seconds = ((int(post_id) >> 22) + 1288834974657) // 1000
        published = datetime.fromtimestamp(seconds, UTC)
        if now - timedelta(days=ROLLING_DAYS) <= published <= now:
            post = {"id": post_id, "author": "thsottiaux", "published": iso(published)}
            events = analyze(post)
            observed = OBSERVED_RESETS.get(post_id)
            if observed and datetime.fromisoformat(observed[0]) <= now:
                at, via, summary = observed
                events = _with_pause([dict(kind="done", at=at, plan="", via=via, summary=summary)], events)
            yield {**post, "events": events}


def previous():
    """Only import the last public, data-only artifact, never execute it."""
    for attempt in range(3):
        try:
            with urlopen(f"{SITE}?t={int(time.time())}", timeout=15) as result:
                data = json.loads(result.read(512_000))
            if (not isinstance(data, dict) or data.get("schema") != 1
                    or not isinstance(data.get("posts"), list) or not isinstance(data.get("sources"), dict)):
                raise ValueError("unexpected snapshot format")
            return data
        except (OSError, ValueError, KeyError) as exc:
            if attempt == 2:
                raise RuntimeError("Cannot load the previous report, leaving the site intact") from exc
            time.sleep(3)


def _observed(post, now):
    """A later poll of the same post must not undo an observed refill."""
    for event in post.get("events", []):
        if event.get("kind") == "done" and event.get("via") in ("LunarWerx", "Reset Alerts"):
            try:
                if datetime.fromisoformat(event.get("at")) <= now:
                    return True
            except (TypeError, ValueError):
                continue
    return False


def _merge_post(old, new, now):
    if _observed(old, now):
        return {**old, "events": _with_pause(old["events"], new["events"])}
    return new


def refresh(before, now, fetcher=fetch):
    stamp = iso(now)
    cutoff = iso(now - timedelta(days=ROLLING_DAYS))
    # Keep compact event summaries and source links. No raw timelines are published.
    records = {p["id"]: p for p in before["posts"]
               if cutoff <= p["published"] <= stamp and p["id"] not in EXCLUDED_IDS}
    sources = {}
    with ThreadPoolExecutor(max_workers=3) as pool:
        jobs = {handle: pool.submit(fetcher, handle) for handle in HANDLES}
        for handle, job in jobs.items():
            last = before["sources"].get(handle, {})
            sources[handle] = {**last, "ok": False}
            if not avatar_url(last.get("avatar")):
                sources[handle].pop("avatar", None)
            try:
                posts, domain, avatar = job.result()
            except RuntimeError as err:
                print(f"::warning::{err}")
                continue
            latest = posts[0]["published"]
            print(f"@{handle} via {domain} — {len(posts)} originals. Latest {latest}")
            if latest < last.get("latest", ""):
                print(f"::warning::@{handle} returned an older feed. Preserving previous status.")
            else:
                sources[handle].update(ok=True, checked=stamp, latest=latest, via=domain)
                if avatar_url(avatar):
                    sources[handle]["avatar"] = avatar
            # Earlier promises in this very feed can give a terse follow-up context.
            for post in sorted(posts, key=lambda p: p["published"]):
                if (not cutoff <= post["published"] <= stamp or post["author"] != handle
                        or post["id"] in EXCLUDED_IDS):
                    continue
                events = analyze(post) or rollout_deadline(post, records.values())
                if events:
                    new = {field: post[field] for field in ("id", "author", "published")} | {"events": events}
                    records[post["id"]] = _merge_post(records.get(post["id"], {}), new, now)
    # This is an archive correction, not evidence that the RSS fetch succeeded.
    for post in reviewed_posts(now):
        records[post["id"]] = _merge_post(records.get(post["id"], {}), post, now)
    return {
        "schema": 1, "attempted": stamp, "sources": sources,
        **({"excludedIds": sorted(EXCLUDED_IDS)} if EXCLUDED_IDS else {}),
        "posts": sorted(records.values(), key=lambda p: p["published"], reverse=True)[:120],
    }


def refresh_due(report, now):
    """Recheck once after a deadline, even when the last poll was recent."""
    if report.get("excludedIds", []) != sorted(EXCLUDED_IDS):
        return True
    posts = report.get("posts", [])
    existing = {p.get("id"): p for p in posts}
    for post in reviewed_posts(now):
        old = existing.get(post["id"], {})
        if (old != _merge_post(old, post, now)
                and (len(posts) < 120 or post["published"] >= posts[-1]["published"])):
            return True
    for handle in HANDLES:
        source = report["sources"].get(handle)
        if not isinstance(source, dict) or source.get("ok") is not True:
            return True
        try:
            checked = datetime.fromisoformat(source["checked"])
            age = now - checked
        except (KeyError, ValueError, TypeError):
            return True
        if not timedelta(0) <= age < timedelta(minutes=15):
            return True
        for post in posts:
            if post.get("author") != handle:
                continue
            for event in post.get("events", []):
                if event.get("kind") != "announced" or not event.get("at"):
                    continue
                try:
                    if checked < datetime.fromisoformat(event["at"]) <= now:
                        return True
                except (TypeError, ValueError):
                    continue
    return False


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--resume", action="store_true", help="Merge the last public report")
    parser.add_argument("--if-due", action="store_true", help="Skip a fresh, healthy public report")
    args = parser.parse_args()
    if args.if_due and not args.resume:
        parser.error("--if-due requires --resume")
    base = previous() if args.resume else json.loads(SNAPSHOT.read_text(encoding="utf-8"))
    now = datetime.now(UTC)
    if args.if_due and not refresh_due(base, now):
        print("All public sources were checked recently; no deployment needed.")
        return
    report = refresh(base, now)
    SNAPSHOT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n",
                        encoding="utf-8", newline="\n")
    print(f"{len(report['posts'])} relevant posts, {sum(x['ok'] for x in report['sources'].values())} sources available")


if __name__ == "__main__":
    main()
