import type { User } from '@supabase/supabase-js';

import { supabase } from './supabase';

let pendingUser: Promise<User> | null = null;

async function getOrCreateUser(): Promise<User> {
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

export function ensureAuthenticatedUser(): Promise<User> {
  if (!pendingUser) {
    pendingUser = getOrCreateUser().finally(() => {
      pendingUser = null;
    });
  }

  return pendingUser;
}
