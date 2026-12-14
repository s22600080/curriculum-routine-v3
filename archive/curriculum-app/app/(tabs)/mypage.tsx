import { useRouter } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useMissions } from '../../hooks/useMissions';
import { useProfile } from '../../hooks/useProfile';
import { getRoleLabel, useOnboardingStore } from '../../lib/onboardingStore';

export default function MyPageScreen() {
  const router = useRouter();
  const { data: profile } = useProfile();
  const { data: missions = [] } = useMissions(profile?.id);
  const resetOnboarding = useOnboardingStore((state) => state.reset);

  const doneMissions = missions.filter((mission) => mission.status === 'done');

  return (
    <SafeAreaView className="flex-1 bg-slate-50">
      <ScrollView className="flex-1 px-5 py-6">
        <Text className="text-2xl font-bold text-slate-900">마이페이지</Text>

        <View className="mt-4 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
          <Text className="text-sm text-slate-500">목표 직무</Text>
          <Text className="mt-1 text-lg font-bold text-slate-900">
            {getRoleLabel(profile?.target_role ?? 'PM')}
          </Text>
          <Text className="mt-3 text-sm text-slate-500">현재 학기</Text>
          <Text className="mt-1 font-semibold text-slate-900">
            {profile?.current_semester === 9
              ? '졸업유예/취준생'
              : `${profile?.current_semester ?? 1}학기`}
          </Text>
        </View>

        <Pressable
          className="mt-4 rounded-2xl border border-slate-200 bg-white px-4 py-3"
          onPress={() => {
            resetOnboarding();
            router.push('/onboarding');
          }}
        >
          <Text className="text-center font-semibold text-slate-800">
            목표 직무/학년 재설정
          </Text>
        </Pressable>

        <Text className="mb-3 mt-6 text-lg font-bold text-slate-900">
          완료한 미션 · 스펙 아카이빙
        </Text>

        <View className="gap-3">
          {doneMissions.length === 0 ? (
            <Text className="rounded-2xl border border-slate-100 bg-white p-4 text-center text-slate-500">
              아직 완료한 미션이 없어요.
            </Text>
          ) : (
            doneMissions.map((mission) => (
              <View
                key={mission.id}
                className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm"
              >
                <Text className="font-bold text-slate-900">
                  {mission.title}
                </Text>
                <Text className="mt-1 text-sm text-slate-500">
                  #{mission.skill_tag}
                </Text>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
