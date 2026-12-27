import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TodayView } from '../src/today.jsx';

const study = { id: 's1', task: 't1', kind: 'study', status: 'PLANNED', start: 540, dur: 30 };
const review = { id: 's2', task: 't2', kind: 'review', status: 'DONE', start: 600, dur: 15 };
function setup(over = {}) {
  const props = {
    slots: [study, review], now: 500, taskOf: s => ({ title: s.task === 't1' ? '다항식의 연산' : '함수 복습' }),
    courseOf: () => ({ name: '수학 중간고사', color: '#4f46e5' }), statusText: { PLANNED: '예정', DONE: '완료' },
    streak: 3, focus: 25, percent: 50, overdue: 0, fresh: false,
    onOpen: vi.fn(), onStart: vi.fn(), onFocus: vi.fn(), onAdd: vi.fn(), onTidy: vi.fn(), ...over,
  };
  render(<TodayView {...props} />);
  return props;
}
afterEach(cleanup);

describe('오늘 학습 스튜디오', () => {
  it('Android E2E가 읽는 숫자와 단위를 하나의 인라인 기록으로 유지한다', () => {
    setup({ streak: 1, focus: 31 });
    const summary = screen.getByRole('region', { name: '오늘 요약' });
    const values = [...summary.querySelectorAll('.metric-value strong')];
    expect(values.map(el => el.textContent)).toEqual(['1일', '31분', '50%']);
    expect(values.every(el => el.querySelector('.metric-unit')?.tagName === 'SPAN')).toBe(true);
  });
  it('집중할 학습과 시간, 실제 완료 비율을 제공한다', () => {
    setup();
    expect(screen.getByRole('heading', { name: '다항식의 연산' })).toBeTruthy();
    expect(screen.getByText('09:00 – 09:30')).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: '오늘 학습 완료율' }).getAttribute('aria-valuenow')).toBe('50');
    expect(screen.getByText('복습 · 함수 복습')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '복습 · 함수 복습 집중 시작' })).toBeNull();
  });
  it('집중 시작과 결과 기록은 원래 일정 객체로 호출한다', async () => {
    const user = userEvent.setup(), props = setup();
    await user.click(screen.getByRole('button', { name: '집중 시작', exact: true }));
    expect(props.onStart).toHaveBeenCalledWith(study);
    await user.click(screen.getByRole('button', { name: '바로 기록' }));
    expect(props.onOpen).toHaveBeenCalledWith(study);
    await user.click(screen.getByRole('button', { name: '다항식의 연산 집중 시작' }));
    expect(props.onStart).toHaveBeenCalledTimes(2);
  });
  it('진행 중인 세션은 새로 만들지 않고 집중 화면을 연다', async () => {
    const user = userEvent.setup(), props = setup({ activeId: study.id });
    await user.click(screen.getByRole('button', { name: '집중 화면 보기' }));
    expect(props.onFocus).toHaveBeenCalledOnce();
    expect(props.onStart).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: '다항식의 연산 집중 시작' })).toBeNull();
  });
  it('활성 세션을 다음 예정 학습보다 우선 표시한다', () => {
    setup({ slots: [{ ...study, id: 'earlier', start: 450 }, study], now: 460, activeId: study.id });
    expect(screen.getByText('09:00 – 09:30')).toBeTruthy();
    expect(screen.getByText('집중하는 중')).toBeTruthy();
  });
  it('학습 없는 날에도 추가·다음 일정·마감 동작을 유지한다', async () => {
    const user = userEvent.setup(), props = setup({ slots: [], next: '12월 28일' });
    expect(screen.getByText('다음 학습은 12월 28일 이에요.')).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0');
    await user.click(screen.getByRole('button', { name: '학습 추가' }));
    expect(props.onAdd).toHaveBeenCalledOnce();
    await user.click(screen.getByRole('button', { name: '하루 정리하기' }));
    expect(props.onTidy).toHaveBeenCalledOnce();
  });
  it('모두 완료하면 집중 시작 대신 하루 정리를 제공한다', () => {
    setup({ slots: [{ ...study, status: 'DONE' }] });
    expect(screen.getByRole('heading', { name: '오늘의 계획을 돌아볼까요?' })).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');
    expect(screen.queryByRole('button', { name: '집중 시작' })).toBeNull();
  });
  it('지난 학습 정리와 분할 학습의 접근 가능한 이름을 유지한다', async () => {
    const user = userEvent.setup(), props = setup({ overdue: 2, partOf: () => '1/3', fresh: true });
    await user.click(screen.getByRole('button', { name: /기록하지 않은 지난 학습이 2개/ }));
    expect(props.onTidy).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: '다항식의 연산 (1/3) 집중 시작' })).toBeTruthy();
    expect(screen.getByText('첫 집중, 가볍게 시작해요')).toBeTruthy();
  });
});
