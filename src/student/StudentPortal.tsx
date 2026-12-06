import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Bookmark as BookmarkIcon,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  HelpCircle,
  KeyRound,
  LogOut,
  Menu,
  Search,
  Sparkles,
  User,
  Wrench,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch, ApiError } from '../services/api';
import type {
  Advertisement,
  Bookmark,
  Course,
  MockTest,
  MockTestAttempt,
  NavigationItem,
  Profile,
  Semester,
  SiteSettings,
  StudentNotification,
  StudyHistoryItem,
  Subject,
} from '../types/vishwasity';
import { getCardSurfaceClass, SafeImage, VishwasityMark } from '../components/SharedUi';
import { StudentAuthView } from './StudentAuthView';
import { SubjectStudyHub } from './SubjectStudyHub';
import { MockTestRunner } from './MockTestRunner';

type StudentRoute =
  | 'home'
  | 'auth'
  | 'dashboard'
  | 'subjects'
  | 'subject_detail'
  | 'mock-tests'
  | 'mock_test_run'
  | 'bookmarks'
  | 'notifications'
  | 'profile';

interface DashboardPayload {
  profile: Profile;
  subjects: Array<
    Subject & {
      notes_count?: number;
      iq_count?: number;
      pyq_count?: number;
      mock_test_count?: number;
    }
  >;
  bookmarks: Bookmark[];
  studyHistory: StudyHistoryItem[];
  unreadNotifications: number;
  recentAttempts: MockTestAttempt[];
  mockTests: MockTest[];
}

interface SearchResults {
  subjects: Array<{ id: string; name: string; code: string; description: string }>;
  notes: Array<{ id: string; subject_id: string; title: string; subject_name: string }>;
  importantQuestions: Array<{ id: string; subject_id: string; question_text: string; marks: number; subject_name: string }>;
  questionPapers: Array<{ id: string; subject_id: string; title: string; exam_year: number; subject_name: string }>;
  mockTests: Array<{ id: string; subject_id: string; title: string; duration_minutes: number; subject_name: string }>;
}

export function StudentPortal({ onNavigateAdmin }: { onNavigateAdmin: () => void }) {
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [navigation, setNavigation] = useState<NavigationItem[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [ads, setAds] = useState<Advertisement[]>([]);

  const [token, setToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [notifications, setNotifications] = useState<StudentNotification[]>([]);

  const [route, setRoute] = useState<StudentRoute>('home');
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [selectedTestId, setSelectedTestId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [searching, setSearching] = useState(false);

  const [profileForm, setProfileForm] = useState({
    full_name: '',
    phone: '',
    roll_number: '',
    course_id: '',
    semester_id: '',
  });
  const [pwForm, setPwForm] = useState({ current_password: '', new_password: '' });
  const [profileMsg, setProfileMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadBootstrap = useCallback(async () => {
    const data = await apiFetch<{
      settings: SiteSettings;
      navigation: NavigationItem[];
      courses: Course[];
      semesters: Semester[];
      advertisements: Advertisement[];
    }>('/api/public/bootstrap');
    setSettings(data.settings);
    setNavigation(data.navigation);
    setCourses(data.courses);
    setSemesters(data.semesters);
    setAds(data.advertisements);
  }, []);

  const loadDashboard = useCallback(async (activeToken: string) => {
    try {
      const data = await apiFetch<DashboardPayload>('/api/student/dashboard', { token: activeToken });
      setDashboard(data);
      setProfile(data.profile);
      setProfileForm({
        full_name: data.profile.full_name,
        phone: data.profile.phone || '',
        roll_number: data.profile.roll_number || '',
        course_id: data.profile.course_id || '',
        semester_id: data.profile.semester_id || '',
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setToken(null);
        setProfile(null);
        setDashboard(null);
        setRoute('home');
      }
    }
  }, []);

  const loadNotifications = useCallback(async (activeToken: string) => {
    try {
      const data = await apiFetch<{ notifications: StudentNotification[] }>('/api/student/notifications', {
        token: activeToken,
      });
      setNotifications(data.notifications);
    } catch {
      // ignore if maintenance or unauthed
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  // Apply Admin-controlled Site Settings dynamically to document & CSS tokens
  useEffect(() => {
    if (!settings) return;
    const root = document.documentElement;
    root.style.setProperty('--brand-primary', settings.primary_color);
    root.style.setProperty('--brand-secondary', settings.secondary_color);
    root.style.setProperty('--brand-accent', settings.accent_color);
    root.style.setProperty('--brand-bg', settings.theme_mode === 'dark' ? '#0b1120' : settings.background_color);
    root.style.setProperty('--card-radius', settings.border_radius || '16px');
    root.style.setProperty('--font-display', `"${settings.typography_font}", sans-serif`);
    root.classList.toggle('dark', settings.theme_mode === 'dark');
    document.title = `${settings.website_name} — ${settings.tagline}`;

    if (settings.favicon_url) {
      let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.href = settings.favicon_url;
    }
  }, [settings]);

  // Real-time SSE subscription + cross-instance focus & periodic sync for automatic Admin -> Student updates
  useEffect(() => {
    const refreshAll = () => {
      loadBootstrap().catch(() => {});
      if (token) {
        loadDashboard(token);
        loadNotifications(token);
      }
    };

    const es = new EventSource('/api/realtime');
    es.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'sync') {
          refreshAll();
        }
      } catch {
        // ignore ping parse
      }
    };

    const onFocus = () => refreshAll();
    const onVisibility = () => {
      if (!document.hidden) refreshAll();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    const poll = window.setInterval(refreshAll, 15000);

    return () => {
      es.close();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(poll);
    };
  }, [loadBootstrap, loadDashboard, loadNotifications, token]);

  useEffect(() => {
    if (token) {
      loadDashboard(token);
      loadNotifications(token);
    }
  }, [token, loadDashboard, loadNotifications]);

  // Debounced Global Search
  useEffect(() => {
    if (!token || !settings?.feature_search) {
      setSearchResults(null);
      return;
    }
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await apiFetch<SearchResults>(`/api/student/search?q=${encodeURIComponent(q)}`, { token });
        setSearchResults(res);
      } catch {
        setSearchResults(null);
      } finally {
        setSearching(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery, token, settings?.feature_search]);

  const cardClass = getCardSurfaceClass(settings);

  const visibleNav = useMemo(() => {
    return navigation.filter((n) => {
      if (!n.is_enabled) return false;
      if (n.route_key === 'mock-tests' && !settings?.feature_mock_tests) return false;
      if (n.route_key === 'bookmarks' && !settings?.feature_bookmarks) return false;
      return true;
    });
  }, [navigation, settings]);

  const profileSemesters = useMemo(
    () => semesters.filter((s) => s.course_id === profileForm.course_id),
    [semesters, profileForm.course_id]
  );

  function handleNavClick(routeKey: string) {
    setMobileMenuOpen(false);
    if (!token) {
      setAuthInitialMode('login');
      setRoute('auth');
      return;
    }
    if (routeKey === 'dashboard') setRoute('dashboard');
    else if (routeKey === 'subjects') setRoute('subjects');
    else if (routeKey === 'mock-tests') setRoute('mock-tests');
    else if (routeKey === 'bookmarks') setRoute('bookmarks');
    else if (routeKey === 'profile') setRoute('profile');
    else setRoute('dashboard');
  }

  function openSubject(id: string) {
    setSelectedSubjectId(id);
    setRoute('subject_detail');
    setSearchQuery('');
    setSearchResults(null);
  }

  function openMockTest(id: string) {
    setSelectedTestId(id);
    setRoute('mock_test_run');
  }

  async function markNotificationRead(notifId: string) {
    if (!token) return;
    await apiFetch(`/api/student/notifications/${notifId}/read`, { method: 'POST', token });
    loadNotifications(token);
    loadDashboard(token);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    setProfileMsg(null);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        token,
        body: JSON.stringify(profileForm),
      });
      await loadDashboard(token);
      setProfileMsg({ type: 'ok', text: 'Student profile updated successfully.' });
    } catch (err) {
      setProfileMsg({ type: 'err', text: err instanceof ApiError ? err.message : 'Update failed.' });
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    setProfileMsg(null);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        token,
        body: JSON.stringify(pwForm),
      });
      setPwForm({ current_password: '', new_password: '' });
      setProfileMsg({ type: 'ok', text: 'Password updated successfully.' });
    } catch (err) {
      setProfileMsg({ type: 'err', text: err instanceof ApiError ? err.message : 'Password change failed.' });
    }
  }

  function handleLogout() {
    setToken(null);
    setProfile(null);
    setDashboard(null);
    setNotifications([]);
    setRoute('home');
  }

  if (!settings) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        Loading platform...
      </div>
    );
  }

  // MAINTENANCE MODE GATE
  if (settings.maintenance_mode) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
        <div className={`${cardClass} max-w-lg w-full p-8`} style={{ borderRadius: settings.border_radius || '16px' }}>
          <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto mb-4">
            <Wrench className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{settings.website_name} Maintenance</h1>
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {settings.maintenance_message}
          </p>
          <button
            type="button"
            onClick={onNavigateAdmin}
            className="mt-6 text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 underline"
          >
            Administrator Portal
          </button>
        </div>
      </div>
    );
  }

  const dashboardBannerAds = ads.filter((a) => a.is_enabled && a.placement === 'dashboard_banner');

  return (
    <div className="min-h-screen flex flex-col relative">
      {/* Subtle Ambient Liquid Glass Gradient Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 opacity-45 dark:opacity-30"
        style={{
          background: `radial-gradient(circle at 12% 10%, ${settings.primary_color}22, transparent 42%), radial-gradient(circle at 88% 18%, ${settings.secondary_color}1f, transparent 38%)`,
        }}
      />

      {/* TOP NAVIGATION BAR (Strict 3-Zone Contract) */}
      <header className="sticky top-0 z-40 glass-surface border-x-0 border-t-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Title (single line) */}
          <button
            type="button"
            onClick={() => setRoute(token ? 'dashboard' : 'home')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
          >
            <VishwasityMark logoUrl={settings.logo_url} size={28} />
            <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white font-display">
              {settings.website_name}
            </span>
          </button>

          {/* Zone 2: Dynamic Nav Links (4-5 clean single-line links) */}
          <nav aria-label="Primary student navigation" className="hidden md:flex items-center gap-6">
            {visibleNav.map((item) => {
              const active =
                route === item.route_key ||
                (route === 'subject_detail' && item.route_key === 'subjects') ||
                (route === 'mock_test_run' && item.route_key === 'mock-tests');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.route_key)}
                  className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 hover:text-slate-900 dark:hover:text-white ${
                    active ? 'text-slate-900 dark:text-white underline underline-offset-8' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action (+ mobile menu trigger) */}
          <div className="flex items-center gap-3 shrink-0">
            {token && profile ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRoute('notifications')}
                  aria-label={`Notifications (${dashboard?.unreadNotifications || 0} unread)`}
                  className="relative p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                >
                  <Bell className="w-4 h-4" />
                  {(dashboard?.unreadNotifications || 0) > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-blue-600 text-white text-[10px] font-mono-tabular flex items-center justify-center">
                      {dashboard?.unreadNotifications}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setRoute('profile')}
                  style={{ backgroundColor: settings.primary_color }}
                  className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-xl text-white text-xs font-semibold whitespace-nowrap shrink-0 hover:opacity-95"
                >
                  <User className="w-3.5 h-3.5" />
                  <span className="max-w-[120px] truncate">{profile.full_name.split(' ')[0]}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthInitialMode('login');
                  setRoute('auth');
                }}
                style={{ backgroundColor: settings.primary_color }}
                className="px-4 py-2 rounded-xl text-white text-xs font-semibold whitespace-nowrap shrink-0 hover:opacity-95"
              >
                Student Sign In
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="md:hidden p-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200/70 dark:border-slate-700/70 px-4 py-3 space-y-1">
            {visibleNav.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.route_key)}
                className="block w-full text-left px-3 py-2.5 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {item.label}
              </button>
            ))}
            {token && (
              <button
                type="button"
                onClick={handleLogout}
                className="block w-full text-left px-3 py-2.5 rounded-xl text-sm font-medium text-red-600 dark:text-red-400"
              >
                Sign Out
              </button>
            )}
          </div>
        )}
      </header>

      {/* MAIN CONTENT */}
      <main className="flex-1">
        {/* PUBLIC LANDING / HERO (when unauthenticated and not in auth route) */}
        {!token && route !== 'auth' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-12">
            {settings.banner_enabled && settings.banner_text && (
              <div
                className={`${cardClass} px-5 py-3 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 flex items-center justify-between gap-4`}
                style={{ borderRadius: settings.border_radius || '16px' }}
              >
                <span>{settings.banner_text}</span>
                <button
                  type="button"
                  onClick={() => {
                    setAuthInitialMode('register');
                    setRoute('auth');
                  }}
                  className="text-xs font-semibold whitespace-nowrap shrink-0 underline"
                  style={{ color: settings.primary_color }}
                >
                  Enroll Now
                </button>
              </div>
            )}

            {(['hero', 'courses']
              .sort((a, b) => {
                const order = settings.homepage_sections || ['hero', 'courses'];
                const ia = order.indexOf(a);
                const ib = order.indexOf(b);
                return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
              })
              .map((sectionKey) => {
                if (sectionKey === 'hero') {
                  return (
                    <section key="hero" className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
                      <div className="lg:col-span-6 flex flex-col justify-center space-y-5">
                        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          {settings.tagline}
                        </div>
                        <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
                          {settings.hero_title}
                        </h1>
                        <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                          {settings.website_description}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 pt-2">
                          <button
                            type="button"
                            onClick={() => {
                              setAuthInitialMode('login');
                              setRoute('auth');
                            }}
                            style={{ backgroundColor: settings.primary_color }}
                            className="px-6 py-3 rounded-xl text-white text-sm font-semibold inline-flex items-center gap-2 hover:opacity-95"
                          >
                            Open Learning Portal
                            <ArrowRight className="w-4 h-4" />
                          </button>
                          {settings.registration_open && (
                            <button
                              type="button"
                              onClick={() => {
                                setAuthInitialMode('register');
                                setRoute('auth');
                              }}
                              className="px-6 py-3 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              Register Student Account
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="lg:col-span-6">
                        <div
                          className={`${cardClass} overflow-hidden h-full min-h-[280px]`}
                          style={{ borderRadius: settings.border_radius || '16px' }}
                        >
                          <SafeImage
                            src={settings.banner_image_url || '/src/assets/images/vishwasity_hero_campus_1796389141810.jpg'}
                            alt={`${settings.website_name} campus library`}
                            className="w-full h-full lg:min-h-[360px] object-cover"
                            fallbackTitle={settings.website_name}
                          />
                        </div>
                      </div>
                    </section>
                  );
                }
                return (
                  <section key="courses" className="space-y-5">
                    <div className="flex items-end justify-between gap-4">
                      <div>
                        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Academic Programs</h2>
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          Structured semester curricula controlled directly by faculty administrators.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {courses.map((course) => {
                        const semCount = semesters.filter((s) => s.course_id === course.id).length;
                        return (
                          <div
                            key={course.id}
                            className={`${cardClass} overflow-hidden flex flex-col`}
                            style={{ borderRadius: settings.border_radius || '16px' }}
                          >
                            <SafeImage
                              src={course.image_url}
                              alt={course.name}
                              className="w-full h-44 object-cover"
                              fallbackTitle={course.code}
                            />
                            <div className="p-5 flex-1 flex flex-col justify-between">
                              <div>
                                <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">
                                  <span className="font-mono-tabular font-semibold">{course.code}</span>
                                  <span aria-hidden="true"> · </span>
                                  <span className="tabular-nums">{semCount} {semCount === 1 ? 'Semester' : 'Semesters'}</span>
                                  {(course.published_notes_count || 0) > 0 && (
                                    <>
                                      <span aria-hidden="true"> · </span>
                                      <span className="tabular-nums">{course.published_notes_count} Notes</span>
                                    </>
                                  )}
                                </div>
                                <h3 className="text-lg font-bold text-slate-900 dark:text-white">{course.name}</h3>
                                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 line-clamp-3">
                                  {course.description}
                                </p>
                                {course.subject_names && course.subject_names.length > 0 && (
                                  <p className="mt-2.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                                    Subjects: {course.subject_names.join(', ')}
                                  </p>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setAuthInitialMode('register');
                                  setRoute('auth');
                                }}
                                className="mt-4 text-xs font-semibold inline-flex items-center gap-1.5 hover:underline"
                                style={{ color: settings.primary_color }}
                              >
                                Access Course Resources <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              }))}
          </div>
        )}

        {/* AUTH ROUTE */}
        {route === 'auth' && !token && (
          <StudentAuthView
            settings={settings}
            courses={courses}
            semesters={semesters}
            initialMode={authInitialMode}
            onAuthenticated={(newToken, newProfile) => {
              setToken(newToken);
              setProfile(newProfile);
              setRoute('dashboard');
            }}
            onBack={() => setRoute('home')}
          />
        )}

        {/* AUTHENTICATED STUDENT ROUTES */}
        {token && profile && dashboard && (
          <>
            {route === 'subject_detail' && selectedSubjectId && (
              <SubjectStudyHub
                subjectId={selectedSubjectId}
                token={token}
                settings={settings}
                bookmarks={dashboard.bookmarks}
                onBookmarkChanged={() => loadDashboard(token)}
                onBack={() => setRoute('dashboard')}
                onStartMockTest={openMockTest}
              />
            )}

            {route === 'mock_test_run' && selectedTestId && (
              <MockTestRunner
                testId={selectedTestId}
                token={token}
                settings={settings}
                onBack={() => setRoute(selectedSubjectId ? 'subject_detail' : 'mock-tests')}
                onCompleted={() => loadDashboard(token)}
              />
            )}

            {(route === 'dashboard' || route === 'home') && (
              <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
                {settings.banner_enabled && settings.banner_text && (
                  <div
                    className={`${cardClass} px-5 py-3 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200`}
                    style={{ borderRadius: settings.border_radius || '16px' }}
                  >
                    {settings.banner_text}
                  </div>
                )}

                {/* Welcome & Global Search */}
                <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                  <div className="lg:col-span-7 space-y-1.5">
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {profile.course_name || 'Course Unassigned'} · {profile.semester_name || 'Semester Unassigned'}
                    </div>
                    <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
                      Welcome back, {profile.full_name}
                    </h1>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      Access your semester subjects, unit notes, important exam questions, and timed mock tests.
                    </p>
                  </div>

                  {settings.feature_search && (
                    <div className="lg:col-span-5 relative">
                      <label htmlFor="global-student-search" className="sr-only">
                        Search subjects, notes, questions, and mock tests
                      </label>
                      <div className={`${cardClass} flex items-center gap-2.5 px-4 py-3`} style={{ borderRadius: settings.border_radius || '16px' }}>
                        <Search className="w-4 h-4 text-slate-400 shrink-0" />
                        <input
                          id="global-student-search"
                          type="search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search subjects, notes, questions, papers..."
                          className="w-full bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                        />
                      </div>

                      {searchQuery.trim().length >= 2 && (
                        <div className="absolute left-0 right-0 mt-2 z-30 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-4 max-h-96 overflow-y-auto space-y-3">
                          {searching && <div className="text-xs text-slate-500">Searching...</div>}
                          {!searching && searchResults && (
                            <>
                              {searchResults.subjects.length === 0 &&
                                searchResults.notes.length === 0 &&
                                searchResults.importantQuestions.length === 0 &&
                                searchResults.questionPapers.length === 0 &&
                                searchResults.mockTests.length === 0 && (
                                  <div className="text-xs text-slate-500">No matching resources found.</div>
                                )}

                              {searchResults.subjects.map((s) => (
                                <button
                                  key={s.id}
                                  type="button"
                                  onClick={() => openSubject(s.id)}
                                  className="w-full text-left p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs"
                                >
                                  <div className="font-semibold text-slate-900 dark:text-white">Subject: {s.name}</div>
                                  <div className="text-slate-500">{s.code}</div>
                                </button>
                              ))}

                              {searchResults.notes.map((n) => (
                                <button
                                  key={n.id}
                                  type="button"
                                  onClick={() => openSubject(n.subject_id)}
                                  className="w-full text-left p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs"
                                >
                                  <div className="font-semibold text-slate-900 dark:text-white">Note: {n.title}</div>
                                  <div className="text-slate-500">{n.subject_name}</div>
                                </button>
                              ))}

                              {searchResults.importantQuestions.map((q) => (
                                <button
                                  key={q.id}
                                  type="button"
                                  onClick={() => openSubject(q.subject_id)}
                                  className="w-full text-left p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs"
                                >
                                  <div className="font-semibold text-slate-900 dark:text-white line-clamp-1">
                                    Important Q ({q.marks}M): {q.question_text}
                                  </div>
                                  <div className="text-slate-500">{q.subject_name}</div>
                                </button>
                              ))}

                              {searchResults.questionPapers.map((p) => (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => openSubject(p.subject_id)}
                                  className="w-full text-left p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs"
                                >
                                  <div className="font-semibold text-slate-900 dark:text-white">
                                    Paper ({p.exam_year}): {p.title}
                                  </div>
                                  <div className="text-slate-500">{p.subject_name}</div>
                                </button>
                              ))}

                              {searchResults.mockTests.map((t) => (
                                <button
                                  key={t.id}
                                  type="button"
                                  onClick={() => openMockTest(t.id)}
                                  className="w-full text-left p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs"
                                >
                                  <div className="font-semibold text-slate-900 dark:text-white">Mock Test: {t.title}</div>
                                  <div className="text-slate-500">{t.subject_name} · {t.duration_minutes}m</div>
                                </button>
                              ))}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {(() => {
                  const defaultDashOrder = ['quick_access', 'courses', 'recent', 'advertisements'];
                  const configuredOrder = (settings.homepage_sections || defaultDashOrder).filter((s) =>
                    defaultDashOrder.includes(s)
                  );
                  const orderedDashSections = [
                    ...configuredOrder,
                    ...defaultDashOrder.filter((s) => !configuredOrder.includes(s)),
                  ];

                  return orderedDashSections.map((secKey) => {
                    if (secKey === 'quick_access') {
                      return (
                        <section key="quick_access" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                          {settings.feature_notes && (
                            <button
                              type="button"
                              onClick={() => setRoute('subjects')}
                              className={`${cardClass} p-5 text-left hover:border-blue-500/40 transition-colors`}
                              style={{ borderRadius: settings.border_radius || '16px' }}
                            >
                              <BookOpen className="w-5 h-5 mb-3" style={{ color: settings.primary_color }} />
                              <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-white">
                                {dashboard.subjects.reduce((acc, s) => acc + (s.notes_count || 0), 0)}
                              </div>
                              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5">Published Notes</div>
                            </button>
                          )}

                          {settings.feature_important_questions && (
                            <button
                              type="button"
                              onClick={() => setRoute('subjects')}
                              className={`${cardClass} p-5 text-left hover:border-blue-500/40 transition-colors`}
                              style={{ borderRadius: settings.border_radius || '16px' }}
                            >
                              <HelpCircle className="w-5 h-5 mb-3" style={{ color: settings.secondary_color }} />
                              <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-white">
                                {dashboard.subjects.reduce((acc, s) => acc + (s.iq_count || 0), 0)}
                              </div>
                              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5">Important Questions</div>
                            </button>
                          )}

                          {settings.feature_pyq && (
                            <button
                              type="button"
                              onClick={() => setRoute('subjects')}
                              className={`${cardClass} p-5 text-left hover:border-blue-500/40 transition-colors`}
                              style={{ borderRadius: settings.border_radius || '16px' }}
                            >
                              <FileText className="w-5 h-5 mb-3" style={{ color: settings.accent_color }} />
                              <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-white">
                                {dashboard.subjects.reduce((acc, s) => acc + (s.pyq_count || 0), 0)}
                              </div>
                              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5">Question Papers</div>
                            </button>
                          )}

                          {settings.feature_mock_tests && (
                            <button
                              type="button"
                              onClick={() => setRoute('mock-tests')}
                              className={`${cardClass} p-5 text-left hover:border-blue-500/40 transition-colors`}
                              style={{ borderRadius: settings.border_radius || '16px' }}
                            >
                              <ClipboardCheck className="w-5 h-5 mb-3" style={{ color: settings.primary_color }} />
                              <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-white">
                                {dashboard.mockTests.length}
                              </div>
                              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5">Available Mock Tests</div>
                            </button>
                          )}
                        </section>
                      );
                    }

                    if (secKey === 'courses') {
                      return (
                        <section key="courses" className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Your Semester Subjects</h2>
                            <button
                              type="button"
                              onClick={() => setRoute('subjects')}
                              className="text-xs font-semibold hover:underline"
                              style={{ color: settings.primary_color }}
                            >
                              View All
                            </button>
                          </div>

                          {dashboard.subjects.length === 0 ? (
                            <div className={`${cardClass} p-8 text-center text-sm text-slate-500`} style={{ borderRadius: settings.border_radius || '16px' }}>
                              No active subjects found for your course and semester yet.
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                              {dashboard.subjects.map((sub) => (
                                <button
                                  key={sub.id}
                                  type="button"
                                  onClick={() => openSubject(sub.id)}
                                  className={`${cardClass} p-6 text-left hover:border-blue-500/40 transition-all flex flex-col justify-between`}
                                  style={{ borderRadius: settings.border_radius || '16px' }}
                                >
                                  <div>
                                    <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">
                                      <span className="font-mono-tabular font-semibold">{sub.code}</span>
                                      <span aria-hidden="true"> · </span>
                                      <span className="tabular-nums">{sub.credits} Credits</span>
                                    </div>
                                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">{sub.name}</h3>
                                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 line-clamp-2">
                                      {sub.description}
                                    </p>
                                  </div>
                                  <div className="mt-5 pt-3 border-t border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                                    <span className="tabular-nums">
                                      {sub.notes_count || 0} {(sub.notes_count || 0) === 1 ? 'Note' : 'Notes'} · {sub.iq_count || 0} Qs · {sub.mock_test_count || 0} {(sub.mock_test_count || 0) === 1 ? 'Test' : 'Tests'}
                                    </span>
                                    <ArrowRight className="w-4 h-4" />
                                  </div>
                                </button>
                              ))}
                            </div>
                          )}
                        </section>
                      );
                    }

                    if (secKey === 'recent') {
                      return (
                        <section key="recent" className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                          <div className={`${cardClass} p-6`} style={{ borderRadius: settings.border_radius || '16px' }}>
                            <div className="flex items-center justify-between mb-4">
                              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                <Clock className="w-4 h-4" /> Recently Studied
                              </h2>
                            </div>
                            {dashboard.studyHistory.length === 0 ? (
                              <p className="text-sm text-slate-500">Open any subject or note to track your study history.</p>
                            ) : (
                              <div className="divide-y divide-slate-200/70 dark:divide-slate-700/70">
                                {dashboard.studyHistory.map((item) => (
                                  <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                                    <div>
                                      <div className="text-sm font-semibold text-slate-900 dark:text-white">{item.title}</div>
                                      <div className="text-xs text-slate-500 dark:text-slate-400">
                                        {item.item_type.replace('_', ' ')} · {item.subject_name}
                                      </div>
                                    </div>
                                    <span className="text-xs font-mono-tabular text-slate-400">
                                      {new Date(item.last_accessed_at).toLocaleDateString()}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {settings.feature_bookmarks && (
                            <div className={`${cardClass} p-6`} style={{ borderRadius: settings.border_radius || '16px' }}>
                              <div className="flex items-center justify-between mb-4">
                                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                  <BookmarkIcon className="w-4 h-4" /> Saved Bookmarks
                                </h2>
                                <button
                                  type="button"
                                  onClick={() => setRoute('bookmarks')}
                                  className="text-xs font-semibold hover:underline"
                                  style={{ color: settings.primary_color }}
                                >
                                  Manage
                                </button>
                              </div>
                              {dashboard.bookmarks.length === 0 ? (
                                <p className="text-sm text-slate-500">Bookmark notes, questions, or papers while studying.</p>
                              ) : (
                                <div className="divide-y divide-slate-200/70 dark:divide-slate-700/70">
                                  {dashboard.bookmarks.slice(0, 5).map((bm) => (
                                    <button
                                      key={bm.id}
                                      type="button"
                                      onClick={() => bm.subject_id && openSubject(bm.subject_id)}
                                      className="w-full py-3 flex items-center justify-between gap-3 text-left hover:opacity-80"
                                    >
                                      <div>
                                        <div className="text-sm font-semibold text-slate-900 dark:text-white line-clamp-1">
                                          {bm.title}
                                        </div>
                                        <div className="text-xs text-slate-500 dark:text-slate-400">
                                          {bm.item_type.replace('_', ' ')}
                                        </div>
                                      </div>
                                      <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </section>
                      );
                    }

                    if (secKey === 'advertisements' && settings.feature_ads && dashboardBannerAds.length > 0) {
                      return (
                        <section key="advertisements" className="space-y-4">
                          {dashboardBannerAds.slice(0, 1).map((ad) => (
                            <div
                              key={ad.id}
                              className={`${cardClass} overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch`}
                              style={{ borderRadius: settings.border_radius || '16px' }}
                            >
                              {ad.image_url && (
                                <div className="md:col-span-4">
                                  <SafeImage
                                    src={ad.image_url}
                                    alt={ad.title}
                                    className="w-full h-44 md:h-full object-cover"
                                  />
                                </div>
                              )}
                              <div className={`${ad.image_url ? 'md:col-span-8' : 'md:col-span-12'} p-6 flex flex-col justify-center`}>
                                <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">Academic Notice</div>
                                <h3 className="text-lg font-bold text-slate-900 dark:text-white">{ad.title}</h3>
                                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5">{ad.description}</p>
                                {ad.target_url && (
                                  <a
                                    href={ad.target_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="mt-3 text-xs font-semibold inline-flex items-center gap-1 hover:underline"
                                    style={{ color: settings.primary_color }}
                                  >
                                    Learn More <ArrowRight className="w-3.5 h-3.5" />
                                  </a>
                                )}
                              </div>
                            </div>
                          ))}
                        </section>
                      );
                    }

                    return null;
                  });
                })()}
              </div>
            )}

            {/* SUBJECTS LIST ROUTE */}
            {route === 'subjects' && (
              <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                  Subjects — {profile.course_name} ({profile.semester_name})
                </h1>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {dashboard.subjects.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => openSubject(sub.id)}
                      className={`${cardClass} p-6 text-left hover:border-blue-500/40 transition-all`}
                      style={{ borderRadius: settings.border_radius || '16px' }}
                    >
                      <div className="text-xs font-mono-tabular font-semibold text-slate-500 dark:text-slate-400 mb-1">
                        {sub.code} · {sub.credits} Credits
                      </div>
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white">{sub.name}</h2>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-2">{sub.description}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* MOCK TESTS LIST ROUTE */}
            {route === 'mock-tests' && settings.feature_mock_tests && (
              <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Mock Tests</h1>
                {dashboard.mockTests.length === 0 ? (
                  <div className={`${cardClass} p-8 text-sm text-slate-500`} style={{ borderRadius: settings.border_radius || '16px' }}>
                    No published mock tests for your current semester yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {dashboard.mockTests.map((t) => (
                      <div key={t.id} className={`${cardClass} p-6 flex flex-col justify-between`} style={{ borderRadius: settings.border_radius || '16px' }}>
                        <div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">
                            {t.subject_name} · {t.duration_minutes} mins · {t.question_count ?? 0} Questions
                          </div>
                          <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t.title}</h2>
                          <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">{t.description}</p>
                        </div>
                        <div className="mt-5 pt-4 border-t border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between">
                          <span className="text-xs font-mono-tabular font-semibold text-slate-600 dark:text-slate-300">
                            {t.total_marks} Marks
                          </span>
                          <button
                            type="button"
                            onClick={() => openMockTest(t.id)}
                            style={{ backgroundColor: settings.primary_color }}
                            className="px-4 py-2 rounded-xl text-white text-xs font-semibold"
                          >
                            Start Test
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* BOOKMARKS ROUTE */}
            {route === 'bookmarks' && settings.feature_bookmarks && (
              <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Saved Bookmarks</h1>
                {dashboard.bookmarks.length === 0 ? (
                  <div className={`${cardClass} p-8 text-sm text-slate-500`} style={{ borderRadius: settings.border_radius || '16px' }}>
                    You have not bookmarked any study materials yet.
                  </div>
                ) : (
                  <div className={`${cardClass} divide-y divide-slate-200/70 dark:divide-slate-700/70`} style={{ borderRadius: settings.border_radius || '16px' }}>
                    {dashboard.bookmarks.map((bm) => (
                      <div key={bm.id} className="p-4 flex items-center justify-between gap-4">
                        <div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">{bm.item_type.replace('_', ' ')}</div>
                          <div className="text-sm font-semibold text-slate-900 dark:text-white">{bm.title}</div>
                        </div>
                        <div className="flex items-center gap-3">
                          {bm.subject_id && (
                            <button
                              type="button"
                              onClick={() => openSubject(bm.subject_id!)}
                              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              Open
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch('/api/student/bookmarks', {
                                method: 'POST',
                                token,
                                body: JSON.stringify({
                                  item_type: bm.item_type,
                                  item_id: bm.item_id,
                                  title: bm.title,
                                }),
                              });
                              loadDashboard(token);
                            }}
                            className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* NOTIFICATIONS ROUTE */}
            {route === 'notifications' && (
              <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Notifications</h1>
                {notifications.length === 0 ? (
                  <div className={`${cardClass} p-8 text-sm text-slate-500`} style={{ borderRadius: settings.border_radius || '16px' }}>
                    No notifications yet.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`${cardClass} p-5 flex flex-wrap items-start justify-between gap-4`}
                        style={{ borderRadius: settings.border_radius || '16px' }}
                      >
                        <div className="space-y-1 max-w-2xl">
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {new Date(n.published_at).toLocaleString()} · {n.is_read ? 'Read' : 'Unread'}
                          </div>
                          <h2 className="text-base font-bold text-slate-900 dark:text-white">{n.title}</h2>
                          <p className="text-sm text-slate-600 dark:text-slate-300">{n.message}</p>
                        </div>
                        {!n.is_read && (
                          <button
                            type="button"
                            onClick={() => markNotificationRead(n.id)}
                            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            Mark as Read
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* PROFILE ROUTE */}
            {route === 'profile' && (
              <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Student Profile</h1>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-red-500/30 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-500/10"
                  >
                    <LogOut className="w-4 h-4" /> Log Out
                  </button>
                </div>

                {profileMsg && (
                  <div
                    className={`p-3.5 rounded-xl text-sm flex items-center gap-2 ${
                      profileMsg.type === 'ok'
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'bg-red-500/10 text-red-700 dark:text-red-300'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{profileMsg.text}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <form
                    onSubmit={handleSaveProfile}
                    className={`${cardClass} p-6 space-y-4`}
                    style={{ borderRadius: settings.border_radius || '16px' }}
                  >
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">Academic & Personal Details</h2>
                    <div>
                      <label htmlFor="prof-name" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Full Name
                      </label>
                      <input
                        id="prof-name"
                        type="text"
                        required
                        value={profileForm.full_name}
                        onChange={(e) => setProfileForm((p) => ({ ...p, full_name: e.target.value }))}
                        className="w-full px-3.5 py-2 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="prof-phone" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Phone
                        </label>
                        <input
                          id="prof-phone"
                          type="text"
                          value={profileForm.phone}
                          onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                          className="w-full px-3.5 py-2 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm"
                        />
                      </div>
                      <div>
                        <label htmlFor="prof-roll" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Roll Number
                        </label>
                        <input
                          id="prof-roll"
                          type="text"
                          value={profileForm.roll_number}
                          onChange={(e) => setProfileForm((p) => ({ ...p, roll_number: e.target.value }))}
                          className="w-full px-3.5 py-2 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="prof-course" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Course
                        </label>
                        <select
                          id="prof-course"
                          value={profileForm.course_id}
                          onChange={(e) => setProfileForm((p) => ({ ...p, course_id: e.target.value, semester_id: '' }))}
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
                        <label htmlFor="prof-sem" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Semester
                        </label>
                        <select
                          id="prof-sem"
                          value={profileForm.semester_id}
                          onChange={(e) => setProfileForm((p) => ({ ...p, semester_id: e.target.value }))}
                          className="w-full px-3.5 py-2 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm"
                        >
                          <option value="">Select Semester</option>
                          {profileSemesters.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <button
                      type="submit"
                      style={{ backgroundColor: settings.primary_color }}
                      className="px-4 py-2 rounded-xl text-white text-xs font-semibold"
                    >
                      Save Profile Changes
                    </button>
                  </form>

                  <form
                    onSubmit={handleChangePassword}
                    className={`${cardClass} p-6 space-y-4`}
                    style={{ borderRadius: settings.border_radius || '16px' }}
                  >
                    <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <KeyRound className="w-4 h-4" /> Security & Password
                    </h2>
                    <div>
                      <label htmlFor="cur-pw" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Current Password
                      </label>
                      <input
                        id="cur-pw"
                        type="password"
                        required
                        value={pwForm.current_password}
                        onChange={(e) => setPwForm((p) => ({ ...p, current_password: e.target.value }))}
                        className="w-full px-3.5 py-2 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="new-pw" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                        New Password (min 6 characters)
                      </label>
                      <input
                        id="new-pw"
                        type="password"
                        required
                        minLength={6}
                        value={pwForm.new_password}
                        onChange={(e) => setPwForm((p) => ({ ...p, new_password: e.target.value }))}
                        className="w-full px-3.5 py-2 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-sm"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Update Password
                    </button>
                  </form>
                </div>

                {/* Mock Test Performance History */}
                <div className={`${cardClass} p-6 space-y-4`} style={{ borderRadius: settings.border_radius || '16px' }}>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">Mock Test Performance History</h2>
                  {dashboard.recentAttempts.length === 0 ? (
                    <p className="text-sm text-slate-500">Complete a mock test to view your score trajectory.</p>
                  ) : (
                    <>
                      <div className="h-56 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={[...dashboard.recentAttempts].reverse()}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" opacity={0.35} />
                            <XAxis dataKey="mock_test_title" tick={{ fontSize: 11 }} />
                            <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                            <Tooltip />
                            <Area
                              type="monotone"
                              dataKey="percentage"
                              stroke={settings.primary_color}
                              fill={settings.primary_color}
                              fillOpacity={0.18}
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="divide-y divide-slate-200/70 dark:divide-slate-700/70">
                        {dashboard.recentAttempts.map((att) => (
                          <div key={att.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                            <div>
                              <span className="font-semibold text-slate-900 dark:text-white">{att.mock_test_title}</span>
                              <span className="text-xs text-slate-500 dark:text-slate-400 ml-2">{att.subject_name}</span>
                            </div>
                            <span className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-200">
                              {att.score}/{att.total_marks} ({att.percentage}%)
                            </span>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* CLEAN FOOTER */}
      <footer className="border-t border-slate-200/70 dark:border-slate-800 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div>
            <span>{settings.footer_text}</span>
            {settings.contact_email && (
              <>
                <span aria-hidden="true"> · </span>
                <a href={`mailto:${settings.contact_email}`} className="hover:underline">
                  {settings.contact_email}
                </a>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {settings.social_links?.map((link, idx) => (
              <a
                key={idx}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-slate-900 dark:hover:text-white"
              >
                {link.label}
              </a>
            ))}
            <button
              type="button"
              onClick={onNavigateAdmin}
              className="font-medium text-slate-600 dark:text-slate-300 hover:underline inline-flex items-center gap-1"
            >
              <Sparkles className="w-3 h-3" /> Admin Control Center
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
