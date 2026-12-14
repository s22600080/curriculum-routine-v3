import { useQuery } from '@tanstack/react-query';

import { matchActivities } from '../services/curriculumEngine';
import { supabase } from '../lib/supabase';
import type {
  ActivityRow,
  AppRole,
  Semester,
  UserMissionRow,
} from '../types/database.types';

export interface UseActivitiesOptions {
  userId: string | undefined;
  role: AppRole;
  current_semester: Semester;
}

export function useActivities(options: UseActivitiesOptions) {
  const { userId, role, current_semester } = options;

  return useQuery({
    queryKey: ['activities', userId, role, current_semester],
    enabled: Boolean(userId),
    queryFn: async (): Promise<{
      all: ActivityRow[];
      recommended: ActivityRow[];
    }> => {
      const { data: activities, error: activitiesError } = await supabase
        .from('activities')
        .select('*')
        .order('deadline', { ascending: true });

      if (activitiesError) throw activitiesError;

      const all = activities ?? [];

      if (!userId) {
        return { all, recommended: [] };
      }

      const { data: missions, error: missionsError } = await supabase
        .from('user_missions')
        .select('*')
        .eq('user_id', userId);

      if (missionsError) throw missionsError;

      const recommended = matchActivities(
        all,
        (missions ?? []) as UserMissionRow[],
        { role, current_semester },
      );

      return { all, recommended };
    },
  });
}
