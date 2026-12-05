import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import { getActiveTimezone } from '@/lib/date';
import { supabase } from '@/lib/supabase';

export interface AuthActionResult {
  user: User | null;
  session: Session | null;
  needsEmailConfirmation: boolean;
}

export const authService = {
  async getSession(): Promise<Session | null> {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    if (!data.session) return null;

    // Allow cached session restoration when offline so the offline banner renders gracefully
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return data.session;
    }

    // Validate cached session against Supabase Auth so deleted/revoked accounts sign out cleanly
    const { data: userData, error: userErr } = await supabase.auth.getUser();
    if (userErr) {
      const status = (userErr as { status?: number }).status;
      const isAuthRejected =
        status === 401 ||
        status === 403 ||
        status === 404 ||
        /user from sub claim|invalid jwt|jwt expired|session not found/i.test(userErr.message);
      if (isAuthRejected) {
        await supabase.auth.signOut({ scope: 'local' });
        return null;
      }
      // Transient network error: preserve cached session and let offline indicator handle UX
      return data.session;
    }
    if (!userData.user) {
      await supabase.auth.signOut({ scope: 'local' });
      return null;
    }
    return data.session;
  },

  onAuthStateChange(
    callback: (event: AuthChangeEvent, session: Session | null) => void
  ) {
    const { data } = supabase.auth.onAuthStateChange(callback);
    return () => data.subscription.unsubscribe();
  },

  async signUpWithEmail(
    email: string,
    password: string,
    displayName: string
  ): Promise<AuthActionResult> {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          display_name: displayName.trim(),
          timezone: getActiveTimezone(),
        },
        emailRedirectTo: window.location.origin,
      },
    });
    if (error) throw error;
    return {
      user: data.user,
      session: data.session,
      needsEmailConfirmation: Boolean(data.user && !data.session),
    };
  },

  async signInWithEmail(email: string, password: string): Promise<Session> {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw error;
    if (!data.session) throw new Error('Unable to establish authenticated session.');
    return data.session;
  },

  async requestPasswordReset(email: string): Promise<void> {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/?reset=1`,
    });
    if (error) throw error;
  },

  async updatePassword(newPassword: string): Promise<void> {
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (error) throw error;
  },

  async signOut(): Promise<void> {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  },
};
