# © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
"""Open Reset Radar with local Codex reset times. Python 3.12+, no dependencies.

Double-click on Windows, or run python -B open_radar.pyw --check to test the
read-only connection without opening a browser or printing account details.
"""

import asyncio
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time
from urllib.parse import urlencode
import webbrowser


SITE = "https://koffelov.github.io/reset-radar/"
WINDOWS = {10080: "week", 300: "short"}


def codex_binary():
    # Explorer and the Codex terminal may have different PATHs.
    if os.name == "nt" and os.getenv("LOCALAPPDATA"):
        root = Path(os.environ["LOCALAPPDATA"]) / "OpenAI/Codex/bin"
        paths = [p for p in root.glob("*/codex.exe") if p.is_file()]
        if paths:
            return max(paths, key=lambda p: p.stat().st_mtime)
    binary = shutil.which("codex.exe" if os.name == "nt" else "codex")
    if not binary:
        raise FileNotFoundError("Codex CLI")
    return binary


def reset_times(result):
    limits = (result.get("rateLimitsByLimitId") or {}).get("codex")
    if not limits:
        limits = result.get("rateLimits") or {}
        if limits.get("limitId") not in ("codex", None):
            return {}
    dates = {}
    for key in ("primary", "secondary"):
        window = limits.get(key) or {}
        minutes, stamp = window.get("windowDurationMins"), window.get("resetsAt")
        if minutes in WINDOWS and type(stamp) is int and stamp > time.time():
            dates[WINDOWS[minutes]] = stamp
    return dates


async def read_dates():
    process = await asyncio.create_subprocess_exec(
        codex_binary(), "app-server", "--stdio",
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )

    async def send(**message):
        process.stdin.write((json.dumps(message) + "\n").encode())
        await process.stdin.drain()

    async def receive(request_id):
        while line := await process.stdout.readline():
            message = json.loads(line)
            if message.get("id") == request_id and "method" not in message:
                return message["result"]
        raise EOFError

    try:
        async with asyncio.timeout(18):
            client = {"name": "reset_radar", "title": "Reset Radar", "version": "1.0.0"}
            await send(id=1, method="initialize", params={"clientInfo": client})
            await receive(1)
            await send(method="initialized")
            await send(id=2, method="account/rateLimits/read")
            return reset_times(await receive(2))
    finally:
        process.stdin.close()
        try:
            await asyncio.wait_for(process.wait(), timeout=3)
        except TimeoutError:
            if process.returncode is None:
                process.kill()
            await process.wait()


def notify(text):
    if os.name == "nt":
        from ctypes import windll
        windll.user32.MessageBoxW(None, text, "Reset Radar", 0x40)
    else:
        print(text, file=sys.stderr)


def main():
    try:
        dates = asyncio.run(read_dates())
    except (OSError, EOFError, ValueError, TypeError, LookupError, AttributeError):
        dates = {}
    if "--check" in sys.argv:
        if sys.stdout:
            print("Available windows:", ", ".join(dates) or "none")
        return 0 if dates else 1
    if not dates:
        notify("Не удалось получить даты сброса. Проверьте вход в Codex. "
               "Откроется общий прогноз без обновления личных дат.")
    # Fragments stay in the browser and are not sent to GitHub Pages.
    url = SITE + ("#" + urlencode(dates) if dates else "")
    if not webbrowser.open(url):
        notify("Не удалось запустить браузер. Откройте " + SITE)
    return 0


if __name__ == "__main__":
    sys.exit(main())
