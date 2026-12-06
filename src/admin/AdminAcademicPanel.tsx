import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Edit2, Plus, Trash2, Eye, EyeOff } from 'lucide-react';
import { apiFetch, ApiError } from '../services/api';
import type { Chapter, Course, Semester, Subject } from '../types/vishwasity';
import { ConfirmDialog } from '../components/SharedUi';

export function AdminAcademicPanel({
  token,
  courses,
  semesters,
  subjects,
  chapters,
  onReload,
}: {
  token: string;
  courses: Course[];
  semesters: Semester[];
  subjects: Subject[];
  chapters: Chapter[];
  onReload: () => Promise<void>;
}) {
  const [subTab, setSubTab] = useState<'courses' | 'semesters' | 'subjects' | 'chapters'>('courses');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ type: string; id: string; label: string } | null>(null);

  // Course Form
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [courseForm, setCourseForm] = useState({ name: '', code: '', description: '', image_url: '' });

  // Semester Form
  const [semForm, setSemForm] = useState({ course_id: courses[0]?.id || '', name: '', semester_number: 7 });

  // Subject Form
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [subForm, setSubForm] = useState({
    course_id: courses[0]?.id || '',
    semester_id: '',
    name: '',
    code: '',
    description: '',
    credits: 4,
  });

  // Chapter Form
  const [chapterSubjectId, setChapterSubjectId] = useState(subjects[0]?.id || '');
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [chapterForm, setChapterForm] = useState({ title: '', unit_number: 1, description: '' });

  const filteredSemestersForSubject = semesters.filter((s) => s.course_id === (subForm.course_id || courses[0]?.id));
  const filteredChapters = chapters.filter((c) => c.subject_id === (chapterSubjectId || subjects[0]?.id));

  async function saveCourse(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      if (editingCourseId) {
        await apiFetch(`/api/admin/courses/${editingCourseId}`, {
          method: 'PATCH',
          token,
          body: JSON.stringify(courseForm),
        });
        setEditingCourseId(null);
      } else {
        await apiFetch('/api/admin/courses', {
          method: 'POST',
          token,
          body: JSON.stringify(courseForm),
        });
      }
      setCourseForm({ name: '', code: '', description: '', image_url: '' });
      await onReload();
      setFeedback({ type: 'ok', text: 'Course saved and synced to Student Website.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof ApiError ? err.message : 'Failed to save course.' });
    }
  }

  async function saveSemester(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch('/api/admin/semesters', {
        method: 'POST',
        token,
        body: JSON.stringify({
          course_id: semForm.course_id || courses[0]?.id,
          name: semForm.name || `Semester ${semForm.semester_number}`,
          semester_number: Number(semForm.semester_number),
        }),
      });
      setSemForm((prev) => ({ ...prev, name: '', semester_number: prev.semester_number + 1 }));
      await onReload();
      setFeedback({ type: 'ok', text: 'Semester added.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof ApiError ? err.message : 'Failed to add semester.' });
    }
  }

  async function saveSubject(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const targetCourseId = subForm.course_id || courses[0]?.id;
    const targetSemId = subForm.semester_id || filteredSemestersForSubject[0]?.id;
    try {
      if (editingSubjectId) {
        await apiFetch(`/api/admin/subjects/${editingSubjectId}`, {
          method: 'PATCH',
          token,
          body: JSON.stringify({ ...subForm, course_id: targetCourseId, semester_id: targetSemId }),
        });
        setEditingSubjectId(null);
      } else {
        await apiFetch('/api/admin/subjects', {
          method: 'POST',
          token,
          body: JSON.stringify({ ...subForm, course_id: targetCourseId, semester_id: targetSemId }),
        });
      }
      setSubForm({ course_id: targetCourseId, semester_id: targetSemId, name: '', code: '', description: '', credits: 4 });
      await onReload();
      setFeedback({ type: 'ok', text: 'Subject saved and synced.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof ApiError ? err.message : 'Failed to save subject.' });
    }
  }

  async function saveChapter(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const targetSubId = chapterSubjectId || subjects[0]?.id;
    try {
      if (editingChapterId) {
        await apiFetch(`/api/admin/chapters/${editingChapterId}`, {
          method: 'PATCH',
          token,
          body: JSON.stringify(chapterForm),
        });
        setEditingChapterId(null);
      } else {
        await apiFetch('/api/admin/chapters', {
          method: 'POST',
          token,
          body: JSON.stringify({ ...chapterForm, subject_id: targetSubId }),
        });
      }
      setChapterForm({ title: '', unit_number: filteredChapters.length + 2, description: '' });
      await onReload();
      setFeedback({ type: 'ok', text: 'Chapter saved.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof ApiError ? err.message : 'Failed to save chapter.' });
    }
  }

  async function moveChapter(idx: number, dir: -1 | 1) {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= filteredChapters.length) return;
    const copy = [...filteredChapters];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    await apiFetch('/api/admin/chapters/reorder', {
      method: 'POST',
      token,
      body: JSON.stringify({ ordered_ids: copy.map((c) => c.id) }),
    });
    await onReload();
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    const endpointMap: Record<string, string> = {
      course: `/api/admin/courses/${deleteTarget.id}`,
      semester: `/api/admin/semesters/${deleteTarget.id}`,
      subject: `/api/admin/subjects/${deleteTarget.id}`,
      chapter: `/api/admin/chapters/${deleteTarget.id}`,
    };
    await apiFetch(endpointMap[deleteTarget.type], { method: 'DELETE', token });
    setDeleteTarget(null);
    await onReload();
    setFeedback({ type: 'ok', text: `${deleteTarget.label} deleted.` });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
          {(['courses', 'semesters', 'subjects', 'chapters'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setSubTab(t)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg capitalize whitespace-nowrap ${
                subTab === t
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl text-xs font-medium ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'bg-red-500/10 text-red-700 dark:text-red-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* COURSES */}
      {subTab === 'courses' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={saveCourse} className="lg:col-span-4 glass-surface rounded-2xl p-5 space-y-3 h-fit">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {editingCourseId ? 'Edit Course' : 'Add New Course'}
            </h2>
            <div>
              <label htmlFor="c-name" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Course Name
              </label>
              <input
                id="c-name"
                required
                value={courseForm.name}
                onChange={(e) => setCourseForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="B.Sc Data Science"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
            <div>
              <label htmlFor="c-code" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Course Code
              </label>
              <input
                id="c-code"
                required
                value={courseForm.code}
                onChange={(e) => setCourseForm((f) => ({ ...f, code: e.target.value }))}
                placeholder="BSC-DS"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="c-desc" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Description
              </label>
              <textarea
                id="c-desc"
                rows={3}
                value={courseForm.description}
                onChange={(e) => setCourseForm((f) => ({ ...f, description: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
            <div className="flex items-center gap-2">
              <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold inline-flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5" /> {editingCourseId ? 'Save Changes' : 'Add Course'}
              </button>
              {editingCourseId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCourseId(null);
                    setCourseForm({ name: '', code: '', description: '', image_url: '' });
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-8 glass-surface rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <tr>
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">Course Name</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                  {courses.map((c) => (
                    <tr key={c.id}>
                      <td className="py-3 px-4 font-mono-tabular font-semibold text-xs">{c.code}</td>
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">{c.name}</td>
                      <td className="py-3 px-4 text-xs">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/courses/${c.id}`, {
                              method: 'PATCH',
                              token,
                              body: JSON.stringify({ is_active: !c.is_active }),
                            });
                            onReload();
                          }}
                          className={`font-semibold ${c.is_active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}
                        >
                          {c.is_active ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right space-x-2">
                        <button
                          type="button"
                          aria-label={`Edit ${c.name}`}
                          onClick={() => {
                            setEditingCourseId(c.id);
                            setCourseForm({
                              name: c.name,
                              code: c.code,
                              description: c.description,
                              image_url: c.image_url || '',
                            });
                          }}
                          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${c.name}`}
                          onClick={() => setDeleteTarget({ type: 'course', id: c.id, label: c.name })}
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-500/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SEMESTERS */}
      {subTab === 'semesters' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={saveSemester} className="lg:col-span-4 glass-surface rounded-2xl p-5 space-y-3 h-fit">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Add Semester</h2>
            <div>
              <label htmlFor="sem-course" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Course
              </label>
              <select
                id="sem-course"
                value={semForm.course_id || courses[0]?.id || ''}
                onChange={(e) => setSemForm((f) => ({ ...f, course_id: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="sem-num" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Semester Number
              </label>
              <input
                id="sem-num"
                type="number"
                min={1}
                required
                value={semForm.semester_number}
                onChange={(e) => setSemForm((f) => ({ ...f, semester_number: Number(e.target.value) }))}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="sem-name" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Display Label
              </label>
              <input
                id="sem-name"
                value={semForm.name}
                onChange={(e) => setSemForm((f) => ({ ...f, name: e.target.value }))}
                placeholder={`Semester ${semForm.semester_number}`}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold">
              Add Semester
            </button>
          </form>

          <div className="lg:col-span-8 glass-surface rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <tr>
                    <th className="py-3 px-4">Course</th>
                    <th className="py-3 px-4">Semester</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                  {semesters.map((s) => (
                    <tr key={s.id}>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">{s.course_name}</td>
                      <td className="py-3 px-4 font-medium">{s.name}</td>
                      <td className="py-3 px-4 text-xs">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/semesters/${s.id}`, {
                              method: 'PATCH',
                              token,
                              body: JSON.stringify({ is_active: !s.is_active }),
                            });
                            onReload();
                          }}
                          className={`font-semibold ${s.is_active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}
                        >
                          {s.is_active ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          aria-label={`Delete ${s.name}`}
                          onClick={() => setDeleteTarget({ type: 'semester', id: s.id, label: `${s.course_name} ${s.name}` })}
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-500/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUBJECTS */}
      {subTab === 'subjects' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={saveSubject} className="lg:col-span-4 glass-surface rounded-2xl p-5 space-y-3 h-fit">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {editingSubjectId ? 'Edit Subject' : 'Add Subject'}
            </h2>
            <div>
              <label htmlFor="sub-course" className="block text-xs font-medium mb-1">Course</label>
              <select
                id="sub-course"
                value={subForm.course_id || courses[0]?.id || ''}
                onChange={(e) => setSubForm((f) => ({ ...f, course_id: e.target.value, semester_id: '' }))}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="sub-sem" className="block text-xs font-medium mb-1">Semester</label>
              <select
                id="sub-sem"
                value={subForm.semester_id || filteredSemestersForSubject[0]?.id || ''}
                onChange={(e) => setSubForm((f) => ({ ...f, semester_id: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              >
                {filteredSemestersForSubject.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="sub-code" className="block text-xs font-medium mb-1">Code</label>
                <input
                  id="sub-code"
                  required
                  value={subForm.code}
                  onChange={(e) => setSubForm((f) => ({ ...f, code: e.target.value }))}
                  placeholder="CS305"
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="sub-credits" className="block text-xs font-medium mb-1">Credits</label>
                <input
                  id="sub-credits"
                  type="number"
                  min={1}
                  value={subForm.credits}
                  onChange={(e) => setSubForm((f) => ({ ...f, credits: Number(e.target.value) }))}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono-tabular"
                />
              </div>
            </div>
            <div>
              <label htmlFor="sub-name" className="block text-xs font-medium mb-1">Subject Name</label>
              <input
                id="sub-name"
                required
                value={subForm.name}
                onChange={(e) => setSubForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Computer Networks"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
            <div>
              <label htmlFor="sub-desc" className="block text-xs font-medium mb-1">Description</label>
              <textarea
                id="sub-desc"
                rows={2}
                value={subForm.description}
                onChange={(e) => setSubForm((f) => ({ ...f, description: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
            <div className="flex items-center gap-2">
              <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold">
                {editingSubjectId ? 'Save Subject' : 'Add Subject'}
              </button>
              {editingSubjectId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingSubjectId(null);
                    setSubForm({ course_id: courses[0]?.id || '', semester_id: '', name: '', code: '', description: '', credits: 4 });
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-8 glass-surface rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <tr>
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">Subject</th>
                    <th className="py-3 px-4">Course & Sem</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                  {subjects.map((sub) => (
                    <tr key={sub.id}>
                      <td className="py-3 px-4 font-mono-tabular text-xs font-semibold">{sub.code}</td>
                      <td className="py-3 px-4 font-medium">{sub.name}</td>
                      <td className="py-3 px-4 text-xs text-slate-500">{sub.course_name} · {sub.semester_name}</td>
                      <td className="py-3 px-4 text-xs">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/subjects/${sub.id}`, {
                              method: 'PATCH',
                              token,
                              body: JSON.stringify({ is_active: !sub.is_active }),
                            });
                            onReload();
                          }}
                          className={`font-semibold ${sub.is_active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}
                        >
                          {sub.is_active ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right space-x-2">
                        <button
                          type="button"
                          aria-label={`Edit ${sub.name}`}
                          onClick={() => {
                            setEditingSubjectId(sub.id);
                            setSubForm({
                              course_id: sub.course_id,
                              semester_id: sub.semester_id,
                              name: sub.name,
                              code: sub.code,
                              description: sub.description,
                              credits: sub.credits,
                            });
                          }}
                          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${sub.name}`}
                          onClick={() => setDeleteTarget({ type: 'subject', id: sub.id, label: sub.name })}
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-500/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* CHAPTERS & UNITS */}
      {subTab === 'chapters' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={saveChapter} className="lg:col-span-4 glass-surface rounded-2xl p-5 space-y-3 h-fit">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {editingChapterId ? 'Edit Chapter / Unit' : 'Add Chapter / Unit'}
            </h2>
            <div>
              <label htmlFor="ch-sub" className="block text-xs font-medium mb-1">Subject</label>
              <select
                id="ch-sub"
                value={chapterSubjectId || subjects[0]?.id || ''}
                onChange={(e) => setChapterSubjectId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ch-unit" className="block text-xs font-medium mb-1">Unit Number</label>
              <input
                id="ch-unit"
                type="number"
                min={1}
                required
                value={chapterForm.unit_number}
                onChange={(e) => setChapterForm((f) => ({ ...f, unit_number: Number(e.target.value) }))}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="ch-title" className="block text-xs font-medium mb-1">Chapter Title</label>
              <input
                id="ch-title"
                required
                value={chapterForm.title}
                onChange={(e) => setChapterForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Unit 4: Dynamic Programming"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold">
              {editingChapterId ? 'Save Chapter' : 'Add Chapter'}
            </button>
          </form>

          <div className="lg:col-span-8 glass-surface rounded-2xl p-5 space-y-2">
            <h3 className="text-sm font-bold mb-3">Units Order & Visibility</h3>
            {filteredChapters.length === 0 ? (
              <p className="text-sm text-slate-500">No chapters added for this subject yet.</p>
            ) : (
              filteredChapters.map((ch, idx) => (
                <div
                  key={ch.id}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-semibold">{ch.title}</div>
                    <div className="text-xs text-slate-500">Unit {ch.unit_number} · {ch.is_visible ? 'Visible' : 'Hidden'}</div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" aria-label={`Move ${ch.title} up`} onClick={() => moveChapter(idx, -1)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" aria-label={`Move ${ch.title} down`} onClick={() => moveChapter(idx, 1)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Toggle visibility for ${ch.title}`}
                      onClick={async () => {
                        await apiFetch(`/api/admin/chapters/${ch.id}`, {
                          method: 'PATCH',
                          token,
                          body: JSON.stringify({ is_visible: !ch.is_visible }),
                        });
                        onReload();
                      }}
                      className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {ch.is_visible ? <Eye className="w-3.5 h-3.5 text-emerald-600" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
                    </button>
                    <button
                      type="button"
                      aria-label={`Edit ${ch.title}`}
                      onClick={() => {
                        setEditingChapterId(ch.id);
                        setChapterForm({ title: ch.title, unit_number: ch.unit_number, description: ch.description });
                      }}
                      className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${ch.title}`}
                      onClick={() => setDeleteTarget({ type: 'chapter', id: ch.id, label: ch.title })}
                      className="p-1.5 rounded-lg text-red-600 hover:bg-red-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Confirm Deletion"
        description={`Are you sure you want to delete "${deleteTarget?.label}"? Dependent content may also be removed.`}
        confirmLabel="Delete"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
