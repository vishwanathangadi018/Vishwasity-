import React, { useEffect, useState } from 'react';
import { ArrowLeft, KeyRound, ShieldCheck, Lock } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { apiFetch, ApiError } from '../services/api';
import { VishwasityMark } from '../components/SharedUi';

export interface AdminSessionUser {
  id: string;
  email: string;
  full_name: string;
  role: string;
}

export function AdminAuthScreen({
  onAuthenticated,
  onReturnStudent,
}: {
  onAuthenticated: (token: string, admin: AdminSessionUser) => void;
  onReturnStudent: () => void;
}) {
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [passcodeRequired, setPasscodeRequired] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ needsSetup: boolean; passcodeRequired: boolean }>('/api/admin/bootstrap-status')
      .then((res) => {
        setNeedsSetup(res.needsSetup);
        setPasscodeRequired(res.passcodeRequired);
      })
      .catch(() => setNeedsSetup(false));
  }, []);

  async function handleBootstrap(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; admin: AdminSessionUser }>('/api/admin/bootstrap', {
        method: 'POST',
        body: JSON.stringify({
          full_name: fullName,
          email,
          password,
          passcode: passcodeRequired ? passcode : undefined,
        }),
      });
      onAuthenticated(res.token, res.admin);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to claim Super Admin account.');
    } finally {
      setLoading(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; admin: AdminSessionUser }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      onAuthenticated(res.token, res.admin);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Invalid administrator credentials.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleAdminSignIn() {
    setError(null);
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      const res = await apiFetch<{ token: string; admin: AdminSessionUser }>('/api/admin/firebase-login', {
        method: 'POST',
        token: idToken,
      });
      onAuthenticated(res.token, res.admin);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Google sign-in was cancelled or failed. Use administrator email & password below.'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50 dark:bg-slate-950">
      <div className="w-full max-w-md space-y-6">
        <button
          type="button"
          onClick={onReturnStudent}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" /> Return to Vishwasity Student Website
        </button>

        <div className="glass-surface rounded-2xl p-6 sm:p-8">
          <div className="flex items-center gap-3 mb-6">
            <VishwasityMark size={32} />
            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                {needsSetup ? 'Initialize Vishwasity Admin' : 'Vishwasity Admin Portal'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {needsSetup
                  ? 'First-run Super Admin setup · Credentials hashed with scrypt'
                  : 'Private control center · Role-based access verified on server'}
              </p>
            </div>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-700 dark:text-red-300" role="alert">
              {error}
            </div>
          )}

          {needsSetup === null ? (
            <div className="py-8 text-center text-sm text-slate-500">Checking administrator status...</div>
          ) : needsSetup ? (
            <form onSubmit={handleBootstrap} className="space-y-4">
              <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/20 text-xs text-blue-800 dark:text-blue-200 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  No administrator exists yet. Create your private Super Admin account below to lock bootstrap access.
                </span>
              </div>
              <div>
                <label htmlFor="admin-setup-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Administrator Full Name
                </label>
                <input
                  id="admin-setup-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Dr. Vishwanath Angadi"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>
              <div>
                <label htmlFor="admin-setup-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Administrator Email
                </label>
                <input
                  id="admin-setup-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@vishwasity.edu"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>
              <div>
                <label htmlFor="admin-setup-pw" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Password (min 8 characters)
                </label>
                <input
                  id="admin-setup-pw"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Choose a strong password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>
              {passcodeRequired && (
                <div>
                  <label htmlFor="admin-setup-passcode" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Server Bootstrap Passcode
                  </label>
                  <input
                    id="admin-setup-passcode"
                    type="password"
                    required
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
                  />
                </div>
              )}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-2"
              >
                <KeyRound className="w-4 h-4" />
                {loading ? 'Initializing Admin...' : 'Claim Super Admin Access'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="admin-login-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Admin Email
                </label>
                <input
                  id="admin-login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@vishwasity.edu"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>
              <div>
                <label htmlFor="admin-login-pw" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Password
                </label>
                <input
                  id="admin-login-pw"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-2"
              >
                <Lock className="w-4 h-4" />
                {loading ? 'Verifying...' : 'Sign In to Control Center'}
              </button>
            </form>
          )}

          {needsSetup !== null && (!needsSetup || !passcodeRequired) && (
            <div className="mt-4 space-y-3">
              <div className="relative flex items-center">
                <div className="flex-grow border-t border-slate-200 dark:border-slate-700" />
                <span className="shrink mx-3 text-[11px] uppercase tracking-wider text-slate-400">or</span>
                <div className="flex-grow border-t border-slate-200 dark:border-slate-700" />
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleAdminSignIn}
                className="w-full py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
                  <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
                </svg>
                {needsSetup ? 'Claim Super Admin with Google' : 'Sign In with Google'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
