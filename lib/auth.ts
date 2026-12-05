import type { User } from '@supabase/supabase-js';

import { supabase } from './supabase';

export async function ensureAuthenticatedUser(): Promise<User> {
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError) {
    throw sessionError;
  }

  if (session?.user) {
    return session.user;
  }

  const { data, error } = await supabase.auth.signInAnonymously();

  if (error) {
    throw error;
  }

  if (!data.user) {
    throw new Error('인증 사용자를 만들지 못했어요.');
  }

  return data.user;
}
