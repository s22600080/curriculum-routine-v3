import React from 'react';
import { ArrowUpRight, BookOpen, Check, ChevronRight, CircleCheck, Flame, Play, Plus, RefreshCw, Sun, Target, Timer } from 'lucide-react';
import { PlannerAccent } from './craft.jsx';

const pad = (n) => String(n).padStart(2, '0');
const hm = (n) => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`;

/** 화면 구성만 담당하며 배치와 세션 처리는 기존 콜백을 쓴다. */
export function TodayView({ slots, now, partOf = () => '', taskOf, courseOf, statusText, streak, focus, percent, overdue, activeId, next, fresh, onOpen, onStart, onFocus, onAdd, onTidy }) {
  const done = slots.filter((s) => s.status === 'DONE').length;
  const open = slots.filter((s) => s.status === 'PLANNED');
  const hero = open.find((s) => s.id === activeId) ?? open.find((s) => s.start + s.dur > now) ?? open[0];
  const name = (s) => `${s.kind === 'review' ? '복습 · ' : ''}${taskOf(s)?.title ?? '학습'}${partOf(s) ? ` (${partOf(s)})` : ''}`;
  const progress = slots.length ? Math.round(done / slots.length * 100) : 0;
  return <div className="today-studio">
    {overdue > 0 && <button type="button" onClick={onTidy} className="studio-review-notice"><RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="flex-1">기록하지 않은 지난 학습이 {overdue}개 있어요</span><span className="font-semibold">정리하기</span><ChevronRight className="h-4 w-4" aria-hidden="true" /></button>}
    <div className="today-columns">
      <div className="space-y-5 min-w-0">
        {hero ? <section aria-label="지금 할 학습" className="focus-card"><PlannerAccent/>
          <div className="flex items-center justify-between gap-3"><span className="studio-eyebrow text-indigo-200">FOCUS SESSION</span><span className="focus-state"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />{hero.id === activeId ? '집중하는 중' : hero.start <= now && now < hero.start + hero.dur ? '지금 할 시간이에요' : hero.start > now ? '다음 학습' : '아직 안 했어요'}</span></div>
          <div className="focus-card-content"><p className="text-sm text-indigo-100">{courseOf(hero).name}</p><h2>{name(hero)}</h2><p className="mt-3 text-sm leading-6 text-indigo-100">하나의 학습에, 온전히 집중하는 시간.</p></div>
          <div className="focus-meta"><span><Timer className="h-4 w-4" aria-hidden="true" />{hero.dur}분 집중</span><span>{hm(hero.start)} – {hm(hero.start + hero.dur)}</span></div>
          <div className="mt-6 flex flex-wrap gap-3"><button type="button" onClick={() => (hero.id === activeId ? onFocus() : onStart(hero))} className="focus-start"><Play className="h-4 w-4" aria-hidden="true" />{hero.id === activeId ? '집중 화면 보기' : '집중 시작'}<ArrowUpRight className="ml-auto h-4 w-4" aria-hidden="true" /></button><button type="button" onClick={() => onOpen(hero)} className="focus-record">바로 기록</button></div>
        </section> : <section className="studio-finished" aria-label="지금 할 학습"><span className="studio-icon-box"><Sun className="h-6 w-6" aria-hidden="true" /></span><p className="studio-eyebrow mt-6">A LITTLE ROOM TO BREATHE</p><h2 className="mt-3 text-2xl font-semibold">{slots.length ? '오늘의 계획을 돌아볼까요?' : '잠시, 숨을 고르는 시간'}</h2><p className="mt-3 text-sm leading-7 text-muted">{slots.length ? '쌓아 온 기록을 확인하고 가볍게 하루를 마무리해요.' : '비어 있는 시간도 좋은 계획의 일부예요.'}</p><button type="button" onClick={onTidy} className="studio-button mt-6">하루 정리하기<ChevronRight className="h-4 w-4" aria-hidden="true" /></button></section>}
        <section aria-label="오늘 요약" className="studio-metrics">
          {[[Flame, '연속', streak, '일'], [Timer, '집중 시간', focus, '분'], [Target, '이번 주', percent, '%']].map(([Icon, label, value, unit]) => <div key={label}><Icon className="h-4 w-4 text-brand" aria-hidden="true" /><p className="mt-4 text-xs text-muted">{label}</p><p className="metric-value mt-1"><strong className="text-2xl font-semibold tabular-nums">{value}<span className="metric-unit text-xs text-muted">{unit}</span></strong></p></div>)}
        </section>
        <div className="studio-tip"><BookOpen className="h-5 w-5 shrink-0 text-brand" aria-hidden="true" /><div><p className="text-sm font-semibold">{fresh && hero ? '첫 집중, 가볍게 시작해요' : '완벽함보다, 꾸준한 나의 속도'}</p><p className="mt-1 text-xs leading-6 text-muted">{fresh && hero ? <><b className="text-ink">집중 시작</b>으로 타이머를 켜고, 이미 끝낸 학습은 <b className="text-ink">바로 기록</b>해요. 못 한 날은 다음 날로 다시 넣어 드려요.</> : '작은 실천도 기록으로 남아요. 오늘의 에너지에 맞춰 하나씩 이어 가세요.'}</p></div></div>
      </div>
      <section aria-label="오늘 할 일" className="studio-agenda">
        <div className="flex items-center justify-between gap-3"><div><p className="studio-eyebrow">DAILY ROUTINE</p><h2 className="mt-2 text-lg font-semibold">오늘 할 일</h2></div><span className="studio-count tabular-nums">{done} / {slots.length}</span></div>
        <div className="agenda-progress-label"><span>오늘의 달성률</span><strong>{progress}%</strong></div>
        <div className="agenda-progress" role="progressbar" aria-label="오늘 학습 완료율" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress}%` }} /></div>
        <ul className="agenda-list">
          {slots.map((s) => <li key={s.id} className={`agenda-item ${s.status === 'DONE' ? 'is-complete' : ''} ${s.kind === 'review' ? 'is-review' : ''}`}>
            <button type="button" onClick={() => onOpen(s)} className="agenda-open"><span className="agenda-check" style={s.status === 'PLANNED' ? { borderColor: courseOf(s).color } : undefined}>{s.status === 'DONE' ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : s.kind === 'review' ? <RefreshCw className="h-3 w-3" aria-hidden="true" /> : null}</span><span className="min-w-0 flex-1"><span className="agenda-course">{courseOf(s).name}</span><span className="agenda-title">{name(s)}</span><span className="agenda-time">{hm(s.start)} <span aria-hidden="true">·</span> {s.dur}분 <span className="agenda-status">{statusText[s.status]}</span></span></span></button>
            {s.status === 'PLANNED' && s.id !== activeId && <button type="button" aria-label={`${name(s)} 집중 시작`} onClick={() => onStart(s)} className="agenda-play"><Play className="h-4 w-4" aria-hidden="true" /></button>}
          </li>)}
        </ul>
        {!slots.length && <div className="agenda-empty"><CircleCheck className="mx-auto mb-4 h-8 w-8 text-brand" aria-hidden="true" /><p>오늘은 배치된 학습이 없어요.</p><p className="mt-2 text-xs leading-6">{next ? `다음 학습은 ${next} 이에요.` : '새 학습을 추가해 나의 루틴을 만들어 보세요.'}</p></div>}
        <button type="button" onClick={onAdd} className="agenda-add"><Plus className="h-4 w-4" aria-hidden="true" />학습 추가</button>
        <p className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-muted"><CircleCheck className="h-3.5 w-3.5" aria-hidden="true" />완료한 만큼, 나의 실력이 쌓여요</p>
      </section>
    </div>
  </div>;
}
