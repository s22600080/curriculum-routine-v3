import type {
  ActivityRow,
  AppRole,
  CurriculumTemplateRow,
  MissionPriority,
  Semester,
  UserMissionRow,
} from '../types/database.types';

export interface CurriculumInput {
  role: AppRole;
  current_semester: Semester;
  completed_skill_tags: string[];
}

export interface GeneratedMission {
  template_id: string;
  assigned_semester: Semester;
  priority: MissionPriority;
  title: string;
  description: string;
  skill_tag: string;
  status: 'todo';
}

export interface ActivityMatchOptions {
  role: AppRole;
  current_semester: Semester;
}

const ACTIVE_MISSION_STATUSES = new Set<UserMissionRow['status']>([
  'todo',
  'in_progress',
]);

export function generateCurriculum(
  input: CurriculumInput,
  templates: CurriculumTemplateRow[],
): GeneratedMission[] {
  const completedSkillTags = new Set(input.completed_skill_tags);

  return templates
    .filter((template) => template.role === input.role)
    .filter((template) => !completedSkillTags.has(template.skill_tag))
    .flatMap((template): GeneratedMission[] => {
      const baseMission = {
        template_id: template.id,
        priority: template.priority,
        title: template.title,
        description: template.description,
        skill_tag: template.skill_tag,
        status: 'todo',
      } as const;

      const isPastTemplate =
        template.recommended_semester < input.current_semester;

      if (isPastTemplate) {
        if (template.priority !== 'MUST_HAVE') {
          return [];
        }

        return [
          {
            ...baseMission,
            assigned_semester: input.current_semester,
          },
        ];
      }

      return [
        {
          ...baseMission,
          assigned_semester: template.recommended_semester,
        },
      ];
    });
}

export function matchActivities(
  activities: ActivityRow[],
  activeMissions: UserMissionRow[],
  options: ActivityMatchOptions,
): ActivityRow[] {
  const activeSkillTags = new Set(
    activeMissions
      .filter(
        (mission) =>
          ACTIVE_MISSION_STATUSES.has(mission.status) &&
          mission.assigned_semester === options.current_semester,
      )
      .map((mission) => mission.skill_tag),
  );

  return activities.filter(
    (activity) =>
      activity.role_tags.includes(options.role) &&
      activity.mission_tags.some((tag) => activeSkillTags.has(tag)),
  );
}
