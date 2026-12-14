import { useRouter } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  ONBOARDING_ROLES,
  SEMESTERS,
  SKILL_TAG_OPTIONS,
  useOnboardingStore,
} from '../lib/onboardingStore';
import { useCompleteOnboarding } from '../hooks/useProfile';
import type { AppRole, Semester } from '../types/database.types';

export default function OnboardingScreen() {
  const router = useRouter();
  const step = useOnboardingStore((state) => state.step);
  const role = useOnboardingStore((state) => state.role);
  const currentSemester = useOnboardingStore((state) => state.current_semester);
  const completedSkillTags = useOnboardingStore(
    (state) => state.completed_skill_tags,
  );
  const setRole = useOnboardingStore((state) => state.setRole);
  const setSemester = useOnboardingStore((state) => state.setSemester);
  const toggleTag = useOnboardingStore((state) => state.toggleTag);
  const nextStep = useOnboardingStore((state) => state.nextStep);
  const prevStep = useOnboardingStore((state) => state.prevStep);
  const reset = useOnboardingStore((state) => state.reset);

  const completeOnboarding = useCompleteOnboarding();

  const title =
    step === 1
      ? '희망 직무를 선택해 주세요.'
      : step === 2
        ? '현재 학년·학기를 선택해 주세요.'
        : '이미 보유한 스펙을 선택해 주세요.';

  const onComplete = (): void => {
    completeOnboarding.mutate(
      {
        target_role: role,
        current_semester: currentSemester,
        completed_skill_tags: completedSkillTags,
      },
      {
        onSuccess: () => {
          reset();
          router.replace('/(tabs)');
        },
      },
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-slate-50">
      <ScrollView className="flex-1 px-5 py-6">
        <Text className="mb-2 text-sm font-semibold text-blue-600">
          {step} / 3
        </Text>
        <Text className="mb-6 text-2xl font-bold text-slate-900">{title}</Text>

        {step === 1 ? (
          <View className="gap-3">
            {ONBOARDING_ROLES.map((item) => (
              <SelectableCard
                key={item.value}
                label={item.label}
                selected={role === item.value}
                onPress={() => setRole(item.value as AppRole)}
              />
            ))}
          </View>
        ) : null}

        {step === 2 ? (
          <View className="gap-3">
            {SEMESTERS.map((item) => (
              <SelectableCard
                key={item.value}
                label={item.label}
                selected={currentSemester === item.value}
                onPress={() => setSemester(item.value as Semester)}
              />
            ))}
          </View>
        ) : null}

        {step === 3 ? (
          <View className="gap-3">
            {SKILL_TAG_OPTIONS.map((item) => (
              <SelectableCard
                key={item.value}
                label={item.label}
                selected={completedSkillTags.includes(item.value)}
                onPress={() => toggleTag(item.value)}
              />
            ))}
          </View>
        ) : null}
      </ScrollView>

      <View className="flex-row gap-3 border-t border-slate-100 bg-white px-5 py-4">
        <Pressable
          className="flex-1 rounded-2xl border border-slate-200 bg-white px-4 py-3"
          onPress={prevStep}
          disabled={step === 1 || completeOnboarding.isPending}
        >
          <Text className="text-center font-semibold text-slate-700">
            이전
          </Text>
        </Pressable>

        {step < 3 ? (
          <Pressable
            className="flex-1 rounded-2xl bg-blue-600 px-4 py-3"
            onPress={nextStep}
          >
            <Text className="text-center font-semibold text-white">다음</Text>
          </Pressable>
        ) : (
          <Pressable
            className="flex-1 rounded-2xl bg-blue-600 px-4 py-3"
            onPress={onComplete}
            disabled={completeOnboarding.isPending}
          >
            <Text className="text-center font-semibold text-white">
              {completeOnboarding.isPending
                ? '로드맵을 만들고 있어요...'
                : '로드맵 만들기'}
            </Text>
          </Pressable>
        )}
      </View>

      {completeOnboarding.isError ? (
        <Text className="px-5 pb-4 text-center text-sm text-red-600">
          로드맵을 만들지 못했어요. Supabase 설정을 확인해 주세요.
        </Text>
      ) : null}
    </SafeAreaView>
  );
}

interface SelectableCardProps {
  label: string;
  selected: boolean;
  onPress: () => void;
}

function SelectableCard({ label, selected, onPress }: SelectableCardProps) {
  return (
    <Pressable
      className={`rounded-2xl border p-4 ${
        selected ? 'border-blue-600 bg-blue-50' : 'border-slate-100 bg-white'
      }`}
      onPress={onPress}
    >
      <Text className="font-semibold text-slate-900">{label}</Text>
    </Pressable>
  );
}
