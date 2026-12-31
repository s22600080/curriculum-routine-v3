"""유튜브 강의 링크에서 제목·길이·챕터 설명을 읽는다. API 키가 필요 없는 공개 페이지만 본다."""
import json
import re
import urllib.request
from typing import Any, Optional
from urllib.parse import parse_qs, urlparse

HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"}
ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
LIST_RE = re.compile(r"^[A-Za-z0-9_-]{10,64}$")
MAX_BYTES = 4_000_000


def parse_link(link: str) -> Optional[tuple[str, str]]:
    """('list' | 'video', 식별자). 유튜브 주소가 아니면 None."""
    url = urlparse(link.strip())
    if url.scheme not in ("http", "https") or url.hostname not in HOSTS:
        return None
    query = parse_qs(url.query)
    listed = query.get("list", [""])[0]
    if LIST_RE.match(listed):
        return "list", listed
    parts = [p for p in url.path.split("/") if p]
    if url.hostname == "youtu.be":
        video = parts[0] if parts else ""
    elif parts[:1] in (["shorts"], ["live"], ["embed"]) and len(parts) > 1:
        video = parts[1]
    else:
        video = query.get("v", [""])[0]
    return ("video", video) if ID_RE.match(video) else None


def _json_after(page: str, name: str) -> Any:
    found = re.search(name + r"\s*=\s*(?=\{)", page)
    if not found:
        return None
    try:
        return json.JSONDecoder().raw_decode(page, found.end())[0]
    except ValueError:
        return None


def _walk(node: Any, key: str):
    if isinstance(node, dict):
        if key in node:
            yield node[key]
        for value in node.values():
            yield from _walk(value, key)
    elif isinstance(node, list):
        for value in node:
            yield from _walk(value, key)


def _seconds(clock: str) -> int:
    total = 0
    for part in clock.split(":"):
        total = total * 60 + int(part)
    return total


def read_video(page: str) -> Optional[dict]:
    details = (_json_after(page, "ytInitialPlayerResponse") or {}).get("videoDetails") or {}
    length = int(details.get("lengthSeconds") or 0)
    if not details.get("title") or not length:
        return None
    return {"kind": "video", "title": details["title"], "seconds": length,
            "description": str(details.get("shortDescription") or "")[:8000]}


def read_playlist(page: str) -> Optional[dict]:
    data = _json_after(page, "ytInitialData")
    if not data:
        return None
    videos = []
    for item in _walk(data, "playlistVideoRenderer"):
        title = "".join(run.get("text", "") for run in item.get("title", {}).get("runs", []))
        if title and item.get("lengthSeconds"):
            videos.append({"title": title, "seconds": int(item["lengthSeconds"])})
    if not videos:  # 새 화면 형식
        for item in _walk(data, "lockupViewModel"):
            title = next(_walk(item.get("metadata", {}), "title"), {})
            clock = next((t for t in _walk(item.get("contentImage", {}), "text")
                          if isinstance(t, str) and re.fullmatch(r"(\d+:)?\d{1,2}:\d{2}", t)), None)
            if isinstance(title, dict) and title.get("content") and clock:
                videos.append({"title": title["content"], "seconds": _seconds(clock)})
    if not videos:
        return None
    meta = next(_walk(data, "playlistMetadataRenderer"), {})
    return {"kind": "list", "title": meta.get("title") or "재생목록", "videos": videos[:200]}


def fetch(kind: str, ident: str) -> Optional[dict]:
    # 주소는 여기서 새로 만든다. 사용자가 적은 주소로는 접속하지 않는다.
    url = ("https://www.youtube.com/playlist?list=" if kind == "list" else "https://www.youtube.com/watch?v=") + ident
    request = urllib.request.Request(url, headers={
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36",
        "Accept-Language": "ko,en;q=0.8", "Cookie": "CONSENT=YES+1"})
    with urllib.request.urlopen(request, timeout=10) as response:
        page = response.read(MAX_BYTES).decode("utf-8", "replace")
    return (read_playlist if kind == "list" else read_video)(page)
