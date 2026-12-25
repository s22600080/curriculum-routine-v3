// 안드로이드 앱(android/)이 화면에 끼워 넣는 다리. 웹에서는 없다.
export const native = () => (typeof window === 'undefined' ? null : window.RoutineApp ?? null);

const toBase64 = (text) => {
  const bytes = new TextEncoder().encode(text);
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
};

export function saveText(name, text) {
  const app = native();
  if (app) {
    app.saveFile(name, 'application/json', toBase64(text));
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// 위젯, 시작 전 알림, 타이머 알림에 쓸 내용만 추린다. 어제부터 2주 뒤까지면 충분하다.
export function nativeSnapshot(data, from, to) {
  const tasks = new Map(data.tasks.map((t) => [t.id, t]));
  const courses = new Map(data.curricula.map((c) => [c.id, c]));
  const title = (s) => `${s.kind === 'review' ? '복습 · ' : ''}${tasks.get(s.task)?.title ?? '학습'}`;
  const slots = data.slots
    .filter((s) => s.day >= from && s.day <= to && s.status !== 'CANCELLED')
    .sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start)
    .map((s) => ({
      id: s.id, day: s.day, start: s.start, dur: s.dur, title: title(s), status: s.status,
      color: courses.get(tasks.get(s.task)?.cur)?.color ?? '#7958cc',
    }));
  const run = data.session;
  const slot = run && data.slots.find((s) => s.id === run.slotId);
  const session = slot && run.running ? { id: slot.id, title: title(slot), end: run.started - run.elapsed + slot.dur * 60000 } : null;
  return { slots, session };
}
