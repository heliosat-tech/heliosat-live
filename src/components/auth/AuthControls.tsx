"use client";

import {
  Eye,
  EyeOff,
  FlaskConical,
  Gauge,
  KeyRound,
  LogIn,
  LogOut,
  MailCheck,
  UserCircle,
  UserPlus,
  X,
} from 'lucide-react';
import { isAuthRetryableFetchError, type AuthError } from '@supabase/supabase-js';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Saving } from '@/lib/account-sync';
import { createClient } from '@/lib/supabase/client';
import { accountNow, accountRead, onAskToSignIn, useAccount } from '@/lib/use-account';

type AuthMode = 'login' | 'signup' | 'forgot' | 'update';

const AUTH_OVERLAY_Z_INDEX = 2147483647;

const modalTitles: Record<AuthMode, string> = {
  login: 'Sign in',
  signup: 'Create account',
  forgot: 'Reset password',
  update: 'New password',
};

const modalSubtitles: Record<AuthMode, string> = {
  login: 'Your satellites, alerts and settings follow you to any device.',
  signup: 'Keep your satellites, alerts and settings. We will ask you to confirm your email address.',
  forgot: 'We will email you a secure link.',
  update: 'Choose a new password for your account.',
};

function getAuthRedirectUrl(mode?: 'recovery') {
  const url = new URL('/auth/callback', window.location.origin);

  if (mode) {
    url.searchParams.set('mode', mode);
  }

  return url.toString();
}

/** What to do about it, by the code that Supabase gives. For anything else, its own words are the best that we have. */
const authProblems: Record<string, string> = {
  invalid_credentials: 'Incorrect email or password.',
  email_not_confirmed: 'Confirm your email address first, with the link that we sent you.',
  email_address_invalid: 'We cannot send emails to that address. Check that it is well written.',
  same_password: 'That is already your password. Choose a different one.',
  user_already_exists: 'There is already an account with that address. Sign in, or reset your password.',
  over_email_send_rate_limit: 'Too many emails in a short time. Wait a minute and try again.',
  over_request_rate_limit: 'Too many attempts in a short time. Wait a few minutes and try again.',
  session_expired: 'Your session has ended. Sign in again.',
  session_not_found: 'Your session has ended. Sign in again.',
};

function getFriendlyAuthError(error: AuthError) {
  if (isAuthRetryableFetchError(error)) {
    return 'The server does not answer. Check your connection and try again.';
  }

  return authProblems[error.code ?? ''] ?? error.message;
}

const savingLabels: Record<Saving, string | null> = {
  off: null,
  saving: 'Saving your changes…',
  saved: 'Your satellites, alerts and settings are saved in your account.',
  failed: 'Your last changes are not in your account yet. They are safe in this browser, and we keep trying.',
};

function getUserInitial(email: string | null) {
  return email?.trim().charAt(0).toUpperCase() || 'U';
}

export function AuthControls() {
  const supabase = useMemo(() => createClient(), []);
  const { user, admin, saving } = useAccount();
  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('keydown', closeWithEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', closeWithEscape);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!notice) {
      return;
    }

    const timer = setTimeout(() => setNotice(null), 8000);

    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => onAskToSignIn(() => {
    setMode('login');
    setIsOpen(true);
  }), []);

  // Tells what became of the link of an email (see app/auth/callback).
  useEffect(() => {
    const url = new URL(window.location.href);
    const result = url.searchParams.get('auth');

    if (!result) {
      return;
    }

    window.history.replaceState(null, '', url.pathname);

    const open = (nextMode: AuthMode, status: { message?: string; error?: string } = {}) => {
      setMode(nextMode);
      setMessage(status.message ?? null);
      setError(status.error ?? null);
      setIsOpen(true);
    };

    void accountRead.then(() => {
      const isSignedIn = accountNow().user !== null;

      if (result === 'verified' && isSignedIn) {
        setNotice('Your email address is confirmed, and you are signed in.');
      } else if (result === 'recovery' && isSignedIn) {
        open('update');
      } else if (result === 'confirmed' || result === 'verified') {
        if (!isSignedIn) {
          open('login', { message: 'Your email address is confirmed. Sign in to continue.' });
        }
      } else if (result === 'retry' || result === 'recovery') {
        open('forgot', { error: 'That link has expired, was already used, or was opened in another browser. Ask for a new one and open it in this browser.' });
      } else if (isSignedIn) {
        setNotice('That link has expired or was already used.');
      } else {
        open('login', { error: 'That link has expired or was already used. Sign in, and if your email address is still to be confirmed we can send you another one.' });
      }
    });
  }, []);

  const resetFormStatus = () => {
    setMessage(null);
    setError(null);
    setNeedsConfirmation(false);
  };

  const showError = (problem: AuthError) => {
    setError(getFriendlyAuthError(problem));
    setNeedsConfirmation(problem.code === 'email_not_confirmed');
  };

  const openModal = (nextMode: AuthMode) => {
    resetFormStatus();
    setMode(nextMode);
    setPassword('');
    setIsPasswordVisible(false);
    setIsProfileMenuOpen(false);
    setIsOpen(true);
  };

  const closeModal = () => {
    setIsOpen(false);
    setIsSubmitting(false);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!supabase) {
      setError('Sign-in is unavailable on this installation.');
      return;
    }

    setIsSubmitting(true);
    resetFormStatus();

    const normalizedEmail = email.trim();

    if (mode === 'signup') {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          emailRedirectTo: getAuthRedirectUrl(),
        },
      });

      if (signUpError) {
        showError(signUpError);
      } else if (data.session) {
        setNotice('Your account is ready, and you are signed in.');
        setIsOpen(false);
      } else {
        // Supabase answers the same when there is already an account, so as not to tell anybody who has one.
        setMessage('We have sent you an email. Open its link in this browser to confirm your account. If it does not arrive, look in your spam. If you already had an account, just sign in.');
      }
    } else if (mode === 'forgot') {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo: getAuthRedirectUrl('recovery'),
      });

      if (resetError) {
        showError(resetError);
      } else {
        setMessage('If there is an account with that address, an email is on its way. Open its link in this browser.');
      }
    } else if (mode === 'update') {
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });

      if (updateError) {
        showError(updateError);
      } else {
        setNotice('Your password has been changed.');
        setPassword('');
        setIsOpen(false);
      }
    } else {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (signInError) {
        showError(signInError);
      } else {
        setPassword('');
        setIsOpen(false);
      }
    }

    setIsSubmitting(false);
  };

  const handleResendVerification = async () => {
    if (!supabase || !email.trim()) {
      return;
    }

    setIsSubmitting(true);
    resetFormStatus();

    // Signing up again with an address that is still to be confirmed sends another email. `auth.resend` does too, but its link
    // only confirms the address, without signing in.
    const { error: resendError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: getAuthRedirectUrl(),
      },
    });

    setIsSubmitting(false);

    if (resendError) {
      showError(resendError);
    } else {
      setMessage('We have sent you another email. Open its link in this browser. The one before does not work any more.');
    }
  };

  const handleSignOut = async () => {
    if (!supabase) {
      return;
    }

    // Only here. The other devices of the user stay signed in.
    const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });

    setIsProfileMenuOpen(false);

    if (signOutError) {
      setNotice(`You are still signed in. ${getFriendlyAuthError(signOutError)}`);
    }
  };

  const shouldShowPassword = mode === 'login' || mode === 'signup' || mode === 'update';
  const shouldShowEmail = mode !== 'update';
  const submitLabel = isSubmitting
    ? 'Working…'
    : mode === 'signup'
      ? 'Create account'
      : mode === 'forgot'
        ? 'Send link'
        : mode === 'update'
          ? 'Update password'
          : 'Sign in';
  const SubmitIcon =
    mode === 'signup' ? UserPlus : mode === 'forgot' || mode === 'update' ? KeyRound : LogIn;

  const modal =
    isOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="mc-modal fixed inset-0 grid place-items-center bg-slate-950/85 p-4 backdrop-blur-md sm:p-8"
            style={{ zIndex: AUTH_OVERLAY_Z_INDEX }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="auth-dialog-title"
          >
            <button
              type="button"
              className="absolute inset-0 cursor-default"
              aria-label="Close"
              onClick={closeModal}
            />
            <div className="relative w-full max-w-lg overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
              <div className="flex max-h-[min(760px,calc(100dvh-3rem))] flex-col overflow-y-auto">
                <div className="flex items-start justify-between gap-6 border-b border-slate-800 px-6 py-5 sm:px-8">
                  <div>
                    <h2 id="auth-dialog-title" className="text-2xl font-semibold text-slate-100">
                      {modalTitles[mode]}
                    </h2>
                    <p className="mt-2 text-sm text-slate-400">{modalSubtitles[mode]}</p>
                  </div>
                  <button
                    type="button"
                    onClick={closeModal}
                    className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full border border-slate-700 text-slate-400 transition hover:border-slate-500 hover:text-slate-100"
                    aria-label="Close"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="px-6 py-6 sm:px-8">
                  {mode !== 'update' && (
                    <div className="mb-6 grid grid-cols-3 rounded-md border border-slate-800 bg-slate-900/60 p-1">
                      <button
                        type="button"
                        onClick={() => openModal('login')}
                        className={`flex h-11 items-center justify-center gap-2 rounded text-sm transition ${
                          mode === 'login'
                            ? 'bg-cyan-400/15 text-cyan-100'
                            : 'text-slate-500 hover:text-slate-200'
                        }`}
                      >
                        <LogIn className="h-4 w-4" aria-hidden="true" />
                        <span>Sign in</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openModal('signup')}
                        className={`flex h-11 items-center justify-center gap-2 rounded text-sm transition ${
                          mode === 'signup'
                            ? 'bg-cyan-400/15 text-cyan-100'
                            : 'text-slate-500 hover:text-slate-200'
                        }`}
                      >
                        <UserPlus className="h-4 w-4" aria-hidden="true" />
                        <span>Sign up</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openModal('forgot')}
                        className={`flex h-11 items-center justify-center gap-2 rounded text-sm transition ${
                          mode === 'forgot'
                            ? 'bg-cyan-400/15 text-cyan-100'
                            : 'text-slate-500 hover:text-slate-200'
                        }`}
                      >
                        <KeyRound className="h-4 w-4" aria-hidden="true" />
                        <span>Reset</span>
                      </button>
                    </div>
                  )}

                  <form onSubmit={handleSubmit} className="space-y-5">
                    {shouldShowEmail && (
                      <label className="block">
                        <span className="mb-2 block text-sm text-slate-400">
                          Email
                        </span>
                        <input
                          type="email"
                          value={email}
                          onChange={(event) => setEmail(event.target.value)}
                          required
                          autoFocus
                          autoComplete="email"
                          className="h-12 w-full rounded-md border border-slate-700 bg-slate-900 px-4 text-base text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-cyan-400"
                          placeholder="you@example.com"
                        />
                      </label>
                    )}

                    {shouldShowPassword && (
                      <div className="block">
                        <label
                          htmlFor="auth-password"
                          className="mb-2 block text-sm text-slate-400"
                        >
                          Password
                        </label>
                        <div className="relative">
                          <input
                            id="auth-password"
                            type={isPasswordVisible ? 'text' : 'password'}
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            required
                            minLength={6}
                            autoFocus={mode === 'update'}
                            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                            className="h-12 w-full rounded-md border border-slate-700 bg-slate-900 px-4 pr-14 text-base text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-cyan-400"
                            placeholder="At least 6 characters"
                          />
                          <button
                            type="button"
                            onClick={() => setIsPasswordVisible((currentValue) => !currentValue)}
                            aria-label={isPasswordVisible ? 'Hide password' : 'Show password'}
                            aria-pressed={isPasswordVisible}
                            className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-800 hover:text-cyan-100"
                          >
                            {isPasswordVisible ? (
                              <EyeOff className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <Eye className="h-4 w-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>
                    )}

                    {error && (
                      <div role="alert" className="rounded-md border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-100">
                        {error}
                      </div>
                    )}

                    {message && (
                      <div role="status" className="flex items-start gap-3 rounded-md border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100">
                        <MailCheck className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-300" aria-hidden="true" />
                        <span>{message}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="flex h-12 w-full items-center justify-center gap-2 rounded-md bg-cyan-400 px-5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
                    >
                      <SubmitIcon className="h-4 w-4" aria-hidden="true" />
                      <span>{submitLabel}</span>
                    </button>

                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => openModal('forgot')}
                        className="h-10 w-full text-sm text-slate-400 transition hover:text-cyan-100"
                      >
                        Forgot password?
                      </button>
                    )}

                    {(needsConfirmation || (mode === 'signup' && message)) && (
                      <button
                        type="button"
                        onClick={handleResendVerification}
                        disabled={isSubmitting}
                        className="h-10 w-full rounded-md border border-slate-700 text-sm text-slate-300 transition hover:border-cyan-400/40 hover:text-cyan-100 disabled:cursor-not-allowed disabled:text-slate-600"
                      >
                        Send the email again
                      </button>
                    )}
                  </form>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      {user ? (
        <div className="relative">
          <button
            type="button"
            onClick={() => setIsProfileMenuOpen((currentValue) => !currentValue)}
            className="flex h-11 items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 text-cyan-100 transition hover:border-cyan-300/60 hover:bg-cyan-400/15"
            aria-label={saving === 'failed' ? 'Open profile. Some changes are not saved yet' : 'Open profile'}
            aria-expanded={isProfileMenuOpen}
            data-saving={saving}
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-cyan-300 text-sm font-bold text-slate-950">
              {getUserInitial(user.email)}
            </span>
            <UserCircle className="h-4 w-4" aria-hidden="true" />
          </button>

          {isProfileMenuOpen && (
            <div
              className="absolute right-0 top-full mt-3 max-h-[min(560px,calc(100dvh-6rem))] w-80 overflow-y-auto rounded-lg border border-slate-700 bg-slate-950 p-4 shadow-2xl shadow-cyan-950/30"
              style={{ zIndex: AUTH_OVERLAY_Z_INDEX }}
            >
              <div className="mb-4 flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-full border border-cyan-400/30 bg-cyan-400/10 text-lg font-bold text-cyan-100">
                  {getUserInitial(user.email)}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-100">Your account</div>
                  <div className="truncate text-xs text-slate-400" title={user.email ?? undefined}>
                    {user.email ?? 'Signed in'}
                  </div>
                </div>
              </div>

              {savingLabels[saving] && (
                <p role="status" className={`mb-4 whitespace-normal text-xs leading-relaxed ${saving === 'failed' ? 'text-amber-200' : 'text-slate-400'}`}>
                  {savingLabels[saving]}
                </p>
              )}

              <div className="grid gap-2">
                {admin && (
                  <a
                    href="/playground"
                    onClick={() => {
                      setIsProfileMenuOpen(false);
                    }}
                    className="flex h-10 items-center gap-2 rounded-md border border-cyan-400/30 bg-cyan-400/10 px-3 text-sm text-cyan-100 transition hover:border-cyan-300/60 hover:bg-cyan-400/15"
                  >
                    <FlaskConical className="h-4 w-4" aria-hidden="true" />
                    <span>Playground</span>
                  </a>
                )}
                {admin && (
                  <a
                    href="/console"
                    onClick={() => {
                      setIsProfileMenuOpen(false);
                    }}
                    className="flex h-10 items-center gap-2 rounded-md border border-slate-700 px-3 text-sm text-slate-200 transition hover:border-cyan-400/40 hover:text-cyan-100"
                  >
                    <Gauge className="h-4 w-4" aria-hidden="true" />
                    <span>Internal console</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => openModal('update')}
                  className="flex h-10 items-center gap-2 rounded-md border border-slate-700 px-3 text-sm text-slate-200 transition hover:border-cyan-400/40 hover:text-cyan-100"
                >
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  <span>Change password</span>
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="flex h-10 items-center gap-2 rounded-md border border-red-400/30 bg-red-500/10 px-3 text-sm text-red-100 transition hover:border-red-300/60"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => openModal('login')}
          className="flex h-10 items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-4 text-sm font-medium text-cyan-100 transition hover:border-cyan-300/60 hover:bg-cyan-400/15"
        >
          <LogIn className="h-4 w-4" aria-hidden="true" />
          <span>Sign in</span>
        </button>
      )}
      {modal}
      {notice && createPortal(<p role="status" className="mc-notice">{notice}</p>, document.body)}
    </>
  );
}
