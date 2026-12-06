import React, { useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, KeyRound, MailCheck, UserPlus, LogIn } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { apiFetch, ApiError } from '../services/api';
import type { Course, Profile, Semester, SiteSettings } from '../types/vishwasity';
import { getCardSurfaceClass, VishwasityMark } from '../components/SharedUi';

type AuthMode = 'login' | 'register' | 'verify' | 'forgot' | 'reset';

interface GoogleOnboardingState {
  idToken: string;
  email: string;
  full_name: string;
}

export function StudentAuthView({
  settings,
  courses,
  semesters,
  initialMode = 'login',
  onAuthenticated,
  onBack,
}: {
  settings: SiteSettings;
  courses: Course[];
  semesters: Semester[];
  initialMode?: AuthMode;
  onAuthenticated: (token: string, profile: Profile) => void;
  onBack?: () => void;
}) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [customFields, setCustomFields] = useState<Record<string, string>>({});
  const [selectedCourseId, setSelectedCourseId] = useState(courses[0]?.id || '');
  const [selectedSemesterId, setSelectedSemesterId] = useState('');

  const [verifyEmailAddr, setVerifyEmailAddr] = useState('');
  const [verifyToken, setVerifyToken] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [googlePending, setGooglePending] = useState<GoogleOnboardingState | null>(null);

  const filteredSemesters = useMemo(
    () => semesters.filter((s) => s.course_id === selectedCourseId && s.is_active),
    [semesters, selectedCourseId]
  );

  const effectiveSemesterId = useMemo(() => {
    if (filteredSemesters.some((s) => s.id === selectedSemesterId)) return selectedSemesterId;
    return filteredSemesters[0]?.id || '';
  }, [filteredSemesters, selectedSemesterId]);

  const cardClass = getCardSurfaceClass(settings);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; profile: Profile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      onAuthenticated(res.token, res.profile);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        message: string;
        approval_status: string;
        verification_token: string;
        token: string | null;
        profile: Profile;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          full_name: fullName,
          email,
          password,
          phone,
          roll_number: rollNumber,
          course_id: selectedCourseId,
          semester_id: effectiveSemesterId,
          custom_fields: customFields,
        }),
      });

      setVerifyEmailAddr(email);
      setVerifyToken(res.verification_token);

      if (res.token && res.approval_status === 'approved') {
        setNotice(`${res.message} Verification token: ${res.verification_token}`);
        onAuthenticated(res.token, res.profile);
      } else {
        setNotice(res.message);
        setMode('verify');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyEmail(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ email: verifyEmailAddr, token: verifyToken }),
      });
      setNotice(res.message);
      setMode('login');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleForgot(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string; demo_reset_code?: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setNotice(
        res.demo_reset_code
          ? `${res.message} Reset code: ${res.demo_reset_code}`
          : res.message
      );
      if (res.demo_reset_code) {
        setResetCode(res.demo_reset_code);
      }
      setMode('reset');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to request reset.');
    } finally {
      setLoading(false);
    }
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email, code: resetCode, new_password: newPassword }),
      });
      setNotice(res.message);
      setMode('login');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reset password.');
    } finally {
      setLoading(false);
    }
  }

  function fillDemoStudent() {
    setEmail('student@vishwasity.edu');
    setPassword('Student@2026');
    setError(null);
    setNotice('Demo student credentials filled. Click Sign In to continue.');
  }

  async function handleGoogleSignIn() {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      const res = await apiFetch<{
        needsOnboarding?: boolean;
        email?: string;
        full_name?: string;
        token?: string | null;
        profile?: Profile;
      }>('/api/auth/firebase-session', {
        method: 'POST',
        token: idToken,
      });
      if (res.needsOnboarding) {
        setFullName(res.full_name || '');
        setGooglePending({
          idToken,
          email: res.email || cred.user.email || '',
          full_name: res.full_name || '',
        });
      } else if (res.token && res.profile) {
        onAuthenticated(res.token, res.profile);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Google sign-in was cancelled or failed. You can also sign in with email below.');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleOnboarding(e: React.FormEvent) {
    e.preventDefault();
    if (!googlePending) return;
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        approval_status?: string;
        message?: string;
        token?: string | null;
        profile?: Profile;
      }>('/api/auth/firebase-session', {
        method: 'POST',
        token: googlePending.idToken,
        body: JSON.stringify({
          full_name: fullName || googlePending.full_name,
          phone,
          roll_number: rollNumber,
          course_id: selectedCourseId,
          semester_id: effectiveSemesterId,
          custom_fields: customFields,
        }),
      });
      if (res.token && res.profile) {
        setGooglePending(null);
        onAuthenticated(res.token, res.profile);
      } else {
        setGooglePending(null);
        setNotice(res.message || 'Registration submitted for administrator approval.');
        setMode('login');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to complete student setup.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-lg mx-auto px-4 py-10">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to {settings.website_name}
        </button>
      )}

      <div
        className={`${cardClass} p-6 sm:p-8`}
        style={{ borderRadius: settings.border_radius || '16px' }}
      >
        <div className="flex items-center gap-3 mb-6">
          <VishwasityMark logoUrl={settings.logo_url} size={32} />
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              {mode === 'login' && 'Student Sign In'}
              {mode === 'register' && 'Create Student Account'}
              {mode === 'verify' && 'Verify Email Address'}
              {mode === 'forgot' && 'Forgot Password'}
              {mode === 'reset' && 'Reset Password'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {settings.website_name} Academic Learning Portal
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl mb-6">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`flex-1 py-2 px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              mode === 'login'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`flex-1 py-2 px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              mode === 'register'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Register
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('verify');
              setError(null);
            }}
            className={`flex-1 py-2 px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              mode === 'verify'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Verify Email
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-sm text-red-700 dark:text-red-300" role="alert">
            {error}
          </div>
        )}
        {notice && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-sm text-emerald-700 dark:text-emerald-300 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        {googlePending ? (
          <form onSubmit={handleGoogleOnboarding} className="space-y-4">
            <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/20 text-xs text-blue-800 dark:text-blue-200">
              Signed in as <span className="font-semibold">{googlePending.email}</span>. Select your course and semester to finish creating your student profile.
            </div>
            <div>
              <label htmlFor="google-reg-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Full Name
              </label>
              <input
                id="google-reg-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="google-reg-course" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Course
                </label>
                <select
                  id="google-reg-course"
                  required
                  value={selectedCourseId}
                  onChange={(e) => setSelectedCourseId(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="google-reg-semester" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Semester
                </label>
                <select
                  id="google-reg-semester"
                  required
                  value={effectiveSemesterId}
                  onChange={(e) => setSelectedSemesterId(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm"
                >
                  {filteredSemesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {settings.registration_fields?.map((field) => (
              <div key={field.key}>
                <label
                  htmlFor={`google-reg-field-${field.key}`}
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  {field.label} {field.required ? '*' : ''}
                </label>
                <input
                  id={`google-reg-field-${field.key}`}
                  type="text"
                  required={field.required}
                  value={field.key === 'roll_number' ? rollNumber : field.key === 'phone' ? phone : customFields[field.key] || ''}
                  onChange={(e) => {
                    if (field.key === 'roll_number') setRollNumber(e.target.value);
                    else if (field.key === 'phone') setPhone(e.target.value);
                    else setCustomFields((prev) => ({ ...prev, [field.key]: e.target.value }));
                  }}
                  className="w-full px-3.5 py-2 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>
            ))}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setGooglePending(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                style={{ backgroundColor: settings.primary_color }}
                className="flex-1 py-2.5 px-4 rounded-xl text-white text-sm font-semibold"
              >
                {loading ? 'Finishing Setup...' : 'Complete Student Registration'}
              </button>
            </div>
          </form>
        ) : (
        <>
        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="student-login-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Email Address
              </label>
              <input
                id="student-login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@vishwasity.edu"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label htmlFor="student-login-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Password
              </label>
              <input
                id="student-login-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={fillDemoStudent}
                className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                Use Demo Student Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('forgot');
                  setError(null);
                }}
                className="font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                Forgot password?
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              style={{ backgroundColor: settings.primary_color }}
              className="w-full py-2.5 px-4 rounded-xl text-white text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-95 transition-opacity disabled:opacity-60"
            >
              <LogIn className="w-4 h-4" />
              {loading ? 'Signing in...' : 'Sign In'}
            </button>

            <div className="relative flex py-1 items-center">
              <div className="flex-grow border-t border-slate-200 dark:border-slate-700" />
              <span className="shrink mx-3 text-[11px] uppercase tracking-wider text-slate-400">or</span>
              <div className="flex-grow border-t border-slate-200 dark:border-slate-700" />
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleSignIn}
              className="w-full py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
                <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
              </svg>
              Continue with Google
            </button>
          </form>
        )}

        {mode === 'register' && (
          <>
            {!settings.registration_open ? (
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/25 text-sm text-amber-800 dark:text-amber-200">
                New student registrations are currently closed by the administrator. Please check back later.
              </div>
            ) : (
              <form onSubmit={handleRegister} className="space-y-4">
                {settings.require_student_approval && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/60 p-3 rounded-xl">
                    Administrator approval is enabled. Your account will be active once reviewed.
                  </p>
                )}
                <div>
                  <label htmlFor="reg-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Full Name
                  </label>
                  <input
                    id="reg-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Priya Nair"
                    className="w-full px-3.5 py-2 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="reg-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Email Address
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@university.edu"
                      className="w-full px-3.5 py-2 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-phone" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Phone Number
                    </label>
                    <input
                      id="reg-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98..."
                      className="w-full px-3.5 py-2 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="reg-course" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Course
                    </label>
                    <select
                      id="reg-course"
                      required
                      value={selectedCourseId}
                      onChange={(e) => setSelectedCourseId(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm"
                    >
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="reg-semester" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Semester
                    </label>
                    <select
                      id="reg-semester"
                      required
                      value={effectiveSemesterId}
                      onChange={(e) => setSelectedSemesterId(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm"
                    >
                      {filteredSemesters.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {settings.registration_fields?.map((field) => (
                  <div key={field.key}>
                    <label
                      htmlFor={`reg-field-${field.key}`}
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      {field.label} {field.required ? '*' : ''}
                    </label>
                    <input
                      id={`reg-field-${field.key}`}
                      type="text"
                      required={field.required}
                      value={
                        field.key === 'roll_number'
                          ? rollNumber
                          : customFields[field.key] || ''
                      }
                      onChange={(e) => {
                        if (field.key === 'roll_number') {
                          setRollNumber(e.target.value);
                        } else {
                          setCustomFields((prev) => ({ ...prev, [field.key]: e.target.value }));
                        }
                      }}
                      className="w-full px-3.5 py-2 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm"
                    />
                  </div>
                ))}

                <div>
                  <label htmlFor="reg-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Password (min 6 characters)
                  </label>
                  <input
                    id="reg-password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  style={{ backgroundColor: settings.primary_color }}
                  className="w-full py-2.5 px-4 rounded-xl text-white text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60"
                >
                  <UserPlus className="w-4 h-4" />
                  {loading ? 'Creating Account...' : 'Create Account'}
                </button>
              </form>
            )}
          </>
        )}

        {mode === 'verify' && (
          <form onSubmit={handleVerifyEmail} className="space-y-4">
            <div>
              <label htmlFor="verify-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Registered Email
              </label>
              <input
                id="verify-email"
                type="email"
                required
                value={verifyEmailAddr}
                onChange={(e) => setVerifyEmailAddr(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
            <div>
              <label htmlFor="verify-token" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Verification Token
              </label>
              <input
                id="verify-token"
                type="text"
                required
                value={verifyToken}
                onChange={(e) => setVerifyToken(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm font-mono-tabular"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              style={{ backgroundColor: settings.primary_color }}
              className="w-full py-2.5 px-4 rounded-xl text-white text-sm font-semibold flex items-center justify-center gap-2"
            >
              <MailCheck className="w-4 h-4" />
              {loading ? 'Verifying...' : 'Verify Email'}
            </button>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={handleForgot} className="space-y-4">
            <div>
              <label htmlFor="forgot-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Account Email
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              style={{ backgroundColor: settings.primary_color }}
              className="w-full py-2.5 px-4 rounded-xl text-white text-sm font-semibold flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              {loading ? 'Generating Code...' : 'Request Reset Code'}
            </button>
          </form>
        )}

        {mode === 'reset' && (
          <form onSubmit={handleReset} className="space-y-4">
            <div>
              <label htmlFor="reset-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Account Email
              </label>
              <input
                id="reset-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
            <div>
              <label htmlFor="reset-code" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                6-Digit Reset Code
              </label>
              <input
                id="reset-code"
                type="text"
                required
                value={resetCode}
                onChange={(e) => setResetCode(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="reset-new-pw" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                New Password
              </label>
              <input
                id="reset-new-pw"
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              style={{ backgroundColor: settings.primary_color }}
              className="w-full py-2.5 px-4 rounded-xl text-white text-sm font-semibold"
            >
              {loading ? 'Updating...' : 'Reset Password'}
            </button>
          </form>
        )}
        </>
        )}
      </div>
    </div>
  );
}
