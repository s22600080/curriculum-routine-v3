import { create } from 'zustand';

import type { AppRole, Semester } from '../types/database.types';

export const ONBOARDING_ROLES: { value: AppRole; label: string }[] = [
  { value: 'PM', label: '서비스 기획' },
  { value: 'MARKETING', label: '마케팅' },
  { value: 'DEV', label: '개발' },
  { value: 'FINANCE', label: '경영·재무' },
];

export const SEMESTERS: { value: Semester; label: string }[] = [
  { value: 1, label: '1학년 1학기' },
  { value: 2, label: '1학년 2학기' },
  { value: 3, label: '2학년 1학기' },
  { value: 4, label: '2학년 2학기' },
  { value: 5, label: '3학년 1학기' },
  { value: 6, label: '3학년 2학기' },
  { value: 7, label: '4학년 1학기' },
  { value: 8, label: '4학년 2학기' },
  { value: 9, label: '졸업유예/취준생' },
];

export function isAppRole(value: string): value is AppRole {
  return ONBOARDING_ROLES.some((item) => item.value === value);
}

export function getRoleLabel(value: string): string {
  return ONBOARDING_ROLES.find((item) => item.value === value)?.label ?? value;
}

export const SKILL_TAG_OPTIONS: { value: string; label: string }[] = [
  { value: 'IT_TREND', label: 'IT 트렌드 정리' },
  { value: 'FIGMA_BASIC', label: 'Figma 기초' },
  { value: 'SIDE_PROJECT', label: '사이드 프로젝트' },
  { value: 'SERVICE_CONTEST', label: '공모전 출전' },
  { value: 'DATA_SQL', label: 'SQL/데이터 분석' },
  { value: 'CORP_PROJECT', label: '기업 연계 프로젝트' },
  { value: 'INTERNSHIP', label: '인턴십' },
];

interface OnboardingState {
  step: 1 | 2 | 3;
  role: AppRole;
  current_semester: Semester;
  completed_skill_tags: string[];
  setRole: (role: AppRole) => void;
  setSemester: (semester: Semester) => void;
  toggleTag: (tag: string) => void;
  nextStep: () => void;
  prevStep: () => void;
  reset: () => void;
}

export const useOnboardingStore = create<OnboardingState>((set) => ({
  step: 1,
  role: 'PM',
  current_semester: 1,
  completed_skill_tags: [],
  setRole: (role) => set({ role }),
  setSemester: (current_semester) => set({ current_semester }),
  toggleTag: (tag) =>
    set((state) => ({
      completed_skill_tags: state.completed_skill_tags.includes(tag)
        ? state.completed_skill_tags.filter((item) => item !== tag)
        : [...state.completed_skill_tags, tag],
    })),
  nextStep: () =>
    set((state) => ({ step: state.step === 3 ? 3 : ((state.step + 1) as 2 | 3) })),
  prevStep: () =>
    set((state) => ({ step: state.step === 1 ? 1 : ((state.step - 1) as 1 | 2) })),
  reset: () =>
    set({ step: 1, role: 'PM', current_semester: 1, completed_skill_tags: [] }),
}));
