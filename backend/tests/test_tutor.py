import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import tutor


def answer(payload):
    return {"candidates": [{"content": {"parts": [{"text": json.dumps(payload)}]}}]}


def test_plan_is_cleaned_and_clamped():
    plan = tutor.parse_plan(answer({"title": "신경망", "stages": [
        {"goal": "구조를\n설명한다", "items": [{"kind": "실습", "title": "그려 보기", "minutes": 7},
                                          {"kind": "x", "title": "", "minutes": 30}]}]}))
    assert plan["stages"] == [{"goal": "구조를 설명한다", "items": [{"kind": "실습", "title": "그려 보기", "minutes": 10}]}]


def test_bad_answers_are_rejected():
    for bad in ({}, {"candidates": []}, answer({"stages": []}), answer([1])):
        assert tutor.parse_plan(bad) is None


def test_video_goes_as_file_and_deadline_goes_in_prompt():
    body = tutor.request_body(tutor.prompt(14, 600), "https://www.youtube.com/watch?v=abcdefghijk")
    assert body["contents"][0]["parts"][0]["file_data"]["file_uri"].endswith("abcdefghijk")
    assert "14일" in body["contents"][0]["parts"][1]["text"] and "600분" in body["contents"][0]["parts"][1]["text"]


def test_busy_model_falls_back(monkeypatch):
    import io
    import urllib.error

    seen = []

    def fake(request, timeout):
        seen.append(request.full_url)
        if len(seen) == 1:
            raise urllib.error.HTTPError(request.full_url, 503, "busy", None, None)
        plan = '{"title":"t","stages":[{"goal":"g","items":[{"kind":"강의","title":"a","minutes":30}]}]}'
        return io.BytesIO(json.dumps({"candidates": [{"content": {"parts": [{"text": plan}]}}]}).encode())

    monkeypatch.setattr(tutor.urllib.request, "urlopen", fake)
    assert tutor.generate(5, 100, key="k" * 30)["title"] == "t"
    assert "gemini-3.6-flash" in seen[1]
