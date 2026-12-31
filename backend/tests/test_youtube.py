import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import youtube  # noqa: E402


def test_links():
    assert youtube.parse_link("https://youtu.be/kWiCuklohdY?t=3") == ("video", "kWiCuklohdY")
    assert youtube.parse_link("https://www.youtube.com/watch?v=kWiCuklohdY") == ("video", "kWiCuklohdY")
    assert youtube.parse_link("https://www.youtube.com/playlist?list=PL1234567890ab")[0] == "list"
    assert youtube.parse_link("https://evil.example/watch?v=kWiCuklohdY") is None


def test_pages():
    player = {"videoDetails": {"title": "강의", "lengthSeconds": "3600", "shortDescription": "0:00 시작"}}
    assert youtube.read_video("var ytInitialPlayerResponse = " + json.dumps(player) + ";")["seconds"] == 3600
    data = {"a": [{"playlistVideoRenderer": {"title": {"runs": [{"text": "1강"}]}, "lengthSeconds": "600"}}]}
    assert youtube.read_playlist("var ytInitialData = " + json.dumps(data) + ";")["videos"] == [{"title": "1강", "seconds": 600}]
    assert youtube.read_video("<html>robot check</html>") is None
