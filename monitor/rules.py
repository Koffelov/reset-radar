# © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
"""Conservative extraction of extra Codex resets and quota announcements."""

import re
from datetime import UTC, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

PACIFIC = ZoneInfo("America/Los_Angeles")
ZONES = {
    "pst": timezone(timedelta(hours=-8)),
    "pdt": timezone(timedelta(hours=-7)),
    "pt": PACIFIC,
    "utc": UTC,
}
AUTHORS = {"thsottiaux": "Тибо", "openaidevs": "OpenAI Developers", "openai": "OpenAI"}
_HOLIDAY_FINALE = "2138086935554113935"

# Reviewed in context at https://x.com/thsottiaux/status/<id>. A deadline is
# not a confirmation. In particular, a single post may refer to two resets.
# (kind, UTC deadline or reset time if known, plan, summary)
REVIEWED = {
    _HOLIDAY_FINALE: [
        ("announced", "2026-12-30T02:00:00Z", "",
         "Тибо сообщил о запуске сброса. После него ожидается пауза."),
    ],
    "2137685978311720999": [
        ("announced", "2026-12-29T00:00:00Z", "",
         "Тибо объявил о предстоящем сбросе лимитов. Тарифы не указаны."),
    ],
    "2137338978378641753": [
        ("done", "2026-12-28T00:00:00Z", "",
         "Тибо запустил сброс лимитов. По его словам, обновление занимает 10–15 минут."),
    ],
    "2136995950824673692": [
        ("done", None, "Plus", "Тибо подтвердил, что после задержки лимиты Plus сброшены."),
        ("announced", "2026-12-28T00:00:00Z", "",
         "Анонсирован ещё один праздничный сброс. Тарифы не указаны."),
    ],
    "2136713824992731588": [
        ("hint", None, "", "Тибо предложил сбрасывать лимиты несколько дней подряд. Даты не названы."),
    ],
    "2136595292728484104": [
        ("done", None, "", "По словам Тибо, сброс уже прошёл у большинства пользователей."),
        ("announced", "2026-12-27T00:00:00Z", "", "Тибо анонсировал второй праздничный сброс."),
    ],
    "2134162240869916889": [
        ("announced", "2026-12-20T00:00:00Z", "", "Тибо анонсировал сброс к выходу GPT-6.3 Astra."),
    ],
    "2134413765903069224": [
        ("done", None, "", "Тибо сообщил, что лимиты восстановлены до 100 %."),
    ],
    "2131494304573215049": [
        ("announced", "2026-12-12T04:00:00Z", "", "Тибо анонсировал сброс в честь дня рождения OpenAI."),
    ],
    "2131602423676641488": [
        ("done", None, "", "Тибо подтвердил сброс лимитов к выходу GPT-6.3 Astra."),
    ],
}

# Some replies are missing from the public RSS feed. Only explicitly reviewed
# omissions are added to the rolling archive without a matching RSS entry.
_TOMORROW_REPLY = "2137714741552595054"
BACKFILL_IDS = ("2137338978378641753", "2137685978311720999", _TOMORROW_REPLY, _HOLIDAY_FINALE)

_CLOCK = re.compile(
    r"\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(pst|pdt|pt|utc)\b"
)
_UNRELATED = re.compile(
    r"\b(?:apis?|passwords?|accounts?|devices?|streaks?|settings|git|cache|context|billing|"
    r"subscriptions?|bugs?|weekly|monthly|rolling|regular|normally|automatically|every|"
    r"banked|cards?|my|mine|someone|asked|asking|rumou?rs?|yesterday|last week|"
    r"you can|how to|can i|when|why|does|please|wish|wondering|requests?)\b"
    r"|\b(?:5|five)[ -]?(?:hours?|hrs?|h)\b"
)
_NEGATIVE = re.compile(
    r"\b(?:no|never|not|neither|without|false|fake|zero|cannot|unlikely|nothing|"
    r"wont|dont|didnt|hasnt|havent|isnt|arent|cant)\b|n't\b"
)
_CANCELLED = re.compile(
    r"\b(?:cancelled|canceled|postponed|called off|delayed indefinitely|scrapped)\b"
)
_TENTATIVE = re.compile(
    r"\b(?:if|might|may|maybe|could|should|would|perhaps|hope(?! you)|considering|"
    r"possibly|potentially|hoping|hopefully|thinking|probably|trying|aiming|unless|assuming)\b"
)
# A pause describes future extra resets and can coexist with a current refill.
# "Last one" needs a separately recognized reset in this same post.
_PUBLIC_RESET = r"(?:(?:codex|global|holiday|extra|usage|limit|rate) )*reset"
_PAUSE = re.compile(
    r"(?:^|[.!;,] )(?:(?:(?:this|that|it)(?:'s| is| was| will be) )?"
    rf"(?:(?:the|our) )?(?:last|final) (?:{_PUBLIC_RESET}|(?P<one>one))"
    rf"|(?:there will be )?no more {_PUBLIC_RESET}s|(?:we're |we are )?pausing {_PUBLIC_RESET}s)"
    r" for (?:a (?:little )?(?:bit|while)|awhile|now|some time|the time being)(?=$|[.!;,])"
)
_DONE = re.compile(
    r"\breset (?:has |is |was |just |already |now )*(?:landed|done|complete[d]?|finished|live|"
    r"shipped|rolled out|went live|gone live)\b"
    r"|\b(?:limits?|quotas?|usage) (?:have |has |been |were |are |just |now |already )+reset\b"
    r"|\b(?:we|i)(?:'ve| have)? (?:just |already )?reset (?:all |your |the |everyone's )*"
    r"(?:codex|usage|rate|limits?|quotas?)\b"
)
_RESET_NOW = re.compile(
    r"(?:^|[.!]\s+)(?:(?:we|i)(?:'ve| have)? )?(?:just |already )?"
    r"(?:pushed|shipped|triggered|launched|started) (?:a |the |another )?"
    r"(?:(?:codex|limit|usage|rate|pro|plus) )*reset(?=$|[.!,:;]| (?:for|today|now)\b)"
    r"|(?:^|[.!]\s+)(?:we(?:'re| are) |i(?:'m| am) )?resetting "
    r"(?:(?:all|the|your|codex|usage|rate|pro|plus) )*(?:limits?|quotas?) (?:right )?now\b"
)
_FUTURE = re.compile(
    r"\b(?:tomorrow|tonight|later|soon|scheduled|will|shall|planning|going to|next|"
    r"in \d+|in a few|upcoming|expect(?:ed)?)\b|'ll\b"
)
_TOMORROW_PROMISE = re.compile(
    r"(?:^|[.!]\s+)(?:we|i)(?: will|'ll) reset (?:(?:all|the|your|codex|usage|rate|limits?|quotas?) )*"
    r"(?:again )?tomorrow(?=$|[.!,:;]| for\b)"
)
_INTENT = re.compile(
    r"\b(?:today|tomorrow|tonight|soon|will|let's|planning|scheduled|lands?|landing|coming|"
    r"incoming|another|extra|resetting|going to|in \d+)\b|\breset (?:by|at|before)\b"
)
_OTHER_DATE = re.compile(
    r"\b(?:(?:mon|tue|wed|thu|fri|sat|sun)\w*day|next week|day after tomorrow|in \d+ days?)\b"
    r"|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w* \d|\d[/-]\d"
)
_ROUTINE = re.compile(
    r"\b(?:your|individual|personal) (?:codex |rate |usage )*(?:limits?|quotas?|usage) "
    r"(?:will )?reset(?:s)?\b|\bresets? (?:in|after) (?:\d+|five) (?:hours?|days?)\b"
)

# Keep Codex attached to the limit being changed. A second product mentioned
# elsewhere in a post must not supply the subject of the quota announcement.
_LIMIT = r"(?:(?:weekly|5-hour|five-hour|usage|rate) ){0,2}(?:limits?|quotas?)"
_CODEX_LIMIT = rf"(?:codex(?:'s)? {_LIMIT}|{_LIMIT} (?:for|in) codex)"
_WE = r"we(?:'ve| have)? (?:just |now )?"
_RAISED = r"(?:increased|raised|boosted|doubled|tripled)"
_MORE = re.compile(
    rf"(?:{_WE}{_RAISED} (?:the |your )?{_CODEX_LIMIT}"
    rf"|{_CODEX_LIMIT} (?:(?:have|has|were|are|was|is) )?(?:just |now )?(?:been )?{_RAISED}"
    rf"|{_CODEX_LIMIT} (?:are|is) (?:now )?(?:higher|[2-9][x×] higher)"
    rf"|codex(?: users)? now (?:has|have|get) (?:higher|more|[2-9][x×]) {_LIMIT})\b"
)
_NEW = re.compile(
    rf"(?:(?:{_WE}(?:added|launched|introduced|rolled out) |introducing )(?:a )?new {_CODEX_LIMIT}"
    rf"|(?:a |the )?new {_CODEX_LIMIT} (?:(?:is|are) )?(?:now )?(?:live|available|here)"
    rf"|codex(?: users)? now (?:has|have|get) (?:a )?new {_LIMIT})\b"
)


def _quota(text, author):
    # Accept a direct statement, not an intention, quoted claim or question.
    if ("?" in text or _OTHER_DATE.search(text)
            or re.search(r'["“”]|\b(?:will|soon|later|tomorrow|planning|next|last|ago|'
                                 r'proposed|testing|experiment|expected|scheduled|would|'
                                 r'claude|anthropic|gemini|copilot|cursor|grok)\b', text)
            or _NEGATIVE.search(text) or _TENTATIVE.search(text) or _CANCELLED.search(text)
            or _UNRELATED.search(re.sub(r"\b(?:weekly|5-hour|five-hour)\b", "", text))):
        return []
    statement = re.sub(r"^(?:today|starting today|good news)[,:!]? ", "", text)
    raised = _MORE.match(statement)
    if raised and re.match(r"(?:$|[.!,:;]| (?:for|by|to|on|across|today|now|from|in|starting|effective)\b)",
                           statement[raised.end():]):
        action = "об увеличении лимитов Codex"
    elif _NEW.match(statement):
        action = "о новой квоте Codex"
    else:
        return []
    plan = _plan(text)
    scope = f" ({plan})" if plan else ""
    return [dict(kind="quota", at=None, plan=plan, summary=f"{AUTHORS[author]} сообщает {action}{scope}.")]


def _plan(text):
    plans = [p for p in ("Plus", "Pro", "Business", "Enterprise", "Edu", "Free")
             if re.search(rf"\b{p.lower()}\b", text)]
    if re.search(r"\b(?:for go|go (?:only|users|plan|limits?|reset))\b", text):
        plans.append("Go")
    return ", ".join(plans)


def _iso(instant):
    return instant.astimezone(UTC).isoformat().replace("+00:00", "Z")


def _day_window(published, tomorrow):
    date = published.astimezone(PACIFIC).date() + timedelta(days=int(tomorrow))
    start = datetime.combine(date, datetime.min.time(), PACIFIC)
    return [_iso(max(published, start)), _iso(start + timedelta(days=1))]


def _deadline(text, published):
    clocks = _CLOCK.findall(text)
    if len(clocks) != 1 or ("today" in text and "tomorrow" in text):
        return None
    # Without a date parser, don't silently reinterpret an explicit date as today.
    if _OTHER_DATE.search(text):
        return None
    hour, minute, period, zone = clocks[0]
    hour = int(hour)
    if period:
        if not 1 <= hour <= 12:
            return None
        hour = hour % 12 + (12 if period == "pm" else 0)
    elif hour < 13 and not minute:
        return None  # e.g. "at 4 PT" is ambiguous
    if hour > 23 or int(minute or 0) > 59:
        return None
    day = published.astimezone(PACIFIC).date() + timedelta(days=int("tomorrow" in text))
    when = datetime(day.year, day.month, day.day, hour, int(minute or 0), tzinfo=ZONES[zone])
    if when.utcoffset() != when.replace(fold=1).utcoffset():
        return None  # ambiguous or nonexistent time at a DST transition
    return _iso(when) if when.astimezone(UTC) > published else None


def rollout_deadline(post, history):
    """Only attach a terse rollout update to an open promise from the same author."""
    if post["author"] != "thsottiaux":
        return []
    text = " ".join(post["text"].lower().replace("’", "'").split())
    if not re.match(r"^(?:ok[.!] )?we(?:'re| are) going[,!.] (?:it )?will be propagated by \d", text):
        return []
    published = datetime.fromisoformat(post["published"])
    deadline = _deadline(text, published)
    if (not deadline or _NEGATIVE.search(text) or _TENTATIVE.search(text) or _plan(text)
            or _UNRELATED.search(text) or "?" in text):
        return []
    for previous in sorted(history, key=lambda p: p["published"], reverse=True):
        if previous["author"] != post["author"] or previous["published"] >= post["published"]:
            continue
        for event in previous["events"]:
            if event["kind"] in ("done", "cancelled", "announced"):
                window = event.get("window")
                if (event["kind"] == "announced" and not event.get("plan") and window
                        and window[0] <= post["published"] < deadline <= window[1]):
                    event = dict(kind="announced", at=deadline, plan="",
                                 summary="Тибо уточнил, к какому времени ожидает завершения сброса.")
                    if _PAUSE.search(text):
                        event.update(pause=True, summary=event["summary"] + " После него ожидается пауза.")
                    return [event]
                return []
    return []


def analyze(post: dict) -> list[dict]:
    """Return one event per claim. Skip ambiguous or unrelated posts."""
    author = post["author"].lower().lstrip("@")
    if author not in AUTHORS:
        return []
    published = datetime.fromisoformat(post["published"])
    if published.tzinfo is None:
        raise ValueError("published must contain a UTC offset")
    if author == "thsottiaux" and post["id"] == _TOMORROW_REPLY:
        return [dict(kind="announced", at=None, plan="", window=_day_window(published, True),
                     summary="Тибо объявил ещё один сброс на следующий день по времени Калифорнии. Точный час не указан.")]
    if author == "thsottiaux" and post["id"] in REVIEWED:
        return [
            dict(kind=kind, at=_iso(published) if kind == "done" and at is None else at,
                 plan=plan, summary=summary, **({"pause": True} if post["id"] == _HOLIDAY_FINALE else {}))
            for kind, at, plan, summary in REVIEWED[post["id"]]
        ]

    clean = re.sub(r"https?://\S+|@\w+", "", post["text"].lower())
    text = " ".join(clean.split()).replace("’", "'")
    text = re.split(r"[.!] please let (?:me|us) know if ", text, maxsplit=1)[0]
    if author != "thsottiaux" and not re.search(r"\bcodex\b", text):
        return []
    if not re.search(r"\breset(?:s|ting)?\b", text):
        return _quota(text, author)
    # A specific multi-day proposal is a lead, never a set of confirmed dates.
    series = re.search(r"\b(?:daily resets?|resets? (?:daily|every (?:single )?day))\b", text)
    if (series and author == "thsottiaux" and not _NEGATIVE.search(text)
            and re.search(r"\b(?:for (?:a few|several|the next)|next few days)\b", text)
            and not _UNRELATED.search(text.replace("every ", "")) and "?" not in text):
        return [dict(kind="hint", at=None, plan="", series=True,
                     summary="Тибо упомянул серию ежедневных сбросов. Точных дат пока нет.")]
    if re.search(r'^rt\b|["“”]|^>', text) or _UNRELATED.search(text) or _ROUTINE.search(text):
        return []
    if "chatgpt" in text and "codex" not in text:
        return []
    if "?" in text or re.search(r"\b(?:can|will|could|would) (?:you|we|i)\b", text):
        return []
    plan = _plan(text)
    if re.search(r"\b(?:except|excluding|subset|select(?:ed)? users|some users|test group|"
                 r"saved|credits?|refunds?|manual(?:ly)?|team plan)\b", text):
        return []
    pause = None
    if (author == "thsottiaux" and not plan and not _TENTATIVE.search(text)
            and not _CANCELLED.search(text)
            and not re.search(r"\b(?:claude|anthropic|gemini|copilot|cursor|grok)\b", text)):
        pause = _PAUSE.search(text)
    if pause:
        # "No more resets for a while" must not negate a separate "Reset landed".
        text = text[:pause.start()] + text[pause.end():]
    if _NEGATIVE.search(text):
        return []
    events = _reset_events(text, author, plan, published)
    if pause:
        if events and events[0]["kind"] in ("done", "announced"):
            events[0]["pause"] = True
            events[0]["summary"] += " После этого сброса Тибо ожидает паузу."
        elif not pause["one"] or re.fullmatch(_PUBLIC_RESET + r"[.!]*", text.strip()):
            return [dict(kind="pause", pause=True, at=None, plan="",
                         summary="Тибо сообщил о паузе во внеплановых сбросах лимитов Codex.")]
    return events


def _reset_events(text, author, plan, published):
    subject = AUTHORS[author]
    scope = f" ({plan})" if plan else ""
    at = None
    if _CANCELLED.search(text):
        if _TENTATIVE.search(text):
            return []
        kind = "cancelled"
        action = "о переносе" if re.search(r"postponed|delayed", text) else "об отмене"
        summary = f"{subject} сообщает {action} сброса{scope}."
    elif ((_DONE.search(text) or _RESET_NOW.search(text))
          and not _TENTATIVE.search(text) and not _FUTURE.search(text)
          and not _OTHER_DATE.search(text) and not _deadline(text, published)):
        kind, at = "done", _iso(published)
        summary = f"{subject} сообщает о сбросе лимитов{scope}."
    elif _INTENT.search(text):
        if not _TENTATIVE.search(text):
            at = _deadline(text, published)
        if at:
            kind = "announced"
            summary = f"{subject} сообщает о предстоящем сбросе лимитов{scope}."
        elif (_TOMORROW_PROMISE.search(text) and not _TENTATIVE.search(text)
              and not _OTHER_DATE.search(text) and not re.search(r"\b(?:today|tonight)\b", text)):
            return [dict(kind="announced", at=None, plan=plan, window=_day_window(published, True),
                         summary=f"{subject} объявляет о сбросе{scope} на следующий день по времени Калифорнии. Точный час не указан.")]
        else:
            kind = "hint"
            summary = f"{subject} упоминает возможный сброс{scope}. Точный срок не подтверждён."
    else:
        return []
    event = dict(kind=kind, at=at, plan=plan, summary=summary)
    if kind == "hint" and not _OTHER_DATE.search(text):
        today = bool(re.search(r"\b(today|tonight)\b", text))
        tomorrow = bool(re.search(r"\btomorrow\b", text))
        if today != tomorrow:
            # Keep the entire possible interval. Do not invent a local hour.
            event["window"] = _day_window(published, tomorrow)
    return [event]
