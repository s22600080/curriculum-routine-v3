import React from 'react';
import { Check, ChevronRight, Flame, Play, Plus, Target, Timer } from 'lucide-react';

const pad = (n) => String(n).padStart(2, '0');
const hm = (n) => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`;

/** 앱을 열면 처음 보이는 화면: 지금 할 것 하나와 오늘 목록 */
export function TodayView({ slots, now, partOf = () => '', taskOf, courseOf, statusText, streak, focus, percent, overdue, activeId, next, fresh, onOpen, onStart, onFocus, onAdd, onTidy }) {
  const done = slots.filter((s) => s.status === 'DONE').length;
  const open = slots.filter((s) => s.status === 'PLANNED');
  // 지금 시간에 걸친 것, 다음 것, 지나간 것 순서로 하나를 고른다
  const hero = open.find((s) => s.id === activeId) ?? open.find((s) => s.start + s.dur > now) ?? open[0];
  const name = (s) => `${s.kind === 'review' ? '복습 · ' : ''}${taskOf(s)?.title ?? '학습'}${partOf(s) ? ` (${partOf(s)})` : ''}`;
  return <div className="mx-auto max-w-2xl space-y-4">
    {overdue > 0 && <button type="button" onClick={onTidy} className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-[#fcf1e2] px-4 text-left text-sm text-[#7a4c12]"><span className="flex-1">기록하지 않은 지난 학습이 {overdue}개 있어요</span><span className="font-semibold">정리하기</span><ChevronRight className="h-4 w-4" aria-hidden="true" /></button>}

    {hero && <section aria-label="지금 할 학습" className="rounded-3xl bg-brand p-5 text-white sm:p-6">
      <p className="text-sm text-[#e2d9ff]">{hero.id === activeId ? '집중하는 중' : hero.start <= now && now < hero.start + hero.dur ? '지금 할 시간이에요' : hero.start > now ? '다음 학습' : '아직 안 했어요'}</p>
      <h2 className="mt-1 text-2xl font-semibold leading-snug">{name(hero)}</h2>
      <p className="mt-2 text-sm text-[#e2d9ff]">{courseOf(hero).name} · {hm(hero.start)} · {hero.dur}분</p>
      <div className="mt-5 flex gap-2">
        <button type="button" onClick={() => (hero.id === activeId ? onFocus() : onStart(hero))} className="flex min-h-13 flex-1 items-center justify-center gap-2 rounded-2xl bg-white px-4 text-base font-semibold text-[#4a33a3]"><Play className="h-5 w-5" aria-hidden="true" />{hero.id === activeId ? '집중 화면 보기' : '집중 시작'}</button>
        <button type="button" onClick={() => onOpen(hero)} className="min-h-13 rounded-2xl bg-white/15 px-4 text-base font-medium">바로 기록</button>
      </div>
    </section>}

    {/* 첫날에는 0뿐인 숫자 대신 할 일 하나만 말한다 */}
    {fresh && hero ? <p className="rounded-2xl border border-line bg-white px-4 py-3 text-sm leading-6 text-muted">공부를 시작할 때 <b className="text-ink">집중 시작</b>을, 이미 끝냈으면 <b className="text-ink">바로 기록</b>을 누르면 돼요. 못 한 날은 다음 날로 다시 넣어 드려요.</p> : <section aria-label="오늘 요약" className="grid grid-cols-3 gap-2">
      {[[Flame, '연속', `${streak}일`], [Timer, '집중 시간', `${focus}분`], [Target, '이번 주', `${percent}%`]].map(([Icon, label, value]) => <div key={label} className="rounded-2xl border border-line bg-white p-3 text-center"><p className="flex items-center justify-center gap-1 text-xs text-muted"><Icon className="h-3.5 w-3.5 text-brand" aria-hidden="true" />{label}</p><p className="mt-1 text-lg font-semibold tabular-nums">{value}</p></div>)}
    </section>}

    <section aria-label="오늘 할 일" className="rounded-3xl border border-line bg-white p-4 sm:p-5">
      <div className="flex items-baseline justify-between"><h2 className="text-base font-semibold">오늘 할 일</h2><span className="text-sm text-muted tabular-nums">{done} / {slots.length}</span></div>
      {slots.length > 0 && <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#f0edf6]"><div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${(done / slots.length) * 100}%` }} /></div>}
      <ul className="mt-2 divide-y divide-line">
        {slots.map((s) => <li key={s.id} className="flex items-center gap-1">
          <button type="button" onClick={() => onOpen(s)} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2 text-left">
            <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 ${s.status === 'DONE' ? 'border-brand bg-brand text-white' : 'border-[#cfc8e2]'}`} style={s.status === 'PLANNED' ? { borderColor: courseOf(s).color } : undefined}>{s.status === 'DONE' && <Check className="h-4 w-4" aria-hidden="true" />}</span>
            <span className="min-w-0 flex-1"><span className={`block truncate text-[15px] ${s.status === 'DONE' ? 'text-muted line-through' : 'font-medium'}`}>{name(s)}</span><span className="mt-0.5 block truncate text-[13px] text-muted">{hm(s.start)} · {s.dur}분 · {s.status === 'PLANNED' ? courseOf(s).name : statusText[s.status]}</span></span>
          </button>
          {s.status === 'PLANNED' && s.id !== activeId && <button type="button" aria-label={`${name(s)} 집중 시작`} onClick={() => onStart(s)} className="grid h-12 w-12 shrink-0 place-items-center rounded-full text-brand hover:bg-paper"><Play className="h-5 w-5" aria-hidden="true" /></button>}
        </li>)}
      </ul>
      {!slots.length && <p className="py-6 text-center text-sm leading-6 text-muted">오늘은 배치된 학습이 없어요.{next && <><br />다음 학습은 {next} 이에요.</>}</p>}
      <button type="button" onClick={onAdd} className="mt-2 flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#cfc8e2] text-sm text-muted hover:bg-paper"><Plus className="h-4 w-4" aria-hidden="true" />학습 추가</button>
    </section>
  </div>;
}
