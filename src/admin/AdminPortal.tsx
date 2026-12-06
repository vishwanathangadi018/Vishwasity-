import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  ExternalLink,
  Layers,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Sliders,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch, ApiError } from '../services/api';
import type {
  Advertisement,
  Chapter,
  Course,
  ImportantQuestion,
  MockTest,
  NavigationItem,
  Note,
  Profile,
  QuestionPaper,
  Semester,
  SiteSettings,
  StudentNotification,
  Subject,
} from '../types/vishwasity';
import { VishwasityMark } from '../components/SharedUi';
import { AdminAuthScreen, type AdminSessionUser } from './AdminAuthScreen';
import { AdminAcademicPanel } from './AdminAcademicPanel';
import { AdminContentPanel } from './AdminContentPanel';
import {
  AdminCustomizationAndSystemPanel,
  AdminEngagementPanel,
  AdminStudentsPanel,
} from './AdminGrowthAndSettingsPanel';

type AdminSection = 'overview' | 'students' | 'academic' | 'content' | 'engagement' | 'customization';

interface AdminStatsPayload {
  stats: {
    totalStudents: number;
    activeStudents: number;
    pendingApprovals: number;
    totalCourses: number;
    totalSemesters: number;
    totalSubjects: number;
    totalNotes: number;
    totalImportantQuestions: number;
    totalQuestionPapers: number;
    totalMockTests: number;
    totalAttempts: number;
  };
  recentRegistrations: Array<{
    id: string;
    full_name: string;
    email: string;
    approval_status: string;
    created_at: string;
    course_name?: string;
    semester_name?: string;
  }>;
  recentStudentActivities: Array<{
    id: string;
    student_name: string;
    item_type: string;
    title: string;
    last_accessed_at: string;
  }>;
  contentDistribution: Array<{
    course: string;
    subjects: number;
    notes: number;
    questions: number;
    tests: number;
  }>;
  recentAttemptsChart: Array<{
    test: string;
    avg_score: number | null;
    attempts: number;
  }>;
}

export function AdminPortal({ onOpenStudentWebsite }: { onOpenStudentWebsite: () => void }) {
  const [token, setToken] = useState<string | null>(null);
  const [adminUser, setAdminUser] = useState<AdminSessionUser | null>(null);
  const [section, setSection] = useState<AdminSection>('overview');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const [statsData, setStatsData] = useState<AdminStatsPayload | null>(null);
  const [students, setStudents] = useState<Array<Profile & { attempts_count?: number; bookmarks_count?: number }>>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [importantQuestions, setImportantQuestions] = useState<ImportantQuestion[]>([]);
  const [questionPapers, setQuestionPapers] = useState<QuestionPaper[]>([]);
  const [mockTests, setMockTests] = useState<MockTest[]>([]);
  const [advertisements, setAdvertisements] = useState<Advertisement[]>([]);
  const [notifications, setNotifications] = useState<StudentNotification[]>([]);
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [navigationItems, setNavigationItems] = useState<NavigationItem[]>([]);
  const [loading, setLoading] = useState(false);

  const loadAllAdminData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [
        st,
        stud,
        crs,
        sem,
        sub,
        chap,
        nt,
        iq,
        pyq,
        mt,
        ads,
        notif,
        setRes,
        navRes,
      ] = await Promise.all([
        apiFetch<AdminStatsPayload>('/api/admin/stats', { token }),
        apiFetch<{ students: typeof students }>('/api/admin/students', { token }),
        apiFetch<{ courses: Course[] }>('/api/admin/courses', { token }),
        apiFetch<{ semesters: Semester[] }>('/api/admin/semesters', { token }),
        apiFetch<{ subjects: Subject[] }>('/api/admin/subjects', { token }),
        apiFetch<{ chapters: Chapter[] }>('/api/admin/chapters', { token }),
        apiFetch<{ notes: Note[] }>('/api/admin/notes', { token }),
        apiFetch<{ importantQuestions: ImportantQuestion[] }>('/api/admin/important-questions', { token }),
        apiFetch<{ questionPapers: QuestionPaper[] }>('/api/admin/question-papers', { token }),
        apiFetch<{ mockTests: MockTest[] }>('/api/admin/mock-tests', { token }),
        apiFetch<{ advertisements: Advertisement[] }>('/api/admin/advertisements', { token }),
        apiFetch<{ notifications: StudentNotification[] }>('/api/admin/notifications', { token }),
        apiFetch<{ settings: SiteSettings }>('/api/admin/site-settings', { token }),
        apiFetch<{ navigationItems: NavigationItem[] }>('/api/admin/navigation-items', { token }),
      ]);

      setStatsData(st);
      setStudents(stud.students);
      setCourses(crs.courses);
      setSemesters(sem.semesters);
      setSubjects(sub.subjects);
      setChapters(chap.chapters);
      setNotes(nt.notes);
      setImportantQuestions(iq.importantQuestions);
      setQuestionPapers(pyq.questionPapers);
      setMockTests(mt.mockTests);
      setAdvertisements(ads.advertisements);
      setNotifications(notif.notifications);
      setSettings(setRes.settings);
      setNavigationItems(navRes.navigationItems);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setToken(null);
        setAdminUser(null);
      }
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (token) {
      document.title = 'Vishwasity Admin Control Center';
      loadAllAdminData();
    }
  }, [token, loadAllAdminData]);

  if (!token || !adminUser) {
    return (
      <AdminAuthScreen
        onAuthenticated={(newToken, admin) => {
          setToken(newToken);
          setAdminUser(admin);
        }}
        onReturnStudent={onOpenStudentWebsite}
      />
    );
  }

  const navItems: Array<{ id: AdminSection; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'students', label: 'Students', icon: <Users className="w-4 h-4" /> },
    { id: 'academic', label: 'Courses & Units', icon: <Layers className="w-4 h-4" /> },
    { id: 'content', label: 'Content & Tests', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'engagement', label: 'Alerts & Ads', icon: <Megaphone className="w-4 h-4" /> },
    { id: 'customization', label: 'Customization & Settings', icon: <Sliders className="w-4 h-4" /> },
  ];

  const activeTitle = navItems.find((n) => n.id === section)?.label || 'Dashboard';

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-xl p-4 justify-between shrink-0">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 px-2 pt-1">
            <VishwasityMark size={28} />
            <div>
              <div className="text-sm font-bold tracking-tight">Vishwasity Admin</div>
              <div className="text-[11px] text-slate-500 capitalize">{adminUser.role.replace('_', ' ')}</div>
            </div>
          </div>

          <nav aria-label="Admin sidebar navigation" className="space-y-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                  section === item.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-4">
          <button
            type="button"
            onClick={onOpenStudentWebsite}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <span>Open Student Site</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setToken(null);
              setAdminUser(null);
            }}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <VishwasityMark size={24} />
                  <span className="text-sm font-bold">Vishwasity Admin</span>
                </div>
                <button type="button" onClick={() => setMobileSidebarOpen(false)} aria-label="Close sidebar">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="space-y-1">
                {navItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileSidebarOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold ${
                      section === item.id ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
              </nav>
            </div>
            <button
              type="button"
              onClick={onOpenStudentWebsite}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
            >
              Open Student Site
            </button>
          </div>
          <div className="flex-1 bg-slate-950/40" onClick={() => setMobileSidebarOpen(false)} />
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 border-b border-slate-200 dark:border-slate-800 bg-white/75 dark:bg-slate-900/75 backdrop-blur-xl px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open admin menu"
              className="lg:hidden p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs sm:text-sm text-slate-500">
              <span>Vishwasity Control</span>
              <span className="mx-2">/</span>
              <span className="font-semibold text-slate-900 dark:text-white">{activeTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-xs text-slate-500">{adminUser.email}</span>
            <button
              type="button"
              onClick={onOpenStudentWebsite}
              className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap"
            >
              View Student Site
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6">
          {loading && !statsData && (
            <div className="text-sm text-slate-500 py-8 text-center">Loading control center...</div>
          )}

          {/* OVERVIEW DASHBOARD */}
          {section === 'overview' && statsData && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                {[
                  { label: 'Total Students', val: statsData.stats.totalStudents },
                  { label: 'Active Students', val: statsData.stats.activeStudents },
                  { label: 'Pending Approvals', val: statsData.stats.pendingApprovals },
                  { label: 'Courses', val: statsData.stats.totalCourses },
                  { label: 'Semesters', val: statsData.stats.totalSemesters },
                  { label: 'Subjects', val: statsData.stats.totalSubjects },
                  { label: 'Published & Draft Notes', val: statsData.stats.totalNotes },
                  { label: 'Important Questions', val: statsData.stats.totalImportantQuestions },
                  { label: 'Question Papers', val: statsData.stats.totalQuestionPapers },
                  { label: 'Mock Tests', val: statsData.stats.totalMockTests },
                ].map((k) => (
                  <div key={k.label} className="glass-surface rounded-2xl p-4">
                    <div className="text-xs text-slate-500 dark:text-slate-400">{k.label}</div>
                    <div className="text-2xl font-bold font-mono-tabular mt-1 text-slate-900 dark:text-white">
                      {k.val}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="glass-surface rounded-2xl p-5">
                  <div className="flex items-center gap-2 mb-4">
                    <BarChart3 className="w-4 h-4 text-blue-600" />
                    <h2 className="text-sm font-bold">Academic Content Distribution by Course</h2>
                  </div>
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={statsData.contentDistribution}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                        <XAxis dataKey="course" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="subjects" fill="#2563eb" name="Subjects" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="notes" fill="#4f46e5" name="Notes" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="questions" fill="#0ea5e9" name="Important Qs" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="glass-surface rounded-2xl p-5">
                  <h2 className="text-sm font-bold mb-4">Mock Test Average Scores (%)</h2>
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={statsData.recentAttemptsChart}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                        <XAxis dataKey="test" tick={{ fontSize: 11 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="avg_score" fill="#2563eb" name="Avg Score %" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="glass-surface rounded-2xl p-5">
                  <h2 className="text-sm font-bold mb-3">Recent Student Registrations</h2>
                  {statsData.recentRegistrations.length === 0 ? (
                    <p className="text-xs text-slate-500">No student registrations yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-200/70 dark:divide-slate-800 text-xs">
                      {statsData.recentRegistrations.map((r) => (
                        <div key={r.id} className="py-2.5 flex items-center justify-between gap-2">
                          <div>
                            <div className="font-semibold">{r.full_name}</div>
                            <div className="text-slate-500">{r.email} · {r.course_name || '—'}</div>
                          </div>
                          <span className="font-semibold capitalize">{r.approval_status}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="glass-surface rounded-2xl p-5">
                  <h2 className="text-sm font-bold mb-3">Recent Student Study Activity</h2>
                  {statsData.recentStudentActivities.length === 0 ? (
                    <p className="text-xs text-slate-500">No study activity recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-200/70 dark:divide-slate-800 text-xs">
                      {statsData.recentStudentActivities.map((a) => (
                        <div key={a.id} className="py-2.5 flex items-center justify-between gap-2">
                          <div>
                            <div className="font-semibold">{a.student_name}</div>
                            <div className="text-slate-500">
                              Viewed {a.item_type.replace('_', ' ')}: {a.title}
                            </div>
                          </div>
                          <span className="font-mono-tabular text-slate-400">
                            {new Date(a.last_accessed_at).toLocaleTimeString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {section === 'students' && (
            <AdminStudentsPanel
              token={token}
              courses={courses}
              semesters={semesters}
              students={students}
              onReload={loadAllAdminData}
            />
          )}

          {section === 'academic' && (
            <AdminAcademicPanel
              token={token}
              courses={courses}
              semesters={semesters}
              subjects={subjects}
              chapters={chapters}
              onReload={loadAllAdminData}
            />
          )}

          {section === 'content' && (
            <AdminContentPanel
              token={token}
              courses={courses}
              semesters={semesters}
              subjects={subjects}
              chapters={chapters}
              notes={notes}
              importantQuestions={importantQuestions}
              questionPapers={questionPapers}
              mockTests={mockTests}
              onReload={loadAllAdminData}
            />
          )}

          {section === 'engagement' && (
            <AdminEngagementPanel
              token={token}
              courses={courses}
              semesters={semesters}
              students={students}
              advertisements={advertisements}
              notifications={notifications}
              onReload={loadAllAdminData}
            />
          )}

          {section === 'customization' && settings && (
            <AdminCustomizationAndSystemPanel
              token={token}
              settings={settings}
              navigationItems={navigationItems}
              onReload={loadAllAdminData}
            />
          )}
        </main>
      </div>
    </div>
  );
}
