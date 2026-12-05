import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActivityCard } from '../../components/activities/ActivityCard';
import { useActivities } from '../../hooks/useActivities';
import { useProfile } from '../../hooks/useProfile';
import { isAppRole } from '../../lib/onboardingStore';
import type { AppRole } from '../../types/database.types';

export default function ActivitiesScreen() {
  const [showAll, setShowAll] = useState(false);
  const { data: profile } = useProfile();
  const role: AppRole =
    profile && isAppRole(profile.target_role) ? profile.target_role : 'PM';

  const { data, isLoading } = useActivities({
    userId: profile?.id,
    role,
    current_semester: profile?.current_semester ?? 1,
  });

  const recommended = data?.recommended ?? [];
  const all = data?.all ?? [];
  const list = showAll ? all : recommended;

  return (
    <SafeAreaView className="flex-1 bg-slate-50">
      <ScrollView className="flex-1 px-5 py-6">
        <Text className="text-2xl font-bold text-slate-900">공모전·대외활동</Text>
        <Text className="mt-1 text-sm text-slate-500">
          내 로드맵 미션과 매칭되는 활동을 추천해 드려요.
        </Text>

        <View className="mt-4 flex-row gap-2 rounded-2xl bg-slate-100 p-1">
          <Pressable
            className={`flex-1 rounded-xl px-3 py-2 ${!showAll ? 'bg-white' : ''}`}
            onPress={() => setShowAll(false)}
          >
            <Text className="text-center text-sm font-semibold text-slate-800">
              맞춤 추천
            </Text>
          </Pressable>
          <Pressable
            className={`flex-1 rounded-xl px-3 py-2 ${showAll ? 'bg-white' : ''}`}
            onPress={() => setShowAll(true)}
          >
            <Text className="text-center text-sm font-semibold text-slate-800">
              전체 공고
            </Text>
          </Pressable>
        </View>

        <View className="mt-5 gap-3">
          {isLoading ? (
            <Text className="rounded-2xl border border-slate-100 bg-white p-4 text-center text-slate-500">
              활동을 불러오고 있어요...
            </Text>
          ) : list.length === 0 ? (
            <Text className="rounded-2xl border border-slate-100 bg-white p-4 text-center text-slate-500">
              표시할 활동이 없어요.
            </Text>
          ) : (
            list.map((activity) => (
              <ActivityCard key={activity.id} activity={activity} />
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
