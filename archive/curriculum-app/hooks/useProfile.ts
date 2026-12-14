import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ensureAuthenticatedUser } from '../lib/auth';
import { supabase } from '../lib/supabase';
import type {
  AppRole,
  CurriculumTemplateRow,
  Semester,
  UserRow,
} from '../types/database.types';
import { generateCurriculum } from '../services/curriculumEngine';

export const PROFILE_QUERY_KEY = ['profile'] as const;

export interface CompleteOnboardingInput {
  target_role: AppRole;
  current_semester: Semester;
  completed_skill_tags: string[];
}

export function useProfile() {
  return useQuery({
    queryKey: PROFILE_QUERY_KEY,
    queryFn: async (): Promise<UserRow | null> => {
      const user = await ensureAuthenticatedUser();

      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();

      if (error) {
        throw error;
      }

      return data;
    },
  });
}

export function useCompleteOnboarding() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CompleteOnboardingInput): Promise<void> => {
      const user = await ensureAuthenticatedUser();

      const { error: profileError } = await supabase.from('users').upsert({
        id: user.id,
        email: user.email ?? null,
        target_role: input.target_role,
        current_semester: input.current_semester,
        completed_skill_tags: input.completed_skill_tags,
      });

      if (profileError) {
        throw profileError;
      }

      const { data: templates, error: templatesError } = await supabase
        .from('curriculum_templates')
        .select('*')
        .eq('role', input.target_role);

      if (templatesError) {
        throw templatesError;
      }

      const missions = generateCurriculum(
        {
          role: input.target_role,
          current_semester: input.current_semester,
          completed_skill_tags: input.completed_skill_tags,
        },
        (templates ?? []) as CurriculumTemplateRow[],
      );

      const { error: deleteError } = await supabase
        .from('user_missions')
        .delete()
        .eq('user_id', user.id);

      if (deleteError) {
        throw deleteError;
      }

      if (missions.length > 0) {
        const { error: missionsError } = await supabase
          .from('user_missions')
          .insert(
            missions.map((mission) => ({
              user_id: user.id,
              template_id: mission.template_id,
              assigned_semester: mission.assigned_semester,
              priority: mission.priority,
              title: mission.title,
              description: mission.description,
              skill_tag: mission.skill_tag,
              status: mission.status,
            })),
          );

        if (missionsError) {
          throw missionsError;
        }
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: PROFILE_QUERY_KEY });
      await queryClient.invalidateQueries({ queryKey: ['missions'] });
    },
  });
}
