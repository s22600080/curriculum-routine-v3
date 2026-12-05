export type AppRole = 'PM' | 'MARKETING' | 'DEV' | 'FINANCE';
export type MissionPriority = 'MUST_HAVE' | 'OPTIONAL';
export type MissionStatus = 'todo' | 'in_progress' | 'done';
export type ActivityCategory = '공모전' | '대외활동' | '부트캠프' | '인턴';
export type Semester = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export type RecommendedSemester = Exclude<Semester, 9>;
export type ActiveMissionStatus = Exclude<MissionStatus, 'done'>;

export type UserRow = {
  id: string;
  email: string | null;
  nickname: string | null;
  target_role: string;
  current_semester: Semester;
  completed_skill_tags: string[];
  created_at: string;
}

export type CurriculumTemplateRow = {
  id: string;
  role: string;
  recommended_semester: RecommendedSemester;
  priority: MissionPriority;
  title: string;
  description: string;
  skill_tag: string;
  estimated_weeks: number | null;
}

export type UserMissionRow = {
  id: string;
  user_id: string;
  template_id: string | null;
  assigned_semester: Semester;
  priority: MissionPriority;
  title: string;
  description: string;
  skill_tag: string;
  status: MissionStatus;
  completed_at: string | null;
  created_at: string;
}

export type ActivityRow = {
  id: string;
  title: string;
  organizer: string;
  category: string;
  role_tags: string[];
  mission_tags: string[];
  deadline: string;
  apply_url: string;
  created_at: string;
}

export interface Database {
  public: {
    Tables: {
      users: {
        Row: UserRow;
        Insert: {
          id: string;
          email?: string | null;
          nickname?: string | null;
          target_role?: string;
          current_semester?: Semester;
          completed_skill_tags?: string[];
          created_at?: string;
        };
        Update: Partial<UserRow>;
        Relationships: [];
      };
      curriculum_templates: {
        Row: CurriculumTemplateRow;
        Insert: {
          id?: string;
          role: string;
          recommended_semester: RecommendedSemester;
          priority: MissionPriority;
          title: string;
          description: string;
          skill_tag: string;
          estimated_weeks?: number | null;
        };
        Update: Partial<CurriculumTemplateRow>;
        Relationships: [];
      };
      user_missions: {
        Row: UserMissionRow;
        Insert: {
          id?: string;
          user_id: string;
          template_id?: string | null;
          assigned_semester: Semester;
          priority: MissionPriority;
          title: string;
          description: string;
          skill_tag: string;
          status?: MissionStatus;
          completed_at?: string | null;
          created_at?: string;
        };
        Update: Partial<UserMissionRow>;
        Relationships: [
          {
            foreignKeyName: 'user_missions_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'user_missions_template_id_fkey';
            columns: ['template_id'];
            isOneToOne: false;
            referencedRelation: 'curriculum_templates';
            referencedColumns: ['id'];
          },
        ];
      };
      activities: {
        Row: ActivityRow;
        Insert: {
          id?: string;
          title: string;
          organizer: string;
          category: string;
          role_tags: string[];
          mission_tags: string[];
          deadline: string;
          apply_url: string;
          created_at?: string;
        };
        Update: Partial<ActivityRow>;
        Relationships: [];
      };
    };
    Views: {};
    Functions: {};
    Enums: {};
    CompositeTypes: {};
  };
}
