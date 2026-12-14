import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MissionCard } from '../../components/roadmap/MissionCard';
import { useMissions } from '../../hooks/useMissions';
import { useProfile } from '../../hooks/useProfile';
import { getRoleLabel, isAppRole } from '../../lib/onboardingStore';
import type { AppRole } from '../../types/database.types';

export default function RoadmapScreen() {
  const { data: profile, isLoading: isProfileLoading } = useProfile();
  const userId = profile?.id;
  const {
    data: missions = [],
    isLoading: isMissionsLoading,
    cycleMissionStatus,
  } = useMissions(userId);

  const currentSemester = profile?.current_semester ?? 1;
  const role: AppRole =
    profile && isAppRole(profile.target_role) ? profile.target_role : 'PM';
  const totalCount = missions.length;
  const doneCount = missions.filter((mission) => mission.status === 'done').length;
  const progress = totalCount === 0 ? 0 : Math.round((doneCount / totalCount) * 100);

  const orderedMissions = [...missions].sort((a, b) => {
    if (a.assigned_semester === currentSemester && b.assigned_semester !== currentSemester) return -1;
    if (a.assigned_semester !== currentSemester && b.assigned_semester === currentSemester) return 1;
    return a.assigned_semester - b.assigned_semester;
  });

  if (isProfileLoading || isMissionsLoading) {
    return (
      <SafeAreaView className="flex-1 bg-slate-50">
        <View className="flex-1 items-center justify-center">
          <Text className="text-slate-500">로드맵을 불러오고 있어요...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-slate-50">
      <ScrollView className="flex-1 px-5 py-6">
        <Text className="text-2xl font-bold text-slate-900">나의 로드맵</Text>
        <Text className="mt-1 text-sm text-slate-500">
          {getRoleLabel(role)} · {currentSemester === 9 ? '취준생' : `${currentSemester}학기`}
        </Text>

        <View className="mt-4 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
          <View className="mb-2 flex-row items-center justify-between">
            <Text className="font-semibold text-slate-900">전체 달성률</Text>
            <Text className="font-bold text-blue-600">{progress}%</Text>
          </View>
          <View className="h-2 overflow-hidden rounded-full bg-slate-100">
            <View
              className="h-2 rounded-full bg-blue-600"
              style={{ width: `${progress}%` }}
            />
          </View>
          <Text className="mt-2 text-xs text-slate-500">
            {doneCount}/{totalCount}개 미션 완료
          </Text>
        </View>

        <View className="mt-5 gap-3">
          {orderedMissions.length === 0 ? (
            <Text className="rounded-2xl border border-slate-100 bg-white p-4 text-center text-slate-500">
              아직 생성된 미션이 없어요.
            </Text>
          ) : (
            orderedMissions.map((mission) => (
              <MissionCard
                key={mission.id}
                mission={mission}
                onToggleStatus={cycleMissionStatus}
              />
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
