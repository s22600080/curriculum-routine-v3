import { Pressable, Text, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

import type { ActivityRow } from '../../types/database.types';

interface ActivityCardProps {
  activity: ActivityRow;
}

function getDaysLeft(deadline: string): number {
  const deadlineDate = new Date(`${deadline}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil(
    (deadlineDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
  );
}

function getDdayLabel(deadline: string): string {
  const daysLeft = getDaysLeft(deadline);
  if (daysLeft === 0) return 'D-Day';
  if (daysLeft < 0) return '마감';
  return `D-${daysLeft}`;
}

export function ActivityCard({ activity }: ActivityCardProps) {
  return (
    <Pressable
      className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm"
      onPress={() => {
        void WebBrowser.openBrowserAsync(activity.apply_url);
      }}
    >
      <View className="mb-2 flex-row items-center justify-between">
        <Text className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600">
          {activity.category}
        </Text>
        <Text className="rounded-full bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-600">
          {getDdayLabel(activity.deadline)}
        </Text>
      </View>

      <Text className="text-base font-bold text-slate-900">
        {activity.title}
      </Text>
      <Text className="mt-1 text-sm text-slate-500">{activity.organizer}</Text>

      <View className="mt-3 flex-row flex-wrap gap-2">
        {activity.mission_tags.map((tag) => (
          <Text
            key={tag}
            className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-600"
          >
            #{tag}
          </Text>
        ))}
      </View>
    </Pressable>
  );
}
