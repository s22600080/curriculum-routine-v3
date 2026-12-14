import { Pressable, Text, View } from 'react-native';

import type { MissionPriority, MissionStatus, UserMissionRow } from '../../types/database.types';

interface MissionCardProps {
  mission: UserMissionRow;
  onToggleStatus: (mission: UserMissionRow) => void;
}

const STATUS_LABEL: Record<MissionStatus, string> = {
  todo: '시작 전',
  in_progress: '진행 중',
  done: '완료',
};

const PRIORITY_LABEL: Record<MissionPriority, string> = {
  MUST_HAVE: '필수',
  OPTIONAL: '선택',
};

export function MissionCard({ mission, onToggleStatus }: MissionCardProps) {
  return (
    <View className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
      <View className="mb-2 flex-row items-center justify-between">
        <Text className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600">
          {mission.assigned_semester === 9
            ? '취준생'
            : `${Math.ceil(mission.assigned_semester / 2)}학년 ${mission.assigned_semester % 2 === 1 ? '1학기' : '2학기'}`}
        </Text>
        <Text className="rounded-full bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-600">
          {PRIORITY_LABEL[mission.priority]}
        </Text>
      </View>

      <Text className="text-base font-bold text-slate-900">{mission.title}</Text>
      <Text className="mt-2 text-sm leading-5 text-slate-500">
        {mission.description}
      </Text>

      <View className="mt-3 flex-row items-center justify-between">
        <Text className="text-xs font-medium text-slate-400">
          #{mission.skill_tag}
        </Text>
        <Pressable
          className="rounded-xl bg-blue-600 px-3 py-2"
          onPress={() => onToggleStatus(mission)}
        >
          <Text className="text-xs font-semibold text-white">
            {STATUS_LABEL[mission.status]}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
