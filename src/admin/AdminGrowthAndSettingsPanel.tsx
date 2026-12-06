import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  History,
  Plus,
  Send,
  Shield,
  Trash2,
  Upload,
  UserCheck,
  UserX,
} from 'lucide-react';
import { apiFetch, ApiError } from '../services/api';
import type {
  AdminActivityLog,
  Advertisement,
  Course,
  NavigationItem,
  Profile,
  Semester,
  SiteSettings,
  StudentNotification,
} from '../types/vishwasity';
import { ConfirmDialog } from '../components/SharedUi';

type StudentRow = Profile & { attempts_count?: number; bookmarks_count?: number };

export function AdminStudentsPanel({
  token,
  courses,
  semesters,
  students,
  onReload,
}: {
  token: string;
  courses: Course[];
  semesters: Semester[];
  students: StudentRow[];
  onReload: () => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [courseFilter, setCourseFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [editingStudent, setEditingStudent] = useState<StudentRow | null>(null);

  const filtered = students.filter((s) => {
    const matchText =
      !search ||
      s.full_name.toLowerCase().includes(search.toLowerCase()) ||
      s.email.toLowerCase().includes(search.toLowerCase()) ||
      (s.roll_number || '').toLowerCase().includes(search.toLowerCase());
    const matchCourse = !courseFilter || s.course_id === courseFilter;
    const matchStatus = !statusFilter || s.approval_status === statusFilter;
    return matchText && matchCourse && matchStatus;
  });

  async function updateStudent(id: string, body: Record<string, unknown>) {
    await apiFetch(`/api/admin/students/${id}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(body),
    });
    await onReload();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          aria-label="Search students"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, email, or roll number..."
          className="flex-1 min-w-[220px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
        />
        <select
          aria-label="Filter by course"
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value)}
          className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
        >
          <option value="">All Courses</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>{c.code} — {c.name}</option>
          ))}
        </select>
        <select
          aria-label="Filter by approval status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
        >
          <option value="">All Statuses</option>
          <option value="approved">Approved</option>
          <option value="pending">Pending Approval</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      {editingStudent && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await updateStudent(editingStudent.id, {
              full_name: editingStudent.full_name,
              roll_number: editingStudent.roll_number,
              course_id: editingStudent.course_id,
              semester_id: editingStudent.semester_id,
            });
            setEditingStudent(null);
          }}
          className="glass-surface rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
        >
          <div>
            <label className="block text-xs font-medium mb-1">Full Name</label>
            <input
              value={editingStudent.full_name}
              onChange={(e) => setEditingStudent({ ...editingStudent, full_name: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Course</label>
            <select
              value={editingStudent.course_id || ''}
              onChange={(e) => setEditingStudent({ ...editingStudent, course_id: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Semester</label>
            <select
              value={editingStudent.semester_id || ''}
              onChange={(e) => setEditingStudent({ ...editingStudent, semester_id: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
            >
              {semesters
                .filter((s) => s.course_id === editingStudent.course_id)
                .map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
            </select>
          </div>
          <div className="flex gap-2">
            <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold">
              Save
            </button>
            <button type="button" onClick={() => setEditingStudent(null)} className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="glass-surface rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <tr>
                <th className="py-3 px-4">Student</th>
                <th className="py-3 px-4">Course & Semester</th>
                <th className="py-3 px-4">Activity</th>
                <th className="py-3 px-4">Approval / State</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-slate-500">
                    No matching students found.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">{s.full_name}</div>
                      <div className="text-xs text-slate-500">{s.email} {s.roll_number ? `· ${s.roll_number}` : ''}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                      {s.course_name || '—'} · {s.semester_name || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono-tabular text-slate-500">
                      {s.attempts_count ?? 0} tests · {s.bookmarks_count ?? 0} saved
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span
                        className={`font-semibold ${
                          s.approval_status === 'approved'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : s.approval_status === 'pending'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {s.approval_status}
                      </span>
                      <span className="text-slate-400"> · {s.is_active ? 'Active' : 'Deactivated'}</span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                      {s.approval_status !== 'approved' && (
                        <button
                          type="button"
                          onClick={() => updateStudent(s.id, { approval_status: 'approved', is_active: true })}
                          title="Approve student"
                          className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-500/10"
                        >
                          <UserCheck className="w-4 h-4" />
                        </button>
                      )}
                      {s.approval_status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => updateStudent(s.id, { approval_status: 'rejected' })}
                          title="Reject student"
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-500/10"
                        >
                          <UserX className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => updateStudent(s.id, { is_active: !s.is_active })}
                        className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                      >
                        {s.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingStudent(s)}
                        className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${s.full_name}`}
                        onClick={() => setDeleteId(s.id)}
                        className="p-1.5 rounded-lg text-red-600 hover:bg-red-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Remove Student Account?"
        description="This removes the student profile, test history, and bookmarks permanently."
        confirmLabel="Remove Student"
        onConfirm={async () => {
          if (!deleteId) return;
          await apiFetch(`/api/admin/students/${deleteId}`, { method: 'DELETE', token });
          setDeleteId(null);
          onReload();
        }}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}

export function AdminEngagementPanel({
  token,
  courses,
  semesters,
  students,
  advertisements,
  notifications,
  onReload,
}: {
  token: string;
  courses: Course[];
  semesters: Semester[];
  students: StudentRow[];
  advertisements: Advertisement[];
  notifications: StudentNotification[];
  onReload: () => Promise<void>;
}) {
  const [adForm, setAdForm] = useState({
    title: '',
    description: '',
    image_url: '',
    target_url: '',
    placement: 'dashboard_banner' as Advertisement['placement'],
  });
  const [notifForm, setNotifForm] = useState({
    title: '',
    message: '',
    target_scope: 'all' as StudentNotification['target_scope'],
    target_course_id: courses[0]?.id || '',
    target_semester_id: semesters[0]?.id || '',
    student_ids: [] as string[],
  });
  const [msg, setMsg] = useState<string | null>(null);

  async function uploadAdImage(file: File) {
    const fd = new FormData();
    fd.append('bucket', 'ads');
    fd.append('file', file);
    const res = await apiFetch<{ url: string }>('/api/admin/upload', { method: 'POST', token, body: fd });
    setAdForm((f) => ({ ...f, image_url: res.url }));
  }

  return (
    <div className="space-y-8">
      {msg && (
        <div className="p-3 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium">
          {msg}
        </div>
      )}

      {/* NOTIFICATIONS SECTION */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const res = await apiFetch<{ recipientCount: number }>('/api/admin/notifications', {
              method: 'POST',
              token,
              body: JSON.stringify(notifForm),
            });
            setNotifForm({ ...notifForm, title: '', message: '' });
            await onReload();
            setMsg(`Notification dispatched to ${res.recipientCount} student(s).`);
          }}
          className="lg:col-span-5 glass-surface rounded-2xl p-5 space-y-3"
        >
          <h2 className="text-sm font-bold flex items-center gap-2">
            <Send className="w-4 h-4" /> Send Student Notification
          </h2>
          <div>
            <label htmlFor="notif-scope" className="block text-xs font-medium mb-1">Audience Scope</label>
            <select
              id="notif-scope"
              value={notifForm.target_scope}
              onChange={(e) => setNotifForm((f) => ({ ...f, target_scope: e.target.value as typeof notifForm.target_scope }))}
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
            >
              <option value="all">All Registered Students</option>
              <option value="course">Specific Course</option>
              <option value="semester">Specific Semester</option>
              <option value="students">Selected Students</option>
            </select>
          </div>
          {notifForm.target_scope === 'course' && (
            <select
              value={notifForm.target_course_id}
              onChange={(e) => setNotifForm((f) => ({ ...f, target_course_id: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          )}
          {notifForm.target_scope === 'semester' && (
            <select
              value={notifForm.target_semester_id}
              onChange={(e) => setNotifForm((f) => ({ ...f, target_semester_id: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
            >
              {semesters.map((s) => (
                <option key={s.id} value={s.id}>{s.course_name} — {s.name}</option>
              ))}
            </select>
          )}
          {notifForm.target_scope === 'students' && (
            <div className="max-h-32 overflow-y-auto p-2 rounded-xl border border-slate-200 dark:border-slate-700 space-y-1 text-xs">
              {students.map((st) => (
                <label key={st.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={notifForm.student_ids.includes(st.id)}
                    onChange={(e) => {
                      setNotifForm((f) => ({
                        ...f,
                        student_ids: e.target.checked
                          ? [...f.student_ids, st.id]
                          : f.student_ids.filter((id) => id !== st.id),
                      }));
                    }}
                  />
                  <span>{st.full_name} ({st.email})</span>
                </label>
              ))}
            </div>
          )}
          <div>
            <label htmlFor="notif-title" className="block text-xs font-medium mb-1">Title</label>
            <input
              id="notif-title"
              required
              value={notifForm.title}
              onChange={(e) => setNotifForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="Mid-Term Exam Schedule Released"
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>
          <div>
            <label htmlFor="notif-msg" className="block text-xs font-medium mb-1">Message</label>
            <textarea
              id="notif-msg"
              required
              rows={3}
              value={notifForm.message}
              onChange={(e) => setNotifForm((f) => ({ ...f, message: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>
          <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold">
            Broadcast Notification
          </button>
        </form>

        <div className="lg:col-span-7 glass-surface rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold">Sent Announcements & Read Tracking</h3>
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
            {notifications.map((n) => (
              <div key={n.id} className="py-3 flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-500 font-mono-tabular">
                    Scope: {n.target_scope} · Delivered: {n.recipient_count ?? 0} · Read: {n.read_count ?? 0}
                  </div>
                  <div className="text-sm font-semibold">{n.title}</div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{n.message}</div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/admin/notifications/${n.id}`, { method: 'DELETE', token });
                    onReload();
                  }}
                  className="p-1.5 rounded-lg text-red-600 hover:bg-red-500/10"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ADVERTISEMENTS SECTION */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await apiFetch('/api/admin/advertisements', {
              method: 'POST',
              token,
              body: JSON.stringify(adForm),
            });
            setAdForm({ title: '', description: '', image_url: '', target_url: '', placement: 'dashboard_banner' });
            await onReload();
            setMsg('Advertisement saved.');
          }}
          className="lg:col-span-5 glass-surface rounded-2xl p-5 space-y-3"
        >
          <h2 className="text-sm font-bold">Add Controlled Advertisement</h2>
          <input
            required
            value={adForm.title}
            onChange={(e) => setAdForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="Notice / Scholarship Title"
            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
          />
          <textarea
            rows={2}
            value={adForm.description}
            onChange={(e) => setAdForm((f) => ({ ...f, description: e.target.value }))}
            placeholder="Brief non-intrusive description"
            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
          />
          <input
            value={adForm.target_url}
            onChange={(e) => setAdForm((f) => ({ ...f, target_url: e.target.value }))}
            placeholder="https://..."
            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
          />
          <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>{adForm.image_url ? 'Banner Image Uploaded' : 'Upload Ad Image'}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) uploadAdImage(f);
              }}
            />
          </label>
          <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold">
            Save Advertisement
          </button>
        </form>

        <div className="lg:col-span-7 glass-surface rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold">Configured Advertisements</h3>
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
            {advertisements.map((ad) => (
              <div key={ad.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-500">
                    {ad.placement} · {ad.is_enabled ? 'Enabled' : 'Disabled'}
                  </div>
                  <div className="text-sm font-semibold">{ad.title}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/advertisements/${ad.id}`, {
                        method: 'PATCH',
                        token,
                        body: JSON.stringify({ is_enabled: !ad.is_enabled }),
                      });
                      onReload();
                    }}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                  >
                    {ad.is_enabled ? 'Disable' : 'Enable'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/advertisements/${ad.id}`, { method: 'DELETE', token });
                      onReload();
                    }}
                    className="p-1.5 rounded-lg text-red-600 hover:bg-red-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AdminCustomizationAndSystemPanel({
  token,
  settings,
  navigationItems,
  onReload,
}: {
  token: string;
  settings: SiteSettings;
  navigationItems: NavigationItem[];
  onReload: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<SiteSettings>(settings);
  const [newNavLabel, setNewNavLabel] = useState('');
  const [newNavRoute, setNewNavRoute] = useState('dashboard');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const [activityLogs, setActivityLogs] = useState<AdminActivityLog[]>([]);
  const [roles, setRoles] = useState<Array<{ id: string; full_name: string; email: string; role: string }>>([]);
  const [newAdmin, setNewAdmin] = useState({ full_name: '', email: '', password: '', role: 'content_editor' });
  const [pwChange, setPwChange] = useState({ current_password: '', new_password: '' });

  React.useEffect(() => {
    setDraft(settings);
  }, [settings]);

  React.useEffect(() => {
    apiFetch<{ logs: AdminActivityLog[] }>('/api/admin/system-status', { token })
      .then((res) => setActivityLogs(res.logs || []))
      .catch(() => {});
    apiFetch<{ roles: typeof roles }>('/api/admin/roles', { token }).then((r) => setRoles(r.roles)).catch(() => {});
  }, [token]);

  async function saveCustomization(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(null);
    try {
      await apiFetch('/api/admin/site-settings', {
        method: 'PUT',
        token,
        body: JSON.stringify(draft),
      });
      await onReload();
      setSavedNotice('All branding, theme, feature, and website settings synced live to the Student Website.');
    } catch (err) {
      setSavedNotice(err instanceof ApiError ? err.message : 'Failed to update settings.');
    } finally {
      setSaving(false);
    }
  }

  async function uploadBrandingAsset(field: 'logo_url' | 'favicon_url' | 'banner_image_url', file: File) {
    const fd = new FormData();
    fd.append('bucket', 'branding');
    fd.append('file', file);
    const res = await apiFetch<{ url: string }>('/api/admin/upload', { method: 'POST', token, body: fd });
    setDraft((d) => ({ ...d, [field]: res.url }));
  }

  async function downloadBackup() {
    const dump = await apiFetch<unknown>('/api/admin/backup/export', { token });
    const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vishwasity-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-8">
      {savedNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* WEBSITE CUSTOMIZATION STUDIO */}
      <form onSubmit={saveCustomization} className="glass-surface rounded-2xl p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Complete Website Customization</h2>
            <p className="text-xs text-slate-500">
              Changes made here automatically update the Student Website in real time without code edits.
            </p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap"
          >
            {saving ? 'Applying...' : 'Publish Changes to Student Website'}
          </button>
        </div>

        {/* Branding */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Branding & Hero Copy</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="set-name" className="block text-xs font-medium mb-1">Website Name</label>
              <input
                id="set-name"
                value={draft.website_name}
                onChange={(e) => setDraft({ ...draft, website_name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
            <div>
              <label htmlFor="set-tagline" className="block text-xs font-medium mb-1">Tagline</label>
              <input
                id="set-tagline"
                value={draft.tagline}
                onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
            <div>
              <label htmlFor="set-hero" className="block text-xs font-medium mb-1">Hero Title</label>
              <input
                id="set-hero"
                value={draft.hero_title}
                onChange={(e) => setDraft({ ...draft, hero_title: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
            <div>
              <label htmlFor="set-desc" className="block text-xs font-medium mb-1">Website Description</label>
              <input
                id="set-desc"
                value={draft.website_description}
                onChange={(e) => setDraft({ ...draft, website_description: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{draft.logo_url ? 'Custom Logo Set' : 'Upload Logo'}</span>
              <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && uploadBrandingAsset('logo_url', e.target.files[0])} />
            </label>
            <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{draft.favicon_url ? 'Favicon Set' : 'Upload Favicon'}</span>
              <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && uploadBrandingAsset('favicon_url', e.target.files[0])} />
            </label>
            <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{draft.banner_image_url ? 'Hero Banner Set' : 'Upload Hero Banner'}</span>
              <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && uploadBrandingAsset('banner_image_url', e.target.files[0])} />
            </label>
          </div>
        </div>

        {/* Appearance & Theme */}
        <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Appearance, Colors & Typography</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label htmlFor="col-pri" className="block text-xs font-medium mb-1">Primary Colour</label>
              <input id="col-pri" type="color" value={draft.primary_color} onChange={(e) => setDraft({ ...draft, primary_color: e.target.value })} className="h-10 w-full rounded-xl cursor-pointer" />
            </div>
            <div>
              <label htmlFor="col-sec" className="block text-xs font-medium mb-1">Secondary Colour</label>
              <input id="col-sec" type="color" value={draft.secondary_color} onChange={(e) => setDraft({ ...draft, secondary_color: e.target.value })} className="h-10 w-full rounded-xl cursor-pointer" />
            </div>
            <div>
              <label htmlFor="col-acc" className="block text-xs font-medium mb-1">Accent Colour</label>
              <input id="col-acc" type="color" value={draft.accent_color} onChange={(e) => setDraft({ ...draft, accent_color: e.target.value })} className="h-10 w-full rounded-xl cursor-pointer" />
            </div>
            <div>
              <label htmlFor="col-bg" className="block text-xs font-medium mb-1">Canvas Background</label>
              <input id="col-bg" type="color" value={draft.background_color} onChange={(e) => setDraft({ ...draft, background_color: e.target.value })} className="h-10 w-full rounded-xl cursor-pointer" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label htmlFor="set-mode" className="block text-xs font-medium mb-1">Theme Mode</label>
              <select
                id="set-mode"
                value={draft.theme_mode}
                onChange={(e) => setDraft({ ...draft, theme_mode: e.target.value as 'light' | 'dark' })}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
              >
                <option value="light">Light Mode</option>
                <option value="dark">Dark Mode</option>
              </select>
            </div>
            <div>
              <label htmlFor="set-font" className="block text-xs font-medium mb-1">Typography</label>
              <select
                id="set-font"
                value={draft.typography_font}
                onChange={(e) => setDraft({ ...draft, typography_font: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
              >
                <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                <option value="DM Sans">DM Sans</option>
                <option value="Outfit">Outfit</option>
              </select>
            </div>
            <div>
              <label htmlFor="set-card" className="block text-xs font-medium mb-1">Card Appearance</label>
              <select
                id="set-card"
                value={draft.card_appearance}
                onChange={(e) => setDraft({ ...draft, card_appearance: e.target.value as SiteSettings['card_appearance'] })}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
              >
                <option value="liquid_glass">Liquid Glass</option>
                <option value="solid_clean">Solid Clean</option>
                <option value="bordered">Minimal Bordered</option>
              </select>
            </div>
            <div>
              <label htmlFor="set-rad" className="block text-xs font-medium mb-1">Border Radius</label>
              <select
                id="set-rad"
                value={draft.border_radius}
                onChange={(e) => setDraft({ ...draft, border_radius: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
              >
                <option value="10px">10px (Crisp)</option>
                <option value="16px">16px (Liquid Glass)</option>
                <option value="22px">22px (Soft Pill-Free)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Homepage Banner & Feature Toggles */}
        <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Homepage Banner & Module Toggles</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={draft.banner_enabled}
                onChange={(e) => setDraft({ ...draft, banner_enabled: e.target.checked })}
              />
              Enable Top Announcement Banner
            </label>
            <input
              value={draft.banner_text}
              onChange={(e) => setDraft({ ...draft, banner_text: e.target.value })}
              placeholder="Announcement banner message"
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-xs">
            {[
              { key: 'feature_search', label: 'Enable Search' },
              { key: 'feature_notes', label: 'Enable Notes' },
              { key: 'feature_important_questions', label: 'Enable Important Qs' },
              { key: 'feature_pyq', label: 'Enable Past Papers' },
              { key: 'feature_mock_tests', label: 'Enable Mock Tests' },
              { key: 'feature_bookmarks', label: 'Enable Bookmarks' },
              { key: 'feature_ads', label: 'Enable Advertisements' },
            ].map((item) => (
              <label key={item.key} className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
                <input
                  type="checkbox"
                  checked={Boolean(draft[item.key as keyof SiteSettings])}
                  onChange={(e) => setDraft({ ...draft, [item.key]: e.target.checked })}
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Website Access, Maintenance & Footer */}
        <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Access Control, Maintenance & Footer</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <label className="flex items-center gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
              <input
                type="checkbox"
                checked={draft.registration_open}
                onChange={(e) => setDraft({ ...draft, registration_open: e.target.checked })}
              />
              <span>Registration Open</span>
            </label>
            <label className="flex items-center gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
              <input
                type="checkbox"
                checked={draft.require_student_approval}
                onChange={(e) => setDraft({ ...draft, require_student_approval: e.target.checked })}
              />
              <span>Require Student Approval</span>
            </label>
            <label className="flex items-center gap-2 p-3 rounded-xl border border-amber-500/40 bg-amber-500/5">
              <input
                type="checkbox"
                checked={draft.maintenance_mode}
                onChange={(e) => setDraft({ ...draft, maintenance_mode: e.target.checked })}
              />
              <span className="font-semibold text-amber-700 dark:text-amber-300">Maintenance Mode</span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              value={draft.maintenance_message}
              onChange={(e) => setDraft({ ...draft, maintenance_message: e.target.value })}
              placeholder="Maintenance notice"
              className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
            />
            <input
              value={draft.contact_email}
              onChange={(e) => setDraft({ ...draft, contact_email: e.target.value })}
              placeholder="Contact email"
              className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
            />
            <input
              value={draft.footer_text}
              onChange={(e) => setDraft({ ...draft, footer_text: e.target.value })}
              placeholder="Footer copyright"
              className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
            />
          </div>

          {/* Homepage Section Order & Custom Registration Fields */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3">
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-xs font-semibold">Homepage Sections Order</div>
              <div className="space-y-1.5">
                {(draft.homepage_sections || []).map((sec, idx) => (
                  <div key={sec} className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-slate-100/70 dark:bg-slate-800/60">
                    <span className="capitalize">{sec.replace('_', ' ')}</span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => {
                          const next = [...draft.homepage_sections];
                          [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                          setDraft({ ...draft, homepage_sections: next });
                        }}
                        className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-30"
                      >
                        Up
                      </button>
                      <button
                        type="button"
                        disabled={idx === draft.homepage_sections.length - 1}
                        onClick={() => {
                          const next = [...draft.homepage_sections];
                          [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                          setDraft({ ...draft, homepage_sections: next });
                        }}
                        className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-30"
                      >
                        Down
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Footer & Social Links</span>
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      social_links: [...(draft.social_links || []), { label: 'Portal Link', url: 'https://vishwasity.edu' }],
                    })
                  }
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400"
                >
                  + Add Link
                </button>
              </div>
              <div className="space-y-2">
                {(draft.social_links || []).map((link, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                    <input
                      value={link.label}
                      onChange={(e) => {
                        const copy = [...draft.social_links];
                        copy[idx] = { ...copy[idx], label: e.target.value };
                        setDraft({ ...draft, social_links: copy });
                      }}
                      placeholder="Label"
                      className="col-span-4 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                    />
                    <input
                      value={link.url}
                      onChange={(e) => {
                        const copy = [...draft.social_links];
                        copy[idx] = { ...copy[idx], url: e.target.value };
                        setDraft({ ...draft, social_links: copy });
                      }}
                      placeholder="https://..."
                      className="col-span-7 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          social_links: draft.social_links.filter((_, i) => i !== idx),
                        })
                      }
                      className="col-span-1 text-red-600 text-xs font-bold"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </form>

      {/* NAVIGATION MANAGEMENT */}
      <div className="glass-surface rounded-2xl p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">Student Navigation Manager</h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await apiFetch('/api/admin/navigation-items', {
              method: 'POST',
              token,
              body: JSON.stringify({
                label: newNavLabel,
                route_key: newNavRoute,
                sort_order: navigationItems.length + 1,
                is_enabled: true,
              }),
            });
            setNewNavLabel('');
            onReload();
          }}
          className="flex flex-wrap gap-2"
        >
          <input
            required
            value={newNavLabel}
            onChange={(e) => setNewNavLabel(e.target.value)}
            placeholder="Nav Label (e.g. Study Hub)"
            className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
          />
          <select
            value={newNavRoute}
            onChange={(e) => setNewNavRoute(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
          >
            <option value="dashboard">dashboard</option>
            <option value="subjects">subjects</option>
            <option value="mock-tests">mock-tests</option>
            <option value="bookmarks">bookmarks</option>
            <option value="profile">profile</option>
          </select>
          <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold inline-flex items-center gap-1">
            <Plus className="w-3.5 h-3.5" /> Add Menu Item
          </button>
        </form>

        <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
          {navigationItems.map((nav) => (
            <div key={nav.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
              <div>
                <span className="font-semibold">{nav.label}</span>
                <span className="text-slate-500 ml-2 font-mono-tabular">/{nav.route_key}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/admin/navigation-items/${nav.id}`, {
                      method: 'PATCH',
                      token,
                      body: JSON.stringify({ is_enabled: !nav.is_enabled }),
                    });
                    onReload();
                  }}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold"
                >
                  {nav.is_enabled ? 'Enabled' : 'Disabled'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/admin/navigation-items/${nav.id}`, { method: 'DELETE', token });
                    onReload();
                  }}
                  className="p-1 text-red-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ADMIN ROLES, PASSWORD, SYSTEM STATUS & BACKUP */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-surface rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Shield className="w-4 h-4" /> Administrator Roles & Security
          </h2>
          <div className="space-y-2">
            {roles.map((r) => (
              <div key={r.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                <div>
                  <div className="font-semibold">{r.full_name} ({r.role})</div>
                  <div className="text-slate-500">{r.email}</div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/admin/roles/${r.id}`, { method: 'DELETE', token });
                    const upd = await apiFetch<{ roles: typeof roles }>('/api/admin/roles', { token });
                    setRoles(upd.roles);
                  }}
                  className="text-red-600 hover:underline"
                >
                  Revoke
                </button>
              </div>
            ))}
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiFetch('/api/admin/roles', { method: 'POST', token, body: JSON.stringify(newAdmin) });
                setNewAdmin({ full_name: '', email: '', password: '', role: 'content_editor' });
                const upd = await apiFetch<{ roles: typeof roles }>('/api/admin/roles', { token });
                setRoles(upd.roles);
                setSavedNotice('Administrator role assigned.');
              } catch (err) {
                setSavedNotice(err instanceof ApiError ? err.message : 'Unable to add admin.');
              }
            }}
            className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800"
          >
            <div className="text-xs font-semibold">Add Administrator</div>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="Name"
                value={newAdmin.full_name}
                onChange={(e) => setNewAdmin({ ...newAdmin, full_name: e.target.value })}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
              />
              <input
                required
                type="email"
                placeholder="Email"
                value={newAdmin.email}
                onChange={(e) => setNewAdmin({ ...newAdmin, email: e.target.value })}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                type="password"
                minLength={8}
                placeholder="Password (8+ chars)"
                value={newAdmin.password}
                onChange={(e) => setNewAdmin({ ...newAdmin, password: e.target.value })}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
              />
              <select
                value={newAdmin.role}
                onChange={(e) => setNewAdmin({ ...newAdmin, role: e.target.value })}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
              >
                <option value="academic_admin">academic_admin</option>
                <option value="content_editor">content_editor</option>
                <option value="moderator">moderator</option>
                <option value="super_admin">super_admin</option>
              </select>
            </div>
            <button type="submit" className="px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold">
              Grant Admin Access
            </button>
          </form>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch('/api/admin/change-password', { method: 'POST', token, body: JSON.stringify(pwChange) });
              setPwChange({ current_password: '', new_password: '' });
              setSavedNotice('Admin password updated.');
            }}
            className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800"
          >
            <div className="text-xs font-semibold">Change Your Admin Password</div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="password"
                required
                placeholder="Current password"
                value={pwChange.current_password}
                onChange={(e) => setPwChange({ ...pwChange, current_password: e.target.value })}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
              />
              <input
                type="password"
                required
                minLength={8}
                placeholder="New password"
                value={pwChange.new_password}
                onChange={(e) => setPwChange({ ...pwChange, new_password: e.target.value })}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
              />
            </div>
            <button type="submit" className="px-3.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold">
              Update Password
            </button>
          </form>
        </div>

        <div className="glass-surface rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold flex items-center gap-2">
              <History className="w-4 h-4" /> Activity Audit & Backup
            </h2>
            <button
              type="button"
              onClick={downloadBackup}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5" /> Backup JSON
            </button>
          </div>

          <div className="text-xs">
            <div className="font-semibold mb-2">Recent Admin Activity Logs</div>
            {activityLogs.length === 0 ? (
              <p className="text-slate-500 py-3">No recent administrator activity recorded.</p>
            ) : (
              <div className="max-h-80 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-800">
                {activityLogs.map((log) => (
                  <div key={log.id} className="py-2">
                    <span className="font-semibold">{log.action}</span> {log.entity_type} — {log.details}
                    <div className="text-[11px] text-slate-400 font-mono-tabular">
                      {log.admin_email} · {new Date(log.created_at).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
