import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { supabase } from '../lib/supabase';
import type { MissionStatus, UserMissionRow } from '../types/database.types';

export const missionsQueryKey = (userId: string | undefined) =>
  ['missions', userId] as const;

export function nextMissionStatus(status: MissionStatus): MissionStatus {
  if (status === 'todo') return 'in_progress';
  if (status === 'in_progress') return 'done';
  return 'todo';
}

export function useMissions(userId: string | undefined) {
  const queryClient = useQueryClient();
  const queryKey = missionsQueryKey(userId);

  const query = useQuery({
    queryKey,
    enabled: Boolean(userId),
    queryFn: async (): Promise<UserMissionRow[]> => {
      if (!userId) return [];

      const { data, error } = await supabase
        .from('user_missions')
        .select('*')
        .eq('user_id', userId)
        .order('assigned_semester', { ascending: true })
        .order('priority', { ascending: true });

      if (error) throw error;
      return data ?? [];
    },
  });

  const updateMissionStatus = useMutation({
    mutationFn: async (variables: {
      id: string;
      status: MissionStatus;
    }): Promise<void> => {
      const { error } = await supabase
        .from('user_missions')
        .update({
          status: variables.status,
          completed_at:
            variables.status === 'done' ? new Date().toISOString() : null,
        })
        .eq('id', variables.id);

      if (error) throw error;
    },
    onMutate: async (variables) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<UserMissionRow[]>(queryKey);

      queryClient.setQueryData<UserMissionRow[]>(queryKey, (old = []) =>
        old.map((mission) =>
          mission.id === variables.id
            ? {
                ...mission,
                status: variables.status,
                completed_at:
                  variables.status === 'done'
                    ? new Date().toISOString()
                    : null,
              }
            : mission,
        ),
      );

      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKey, context.previous);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ['activities'] });
    },
  });

  const cycleMissionStatus = (mission: UserMissionRow): void => {
    updateMissionStatus.mutate({
      id: mission.id,
      status: nextMissionStatus(mission.status),
    });
  };

  return {
    ...query,
    updateMissionStatus,
    cycleMissionStatus,
  };
}
