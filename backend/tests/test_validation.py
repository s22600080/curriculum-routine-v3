"""Unit tests for state validation and idempotency fingerprints (no database needed)."""
import copy
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as api  # noqa: E402


def base_doc():
    return {
        "schema": 21,
        "revision": 1,
        "save": 50,
        "mode": "low",
        "recovery": 1,
        "settings": {
            "cap": 120, "weekend": 90, "start": 540, "end": 1320, "break": 10, "max": 50,
            "days": [0, 0, 0, 0, 0, 0, 0],
        },
        "rest": {},
        "session": None,
        "closed": [],
        "curricula": [{"id": "c1", "name": "시험", "end": "2026-12-31", "color": "#4c7ef3"}],
        "tasks": [{"id": "t1", "cur": "c1", "title": "기초", "total": 300, "chunk": 40, "position": 0}],
        "slots": [],
        "fixed": [],
        "ledger": [],
    }


def with_slot(**overrides):
    doc = base_doc()
    slot = {"id": "s1", "task": "t1", "status": "PLANNED", "start": 600, "dur": 40, "day": "2026-12-10"}
    slot.update(overrides)
    doc["slots"] = [slot]
    return doc


def test_valid_document_passes():
    assert api.validate_state(base_doc()) is None


def test_impossible_calendar_date_is_rejected_not_crashed():
    doc = base_doc()
    doc["curricula"][0]["end"] = "2026-99-99"
    assert api.validate_state(doc) == "커리큘럼 정보가 올바르지 않아요."


def test_leap_day_rules_are_enforced():
    assert api.validate_state(with_slot(day="2026-02-29")) == "학습 일정 날짜가 올바르지 않아요."
    assert api.validate_state(with_slot(day="2028-02-29")) is None


def test_slot_time_must_fit_in_a_day():
    assert api.validate_state(with_slot(start=1441)) == "학습 일정 시간이 하루 범위를 벗어났어요."
    assert api.validate_state(with_slot(start=-1)) == "학습 일정 시간이 하루 범위를 벗어났어요."
    assert api.validate_state(with_slot(dur=1441)) == "학습 일정 시간이 하루 범위를 벗어났어요."
    assert api.validate_state(with_slot(dur=0)) == "학습 일정 시간이 하루 범위를 벗어났어요."


def test_fingerprint_is_stable_for_same_content_and_key_order():
    data = base_doc()
    reordered = dict(reversed(list(copy.deepcopy(data).items())))
    assert api.request_fingerprint(1, data) == api.request_fingerprint(1, reordered)


def test_fingerprint_changes_with_content_or_base_revision():
    data = base_doc()
    changed = copy.deepcopy(data)
    changed["save"] = 51
    assert api.request_fingerprint(1, data) != api.request_fingerprint(1, changed)
    assert api.request_fingerprint(1, data) != api.request_fingerprint(2, data)


def test_verify_password_treats_missing_hash_as_failure_not_crash():
    # 운영에서 password_hash가 비어 있는 계정이 로그인하다 500이 난 사례의 회귀 테스트
    assert api.verify_password("anything", None) is False
    assert api.verify_password("anything", "") is False
    assert api.verify_password("anything", "not-a-known-format") is False
    assert api.verify_password("right-pass-123", api.hash_password("right-pass-123")) is True
