import { describe, expect, it, vi } from "vitest";
import { addDays, addFocus, blockSize, calculatePlan, capacity, deadlineReport, fixedFor, focusOn, moveTask, yieldFor, parseUnits, partOf, placeAll, placeCourse, remaining, shiftBack, serviceToday, streak, dateKey } from "../src/planner.js";
import { nativeSnapshot } from "../src/native.js";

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

describe('이어 온 날과 집중 시간',()=>{
  const base=(slots,rest={})=>({slots,rest,settings:{}});
  const s=(day,actual,status=actual?'DONE':'MISSED')=>({day,actual,status});
  it('배치가 없던 날과 휴식일은 끊지 않고, 못 한 날은 끊는다',()=>{
    expect(streak(base([s('2026-01-01',10),s('2026-01-03',10),s('2026-01-04',10)]),'2026-01-05')).toBe(3);
    expect(streak(base([s('2026-01-01',10),s('2026-01-02',0),s('2026-01-03',10)]),'2026-01-03')).toBe(1);
    expect(streak(base([s('2026-01-01',10),s('2026-01-02',0,'PLANNED'),s('2026-01-03',10)],{'2026-01-02':60}),'2026-01-03')).toBe(2);
    expect(streak(base([s('2026-01-01',10),s('2026-01-02',0,'PLANNED')]),'2026-01-02')).toBe(1);
    expect(streak(base([]),'2026-01-02')).toBe(0);
  });
  it('집중 시간을 날짜별로 더하고 90일만 남긴다',()=>{
    const d=base([]);
    addFocus(d,20000,'2026-01-01');expect(d.settings.focus).toBeUndefined();
    addFocus(d,25*60000,'2026-01-01');addFocus(d,5*60000,'2026-01-01');
    expect(focusOn(d,'2026-01-01')).toBe(30);expect(focusOn(d,'2026-01-02')).toBe(0);
    for(let i=0;i<100;i++)addFocus(d,60000,addDays('2026-02-01',i));
    expect(Object.keys(d.settings.focus).length).toBe(90);
  });
  it('앱에는 필요한 날의 일정과 타이머 끝나는 때만 보낸다',()=>{
    const d={curricula:[{id:'c',color:'#123456'}],tasks:[{id:'t',cur:'c',title:'함수'}],session:{slotId:'a',elapsed:60000,started:1000000,running:true},
      slots:[{id:'a',task:'t',day:'2026-01-02',start:600,dur:30,kind:'study',status:'PLANNED'},{id:'b',task:'t',day:'2026-01-02',start:540,dur:10,kind:'review',status:'DONE'},{id:'x',task:'t',day:'2026-01-02',start:700,dur:30,status:'CANCELLED'},{id:'y',task:'t',day:'2026-03-02',start:600,dur:30,status:'PLANNED'}]};
    const n=nativeSnapshot(d,'2026-01-01','2026-01-10');
    expect(n.slots.map(z=>[z.id,z.title,z.color])).toEqual([['b','복습 · 함수','#123456'],['a','함수','#123456']]);
    expect(n.session).toEqual({id:'a',title:'함수',end:1000000-60000+30*60000});
    expect(nativeSnapshot({...d,session:{...d.session,running:false}},'2026-01-01','2026-01-10').session).toBeNull();
  });
});

describe("목표일까지 고르게 나누기", () => {
  const units = [90, 60, 120, 60, 90].map((n, i) => task("u" + i, "a", n, i, { pre: i ? "u" + (i - 1) : "" }));
  const lastDay = (d) => d.slots.map((s) => s.day).sort().at(-1);
  it("4주 계획을 며칠 만에 몰아넣지 않고, 목표일도 지킨다", () => {
    const d = base({ curricula: [course("a", 28)], tasks: units });
    placeCourse(d, "a", today);
    units.forEach((u) => expect(remaining(d, u.id)).toBe(0));
    expect(lastDay(d) >= addDays(today, 18)).toBe(true);
    expect(deadlineReport(d, "a").late).toBe(0);
    const plan = calculatePlan(d);
    expect(lastDay(plan) >= addDays(today, 18)).toBe(true);
    const first = units.map((u) => plan.slots.filter((s) => s.task === u.id).map(at).sort()[0]);
    expect([...first].sort()).toEqual(first);
  });
  it("빨리 끝내기를 고르면 앞에서부터 채운다", () => {
    const d = base({ curricula: [course("a", 28)], tasks: units });
    d.settings.fast = ["a"];
    placeCourse(d, "a", today);
    expect(lastDay(d) <= addDays(today, 7)).toBe(true);
  });
  it("빠듯하면 목표일을 지키는 것이 먼저다", () => {
    const make = () => base({ curricula: [course("a", 6)], tasks: [task("t", "a", 560, 0)] });
    const d = make(), packed = make();
    placeCourse(d, "a", today); placeAll(packed, "t", today);
    expect(deadlineReport(d, "a").late).toBeLessThanOrEqual(deadlineReport(packed, "a").late);
  });
  it("몇 번째 조각인지 알려 준다", () => {
    const d = base({ curricula: [course("a", 28)], tasks: [task("t", "a", 90, 0), task("one", "a", 30, 1)] });
    placeCourse(d, "a", today);
    const t = d.slots.filter((s) => s.task === "t").sort((a, b) => (at(a) < at(b) ? -1 : 1));
    expect(t.map((s) => partOf(d, s))).toEqual(["1/3", "2/3", "3/3"]);
    expect(partOf(d, d.slots.find((s) => s.task === "one"))).toBe("");
  });
});

describe("내일로 미루기", () => {
  const units = [60, 90, 60, 120].map((n, i) => task("u" + i, "a", n, i, { pre: i ? "u" + (i - 1) : "" }));
  const make = () => {
    const d = base({ curricula: [course("a", 28), course("b", 20)], tasks: [...units, task("w0", "b", 300, 0)] });
    placeCourse(d, "a", today); placeCourse(d, "b", today);
    return d;
  };
  const spots = (d) => d.slots.map((s) => `${at(s)}/${s.dur}`).sort();
  it("그 과정의 뒤 일정만 한 칸씩 밀고, 다른 과정과 순서와 분량은 그대로 둔다", () => {
    const d = make(), first = d.slots.filter((s) => s.task === "u0").sort((a, b) => (at(a) < at(b) ? -1 : 1))[0];
    const other = d.slots.filter((s) => s.task === "w0").map(at).sort(), old = spots(d), from = addDays(first.day > today ? first.day : today, 1);
    const put = shiftBack(d, first.id, from);
    expect(put.id).toBe(first.id);
    expect(put.day >= from).toBe(true);
    expect(d.slots.filter((s) => s.task === "w0").map(at).sort()).toEqual(other);
    expect(old.filter((x) => !spots(d).includes(x)).length).toBe(1);
    const order = units.map((u) => d.slots.filter((s) => s.task === u.id).map(at).sort()[0]);
    expect([...order].sort()).toEqual(order);
    units.forEach((u) => expect(remaining(d, u.id)).toBe(0));
    expect(new Set(d.slots.map(at)).size).toBe(d.slots.length);
  });
  it("여러 번 미뤄도 겹치거나 사라지지 않는다", () => {
    const d = make(), total = d.slots.reduce((a, s) => a + s.dur, 0);
    for (let i = 0; i < 12; i++) {
      const s = [...d.slots].sort((a, b) => (at(a) < at(b) ? -1 : 1))[i % 5];
      shiftBack(d, s.id, addDays(s.day > today ? s.day : today, 1));
      expect(d.slots.reduce((a, z) => a + z.dur, 0)).toBe(total);
      const byDay = {};
      d.slots.forEach((z) => (byDay[z.day] ||= []).push(z));
      Object.entries(byDay).forEach(([day, list]) => {
        list.sort((a, b) => a.start - b.start);
        list.slice(1).forEach((z, k) => expect(z.start).toBeGreaterThanOrEqual(list[k].start + list[k].dur));
        expect(list.reduce((a, z) => a + z.dur, 0)).toBeLessThanOrEqual(capacity(d, day));
      });
    }
  });
  it("오늘 패스한 단원은 오늘 다시 넣지 않는다", () => {
    const d = base({ curricula: [course("a", 28)], tasks: [task("t", "a", 60, 0)] });
    d.slots.push({ id: "p", task: "t", day: today, start: 600, dur: 30, kind: "study", status: "CANCELLED", cancelReason: "USER_PASS", actual: 0 });
    const plan = calculatePlan(d).slots.filter((s) => s.status === "PLANNED");
    expect(plan.length).toBeGreaterThan(0);
    expect(plan.every((s) => s.day > today)).toBe(true);
  });
});

describe("단원 시간", () => {
  it("너무 크거나 0인 시간은 말없이 바꾸지 않고 표시한다", () => {
    const [big, zero, ok] = parseUnits("문학 99999분\n독서 0분\n문법 90분", 60);
    expect([big.title, big.wrong]).toEqual(["문학", "over"]);
    expect(zero.wrong).toBe("zero");
    expect(ok).toEqual({ title: "문법", total: 90 });
  });
});

describe("단원 순서", () => {
  it("위아래로 옮기면 선행도 새 순서로 이어지고 일정이 따라온다", () => {
    const d = base({ curricula: [course("a", 28)], tasks: ["x", "y", "z"].map((id, i, l) => task(id, "a", 60, i, { pre: i ? l[i - 1] : "" })) });
    placeCourse(d, "a", today);
    expect(moveTask(d, "z", -1)).toBe(true);
    const list = [...d.tasks].sort((a, b) => a.position - b.position);
    expect(list.map((t) => [t.id, t.pre])).toEqual([["x", ""], ["z", "x"], ["y", "z"]]);
    const plan = calculatePlan(d), first = (id) => plan.slots.filter((s) => s.task === id).map(at).sort()[0];
    expect(first("x") < first("z") && first("z") < first("y")).toBe(true);
    expect(moveTask(d, "x", -1)).toBe(false);
  });
});

describe("급한 새 과목", () => {
  it("넉넉한 과목이 비켜 주면 들어갈 때는 안 들어간다고 하지 않는다", () => {
    const d = base({ curricula: [course("math", 14)], tasks: [0, 1, 2, 3].map((i) => task("m" + i, "math", 90, i)) });
    placeCourse(d, "math", today);
    d.curricula.push(course("sci", 2)); d.tasks.push(task("s", "sci", 280, 9));
    placeCourse(d, "sci", today);
    const before = deadlineReport(d, "sci").late, moved = yieldFor(d, "sci");
    expect(before === 0 || moved).toBe(true);
    expect(deadlineReport(d, "sci").late).toBeLessThanOrEqual(before);
    expect(deadlineReport(d, "math").late).toBe(0);
  });
  it("비켜 줄 자리가 없으면 다른 과목을 건드리지 않는다", () => {
    const d = base({ curricula: [course("a", 1)], tasks: [task("x", "a", 200, 0)] });
    placeCourse(d, "a", today); const kept = JSON.stringify(d.slots), late = deadlineReport(d, "a").late;
    d.curricula.push(course("b", 1)); d.tasks.push(task("y", "b", 2000, 1)); 
    const changed = yieldFor(d, "b");
    if (!changed) expect(JSON.stringify(d.slots)).toBe(kept);
    expect(deadlineReport(d, "a").late).toBeLessThanOrEqual(late);
  });
});
 
describe("서비스 날짜 경계", () => {
  it("오전 4시 전에는 전날, 4시부터는 오늘로 계산한다", () => {
    vi.useFakeTimers();
    try {
      const at = (hour, minute) => new Date(2026, 11, 28, hour, minute, 0, 0);
      vi.setSystemTime(at(0, 0));
      expect(serviceToday()).toBe("2026-12-27");
      vi.setSystemTime(at(3, 59));
      expect(serviceToday()).toBe("2026-12-27");
      vi.setSystemTime(at(4, 0));
      expect(serviceToday()).toBe("2026-12-28");
      vi.setSystemTime(at(23, 59));
      expect(serviceToday()).toBe("2026-12-28");
      expect(dateKey(new Date(2026, 11, 28, 3, 59))).toBe("2026-12-28");
    } finally {
      vi.useRealTimers();
    }
  });
});
