import { describe, expect, it } from "vitest";
import { addDays, blockSize, calculatePlan, capacity, deadlineReport, fixedFor, parseUnits, placeAll, remaining, serviceToday } from "../src/planner.js";

const today = serviceToday();
const base = (over = {}) => ({
  schema: 21, revision: 1, curricula: [], tasks: [], slots: [], save: 0, mode: "normal", recovery: 0,
  settings: { cap: 120, weekend: 90, start: 540, end: 1320, break: 10, max: 50, days: [0, 0, 0, 0, 0, 0, 0] },
  fixed: [], rest: {}, session: null, closed: [], ledger: [], ...over,
});
const course = (id, days) => ({ id, name: id, end: addDays(today, days) });
const task = (id, cur, total, position, more = {}) => ({ id, cur, title: id, total, chunk: 30, position, pre: "", ...more });
const at = (s) => s.day + String(s.start).padStart(4, "0");

describe("루틴 배치", () => {
  it("10분이 안 되는 자투리도 빠뜨리지 않는다", () => {
    for (const total of [55, 65, 95, 125, 130, 145]) for (const chunk of [10, 25, 30, 50]) {
      const plan = calculatePlan(base({ curricula: [course("a", 30)], tasks: [task("t", "a", total, 0, { chunk })] }));
      expect(remaining(plan, "t"), `${total}/${chunk}`).toBe(0);
    }
    expect(blockSize(55, 50, 50)).toBe(40);
  });

  it("하루 상한이 한 번 분량보다 짧아도 줄여서 배치한다", () => {
    const d = base({ curricula: [course("a", 30)], tasks: [task("t", "a", 100, 0, { chunk: 50 })] });
    d.settings.cap = 30; d.settings.weekend = 30;
    expect(remaining(calculatePlan(d), "t")).toBe(0);
    expect(remaining(calculatePlan({ ...d, mode: "recovery" }), "t")).toBe(0);
  });

  it("60일이 넘는 긴 계획도 끝까지 배치한다", () => {
    const tasks = Array.from({ length: 20 }, (_, i) => task("t" + i, "a", 600, i, { chunk: 50 }));
    const plan = calculatePlan(base({ curricula: [course("a", 150)], tasks }));
    expect(tasks.reduce((a, t) => a + remaining(plan, t.id), 0)).toBe(0);
  });

  it("같은 커리큘럼의 단원은 적은 순서대로 나온다", () => {
    const tasks = [0, 1, 2, 3].map((i) => task("t" + i, "a", 120, i, { chunk: 50 }));
    const plan = calculatePlan(base({ curricula: [course("a", 30)], tasks }));
    const order = [...plan.slots].sort((a, b) => at(a).localeCompare(at(b))).map((s) => s.task);
    expect(order).toEqual([...order].sort());
  });

  it("급한 커리큘럼을 먼저 해야 목표일을 지키면 그렇게 배치한다", () => {
    const d = base({ curricula: [course("late", 40), course("soon", 5)], tasks: [task("l", "late", 600, 0), task("s", "soon", 360, 1)] });
    const plan = calculatePlan(d);
    expect(deadlineReport(plan, "soon").late).toBe(0);
    expect(deadlineReport(plan, "late").late).toBe(0);
  });

  it("불가능한 목표일이면 얼마나 모자란지 알려 준다", () => {
    const plan = calculatePlan(base({ curricula: [course("a", 2)], tasks: [task("t", "a", 1200, 0)] }));
    const r = deadlineReport(plan, "a");
    expect(r.late).toBeGreaterThan(0);
    expect(r.extraPerDay).toBeGreaterThan(0);
  });

  it("고정 일정·휴식일·쉬는 시간·하루 상한을 지킨다", () => {
    const d = base({
      curricula: [course("a", 20), course("b", 30)],
      tasks: [task("a1", "a", 300, 0), task("a2", "a", 200, 1), task("b1", "b", 400, 2, { chunk: 50 })],
      fixed: [{ id: "f", title: "수업", days: [1, 2, 3, 4, 5], start: 540, end: 1080 }, { id: "n", title: "알바", days: [6], start: 1320, end: 660 }],
      rest: { [addDays(today, 2)]: 60 },
    });
    const plan = calculatePlan(d), days = {};
    plan.slots.forEach((s) => (days[s.day] ??= []).push(s));
    expect(days[addDays(today, 2)]).toBeUndefined();
    for (const [day, list] of Object.entries(days)) {
      list.sort((x, y) => x.start - y.start);
      expect(list.reduce((n, s) => n + s.dur, 0)).toBeLessThanOrEqual(capacity(plan, day));
      list.forEach((s, i) => {
        if (i) expect(s.start).toBeGreaterThanOrEqual(list[i - 1].start + list[i - 1].dur + 10);
        expect(fixedFor(plan, day).some((f) => s.start < f.end && s.start + s.dur > f.start)).toBe(false);
      });
    }
  });

  it("다시 배치해도 기록한 학습과 고정한 일정은 그대로다", () => {
    const d = base({ curricula: [course("a", 30)], tasks: [task("t", "a", 180, 0)] });
    d.slots = [
      { id: "done", task: "t", day: addDays(today, -1), start: 600, dur: 30, kind: "study", status: "DONE", actual: 30 },
      { id: "pin", task: "t", day: addDays(today, 3), start: 900, dur: 30, kind: "study", status: "PLANNED", actual: 0, pinned: true },
    ];
    const plan = calculatePlan(d);
    expect(plan.slots.filter((s) => ["done", "pin"].includes(s.id))).toEqual(d.slots);
    expect(plan.slots.reduce((a, s) => a + s.dur, 0)).toBe(180);
  });

  it("선행 학습이 끝난 뒤에 다음 학습이 온다", () => {
    const d = base({ curricula: [course("a", 30)], tasks: [task("x", "a", 90, 0), task("y", "a", 60, 1, { pre: "x" })] });
    placeAll(d, "x", today); placeAll(d, "y", today);
    const max = d.slots.filter((s) => s.task === "x").map(at).sort().at(-1);
    d.slots.filter((s) => s.task === "y").forEach((s) => expect(at(s) > max).toBe(true));
  });
});

describe("단원 목록 읽기", () => {
  it("시간 표기와 번호를 알아듣는다", () => {
    expect(parseUnits("1장 함수 90분\n2장 극한 2시간\n- 3장 미분\n\n4. 적분 (1시간 30분)\n1시간 집중 연습\n2024 기출", 60)).toEqual([
      { title: "1장 함수", total: 90 }, { title: "2장 극한", total: 120 }, { title: "3장 미분", total: 60 },
      { title: "적분", total: 90 }, { title: "1시간 집중 연습", total: 60 }, { title: "2024 기출", total: 60 },
    ]);
  });
});
