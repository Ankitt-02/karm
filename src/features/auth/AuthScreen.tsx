import { useId, useState, type FormEvent } from 'react';
import { ArrowRight, CheckCircle2, KeyRound, Lock, Mail, User } from 'lucide-react';
import { Wordmark } from '@/components/Wordmark';
import { isSupabaseConfigured } from '@/lib/supabase';
import { authService } from '@/services/auth.service';

interface AuthScreenProps {
  modeOverride?: 'recovery';
  onRecoveryComplete?: () => void;
}

export function AuthScreen({ modeOverride, onRecoveryComplete }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>(
    modeOverride === 'recovery' ? 'login' : 'login'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const emailId = useId();
  const passId = useId();
  const nameId = useId();
  const newPassId = useId();

  const isRecovery = modeOverride === 'recovery';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setSubmitting(true);

    try {
      if (isRecovery) {
        if (newPassword.length < 6) {
          throw new Error('Password must be at least 6 characters.');
        }
        await authService.updatePassword(newPassword);
        setInfoMessage('Password updated successfully.');
        onRecoveryComplete?.();
        return;
      }

      if (mode === 'login') {
        await authService.signInWithEmail(email, password);
      } else if (mode === 'signup') {
        if (password.length < 6) {
          throw new Error('Password must be at least 6 characters.');
        }
        const res = await authService.signUpWithEmail(email, password, displayName);
        if (res.needsEmailConfirmation) {
          setInfoMessage(
            'Account created. Please check your inbox and click the confirmation link before signing in.'
          );
        }
      } else {
        await authService.requestPasswordReset(email);
        setInfoMessage(
          'If an account exists for this email, a password reset link has been sent.'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col justify-between bg-[#0B0D14] px-5 py-8 text-[#F5F1E8]">
      <header className="mx-auto flex w-full max-w-[1520px] items-center justify-between border-b border-[#354256]/70 pb-4">
        <Wordmark />
        <span className="rounded border border-[#354256] bg-[#171E2B] px-2.5 py-1 font-numeric text-[11px] text-[#B3BDCC]">
          Personal Life OS
        </span>
      </header>

      <main className="mx-auto my-auto w-full max-w-md py-10">
        <div className="rounded-xl border border-[#354256] bg-[#171E2B] p-7 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#B9E982]">
            {isRecovery
              ? 'Account Recovery'
              : mode === 'login'
                ? 'Welcome Back'
                : mode === 'signup'
                  ? 'Begin Your Ledger'
                  : 'Password Reset'}
          </p>
          <h1 className="font-editorial mt-2 text-3xl font-normal text-[#F5F2EA]">
            {isRecovery
              ? 'Set a new password'
              : mode === 'login'
                ? 'Sign in to KARM'
                : mode === 'signup'
                  ? 'Create your account'
                  : 'Reset your password'}
          </h1>
          <p className="mt-1.5 text-sm text-[#C1CAD5]">
            {isRecovery
              ? 'Choose a new password for your KARM workspace.'
              : mode === 'login'
                ? 'Your missions, XP ledger, streaks, and earned rewards are synced securely.'
                : mode === 'signup'
                  ? 'Isolated personal progression, server-verified XP, and consistency tracking.'
                  : 'Enter your email address to receive a password reset link.'}
          </p>

          {!isSupabaseConfigured && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-[#E79582]/50 bg-[#28161C] px-4 py-3 text-xs text-[#E79582]"
            >
              Supabase environment variables are missing. Set <code>VITE_SUPABASE_URL</code> and{' '}
              <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> in <code>.env.local</code>.
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-[#E79582]/50 bg-[#28161C] px-4 py-3 text-xs text-[#E79582]"
            >
              {error}
            </div>
          )}

          {infoMessage && (
            <div
              role="status"
              className="mt-4 flex items-start gap-2 rounded-lg border border-[#B9E982]/45 bg-[#192D2A] px-4 py-3 text-xs text-[#B9E982]"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{infoMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {isRecovery ? (
              <div>
                <label
                  htmlFor={newPassId}
                  className="block text-xs font-medium uppercase tracking-wider text-[#C1CAD5]"
                >
                  New password
                </label>
                <div className="relative mt-1.5">
                  <KeyRound className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#93A0B0]" />
                  <input
                    id={newPassId}
                    type="password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full rounded-md border border-[#40516A] bg-[#101827] py-2.5 pl-10 pr-3.5 text-sm text-[#F5F2EA] placeholder:text-[#93A0B0] focus:border-[#B9E982]"
                  />
                </div>
              </div>
            ) : (
              <>
                {mode === 'signup' && (
                  <div>
                    <label
                      htmlFor={nameId}
                      className="block text-xs font-medium uppercase tracking-wider text-[#C1CAD5]"
                    >
                      Display name
                    </label>
                    <div className="relative mt-1.5">
                      <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#93A0B0]" />
                      <input
                        id={nameId}
                        type="text"
                        autoComplete="name"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="How should KARM greet you?"
                        className="w-full rounded-md border border-[#40516A] bg-[#101827] py-2.5 pl-10 pr-3.5 text-sm text-[#F5F2EA] placeholder:text-[#93A0B0] focus:border-[#B9E982]"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor={emailId}
                    className="block text-xs font-medium uppercase tracking-wider text-[#C1CAD5]"
                  >
                    Email address
                  </label>
                  <div className="relative mt-1.5">
                    <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#93A0B0]" />
                    <input
                      id={emailId}
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@domain.com"
                      className="w-full rounded-md border border-[#40516A] bg-[#101827] py-2.5 pl-10 pr-3.5 text-sm text-[#F5F2EA] placeholder:text-[#93A0B0] focus:border-[#B9E982]"
                    />
                  </div>
                </div>

                {mode !== 'reset' && (
                  <div>
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor={passId}
                        className="block text-xs font-medium uppercase tracking-wider text-[#C1CAD5]"
                      >
                        Password
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => {
                            setMode('reset');
                            setError(null);
                            setInfoMessage(null);
                          }}
                          className="text-xs text-[#EBC47F] hover:underline"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative mt-1.5">
                      <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#93A0B0]" />
                      <input
                        id={passId}
                        type="password"
                        required
                        minLength={6}
                        autoComplete={
                          mode === 'signup' ? 'new-password' : 'current-password'
                        }
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full rounded-md border border-[#40516A] bg-[#101827] py-2.5 pl-10 pr-3.5 text-sm text-[#F5F2EA] placeholder:text-[#93A0B0] focus:border-[#B9E982]"
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            <button
              type="submit"
              disabled={submitting || !isSupabaseConfigured}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-md bg-[#B9E982] px-4 py-2.5 text-sm font-semibold text-[#0B1220] transition-colors hover:bg-[#C9F09C] disabled:opacity-50"
            >
              <span>
                {submitting
                  ? 'Please wait...'
                  : isRecovery
                    ? 'Update Password'
                    : mode === 'login'
                      ? 'Sign In'
                      : mode === 'signup'
                        ? 'Create Account'
                        : 'Send Reset Link'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {!isRecovery && (
            <div className="mt-6 border-t border-[#40516A] pt-4 text-center text-xs text-[#C1CAD5]">
              {mode === 'login' ? (
                <>
                  New to KARM?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      setError(null);
                      setInfoMessage(null);
                    }}
                    className="font-semibold text-[#B9E982] hover:underline"
                  >
                    Create an account
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError(null);
                      setInfoMessage(null);
                    }}
                    className="font-semibold text-[#B9E982] hover:underline"
                  >
                    Sign in
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </main>

      <footer className="mx-auto w-full max-w-[1380px] text-center text-xs text-[#93A0B0]">
        Every action recorded. Every milestone earned.
      </footer>
    </div>
  );
}
