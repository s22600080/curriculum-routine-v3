import React, { useEffect, useRef, useState } from 'react';
import { Check, Pause, Play, X } from 'lucide-react';
import { native } from './native.js';
import { DialMarks } from './craft.jsx';

const pad = (n) => String(n).padStart(2, '0');
const text = (ms) => {
  const s = Math.ceil(Math.abs(ms) / 1000);
  return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
};

function chime() {
  try {
    const ctx = new AudioContext();
    [660, 880, 1100].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), at = ctx.currentTime + i * 0.22;
      o.frequency.value = f;
      g.gain.setValueAtTime(0.18, at);
      g.gain.exponentialRampToValueAtTime(0.001, at + 0.5);
      o.connect(g).connect(ctx.destination);
      o.start(at);
      o.stop(at + 0.55);
    });
    setTimeout(() => ctx.close(), 1500);
  } catch { /* 소리를 못 내도 화면은 바뀐다 */ }
  navigator.vibrate?.([200, 100, 200]);
}

/** 집중 화면. 남은 시간을 크게 보여 주고, 다 되면 소리를 내고 넘긴 시간을 센다. */
export function FocusScreen({ session, elapsedMs, minutes, title, course, url, onToggle, onFinish, onStop, onClose }) {
  const [, tick] = useState(0);
  const box = useRef(null);
  const total = minutes * 60000;
  const spent = elapsedMs(session);
  const left = total - spent;
  const rang = useRef(left <= 0);

  useEffect(() => {
    if (!session.running) return;
    const id = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [session.running, session.started]);

  useEffect(() => {
    if (left > 0 || rang.current) return;
    rang.current = true;
    chime();
  }, [left <= 0]);

  // 집중하는 동안 화면이 꺼지지 않게 한다
  useEffect(() => {
    if (!session.running) return;
    const app = native();
    if (app) {
      app.awake(true);
      return () => app.awake(false);
    }
    let lock = null, over = false;
    const ask = () => {
      if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((l) => { if (over) l.release(); else lock = l; }).catch(() => {});
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => { over = true; document.removeEventListener('visibilitychange', ask); lock?.release().catch(() => {}); };
  }, [session.running]);

  useEffect(() => {
    native()?.dark(true);
    return () => native()?.dark(document.documentElement.dataset.studyTheme === 'dark');
  }, []);

  useEffect(() => {
    const before = document.activeElement, overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    box.current?.focus();
    const key = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key !== 'Tab') return;
      const all = [...box.current.querySelectorAll('button,a[href]')], first = all[0], last = all[all.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', key);
    return () => { document.body.style.overflow = overflow; window.removeEventListener('keydown', key); before?.focus?.(); };
  }, []);

  const R = 110, around = 2 * Math.PI * R, part = Math.min(1, spent / total);
  return <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label="집중 타이머" className="studio-focus-screen fixed inset-0 z-[60] flex flex-col overflow-y-auto bg-[#111827] p-5 text-white outline-none">
    <div className="flex justify-end"><button type="button" aria-label="작게 보기" onClick={onClose} className="grid h-12 w-12 place-items-center rounded-full hover:bg-white/10"><X className="h-6 w-6" aria-hidden="true" /></button></div>
    <div className="focus-console m-auto flex w-full max-w-sm flex-col items-center py-4 text-center"><p className="console-label">FOCUS DESK / SESSION 01</p>
      <p className="text-sm text-[#a5b4fc]">{course}</p>
      <h2 className="mt-1 text-xl font-semibold leading-snug">{title}</h2>
      <div className="relative my-8 w-64 max-w-full">
        <svg viewBox="0 0 250 250" className="w-full -rotate-90" aria-hidden="true"><DialMarks/>
          <circle cx="125" cy="125" r={R} fill="none" stroke="#29344b" strokeWidth="12" />
          <circle cx="125" cy="125" r={R} fill="none" stroke={left > 0 ? '#3b5bdb' : '#d8f566'} strokeWidth="12" strokeLinecap="round" strokeDasharray={around} strokeDashoffset={around * (1 - part)} />
        </svg>
        <div className="absolute inset-0 grid place-content-center">
          <span role="timer" className="text-5xl font-semibold tabular-nums">{left > 0 ? text(left) : `+${text(left)}`}</span>
          <span className="mt-2 text-sm text-[#a5b4fc]">{left <= 0 ? '예정한 시간을 채웠어요' : session.running ? `${minutes}분 중 남은 시간` : '잠시 멈춤'}</span>
        </div>
      </div>
      <div className="flex w-full gap-3">
        <button type="button" onClick={onToggle} className="flex min-h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-white/10 text-base font-medium hover:bg-white/15">
          {session.running ? <Pause className="h-5 w-5" aria-hidden="true" /> : <Play className="h-5 w-5" aria-hidden="true" />}{session.running ? '멈추기' : '이어서'}
        </button>
        <button type="button" onClick={onFinish} className="flex min-h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-white text-base font-semibold text-[#4338ca]">
          <Check className="h-5 w-5" aria-hidden="true" />마치고 기록
        </button>
      </div>
      {url && <a href={url} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex min-h-12 items-center text-sm text-[#a5b4fc] underline">학습 자료 다시 열기</a>}
      <button type="button" onClick={onStop} className="mt-2 min-h-12 px-4 text-sm text-[#a5b4fc]">기록하지 않고 타이머 끄기</button>
    </div>
  </div>;
}
