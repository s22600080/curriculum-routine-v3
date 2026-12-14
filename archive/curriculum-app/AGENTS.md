# Project Overview
You are an expert Senior React Native & Full-Stack Engineer building an MVP for a university student career roadmap & contest matching app ("취업 커리큘럼 및 공모전 매칭 앱").
Focus on writing clean, modular, type-safe, and production-ready code optimized for rapid iteration.

# Tech Stack
- **Framework:** React Native with Expo (SDK 52+), TypeScript (Strict mode)
- **Navigation:** Expo Router (File-based routing inside `app/` directory)
- **Styling:** NativeWind v4 (Tailwind CSS for React Native)
- **Backend & Auth:** Supabase (`@supabase/supabase-js` with `AsyncStorage` persistence)
- **State Management:** TanStack Query (`@tanstack/react-query`) for server state, Zustand for client-side onboarding state
- **Icons:** `lucide-react-native`

# Directory Structure
Maintain this strict folder architecture when creating or moving files:
- `app/`: Expo Router screens (`(tabs)/`, `(auth)/`, `onboarding.tsx`, `_layout.tsx`)
- `components/`: Reusable UI components (`ui/` for primitives, `roadmap/` for timeline cards, `activities/` for contest cards)
- `lib/`: Core configs (`supabase.ts`, `utils.ts`, `constants.ts`)
- `hooks/`: Custom React Query hooks (`useMissions.ts`, `useActivities.ts`, `useProfile.ts`)
- `types/`: TypeScript interfaces & Supabase database types (`database.types.ts`)
- `services/`: Pure business logic, specifically the backward curriculum generation engine (`curriculumEngine.ts`)

# Coding & Architecture Rules
1. **TypeScript Strictness:** Always define explicit interfaces/types for props and data models. Never use `any`.
2. **Exports:** Use named exports (`export function ComponentName() {}`) for all components and utilities. Use `export default` ONLY for route files inside `app/`.
3. **Styling (NativeWind):**
   - Use Tailwind utility classes via `className` exclusively. Avoid `StyleSheet.create` unless required for complex animations.
   - Design System (Clean Korean EdTech/Fintech style - Toss / Linkareer aesthetic):
     - Screen background: `bg-slate-50`
     - Cards: `bg-white rounded-2xl p-4 border border-slate-100 shadow-sm`
     - Primary accent: `blue-600` (`#2563EB`) | Text: `slate-900` (primary), `slate-500` (secondary)
   - Wrap screen root containers with `SafeAreaView` from `react-native-safe-area-context`.
4. **Data Layer Separation:**
   - Never import or call `supabase` directly inside `app/` or `components/`. Encapsulate all DB queries and mutations inside `hooks/` using `@tanstack/react-query`.
   - Implement optimistic updates when toggling mission status (`todo` -> `in_progress` -> `done`).
   - Always render clean loading skeletons and error fallback states.

# Core Business Logic (Domain Rules)
1. **Semester Encoding:** Represent academic semesters as integers `1` through `8` (`1` = 1-1, `2` = 1-2, ..., `8` = 4-2, `9` = 졸업유예/취준생).
2. **Backward Curriculum Algorithm (`services/curriculumEngine.ts`):**
   - Input: `role`, `current_semester`, `completed_skill_tags`.
   - Filter `curriculum_templates` matching the selected `role`, excluding items already covered by `completed_skill_tags`.
   - For past templates (`recommended_semester < current_semester`):
     - If `priority === 'MUST_HAVE'`, compress and reassign `assigned_semester = current_semester` so late starters catch up on essentials immediately.
     - If `priority === 'OPTIONAL'`, drop them to prevent overwhelming the user.
   - Keep future templates (`recommended_semester >= current_semester`) at their original `recommended_semester`.
3. **Activity Matching:** Filter `activities` (contests/extracurriculars) by matching `role_tags` and `mission_tags` against the user's active (`todo` or `in_progress`) missions in their `current_semester`.

# Localization & External Links
- All user-facing UI copy, alerts, placeholders, and mock data must be written in natural, polite Korean (해요체).
- Open external contest URLs using `expo-web-browser` (`WebBrowser.openBrowserAsync(url)`).

# Verification Workflow (OpenCode Agent Rules)
- Before finishing any multi-file implementation, run `npx tsc --noEmit` via bash tool to verify there are no TypeScript errors.
- Do not install unnecessary third-party UI libraries (like Paper or NativeBase); build lightweight components with NativeWind.
