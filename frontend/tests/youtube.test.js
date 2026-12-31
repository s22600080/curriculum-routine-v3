import { describe, expect, it } from 'vitest';
import { chapters, fromChapters, hasLink, unitLines , planLines, planSummary } from '../src/youtube.js';

describe('youtube 강의를 단원으로', () => {
  it('챕터를 20분 이상으로 묶는다', () => {
    const list = chapters('0:00 소개\n10:00 변수\n25:00 함수\n55:00 마무리');
    expect(fromChapters(list, 3600)).toEqual(['소개 외 1개 25분', '함수 외 1개 35분']);
  });
  it('챕터가 없으면 영상 하나를 한 단원으로 둔다', () => {
    expect(unitLines({ kind: 'video', title: '강의', seconds: 7200, description: '' })).toEqual(['강의 120분']);
  });
  it('링크와 일반 단원을 구분한다', () => {
    expect(hasLink('https://youtu.be/abc')).toBe(true);
    expect(hasLink('1장 함수 90분')).toBe(false);
    expect(chapters('1장 함수 90분')).toEqual([]);
  });
});

it('turns an AI plan into dated units and warns when time is short',()=>{
  const plan={stages:[{goal:'구조를 설명한다',items:[{kind:'강의',title:'기초',minutes:40},{kind:'확인',title:'말로 설명',minutes:20}]}]};
  expect(planLines(plan)).toEqual(['1단계 강의 · 기초 40분','1단계 확인 · 말로 설명 20분']);
  expect(planSummary(plan,3,600)).toContain('하루 평균 20분');
  expect(planSummary(plan,3,30)).toContain('30분 많아요');
});
