import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Edit2,
  Eye,
  FileUp,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch, ApiError } from '../services/api';
import type {
  Chapter,
  Course,
  ImportantQuestion,
  MockTest,
  MockTestQuestion,
  Note,
  QuestionPaper,
  Semester,
  Subject,
} from '../types/vishwasity';
import { ConfirmDialog } from '../components/SharedUi';

const SAMPLE_IQ_JSON = `[
  {
    "sec": "Section A (2M)",
    "items": [
      {
        "no": 1,
        "q": "Define asymptotic notation and list its three standard bounds.",
        "marks": 2,
        "ans": "Asymptotic notation describes algorithm runtime growth as input size tends to infinity using Big-O (upper), Omega (lower), and Theta (tight) bounds."
      }
    ]
  }
]`;

export function AdminContentPanel({
  token,
  courses,
  semesters,
  subjects,
  chapters,
  notes,
  importantQuestions,
  questionPapers,
  mockTests,
  onReload,
}: {
  token: string;
  courses: Course[];
  semesters: Semester[];
  subjects: Subject[];
  chapters: Chapter[];
  notes: Note[];
  importantQuestions: ImportantQuestion[];
  questionPapers: QuestionPaper[];
  mockTests: MockTest[];
  onReload: () => Promise<void>;
}) {
  const [subTab, setSubTab] = useState<'notes' | 'important_questions' | 'question_papers' | 'mock_tests'>('notes');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ url: string; label: string } | null>(null);

  // Shared selector cascade
  const defaultSub = subjects[0];
  const [noteForm, setNoteForm] = useState({
    id: '' as string,
    subject_id: defaultSub?.id || '',
    chapter_id: '',
    title: '',
    description: '',
    content_markdown: '',
    pdf_url: '',
    image_urls: [] as string[],
    is_published: true,
  });
  const [previewNote, setPreviewNote] = useState<Note | null>(null);

  const [iqForm, setIqForm] = useState({
    id: '',
    subject_id: defaultSub?.id || '',
    chapter_id: '',
    section_label: 'Section A (2M)',
    question_number: 1,
    question_text: '',
    answer_text: '',
    marks: 2,
    question_image_url: '',
    answer_image_url: '',
    is_published: true,
  });
  const [jsonImportText, setJsonImportText] = useState(SAMPLE_IQ_JSON);
  const [showJsonImport, setShowJsonImport] = useState(false);

  const [pyqForm, setPyqForm] = useState({
    subject_id: defaultSub?.id || '',
    title: '',
    exam_year: 2025,
    exam_session: 'Annual',
    pdf_url: '',
    is_published: true,
  });

  // Mock Test Builder
  const [testForm, setTestForm] = useState({
    subject_id: defaultSub?.id || '',
    chapter_id: '',
    title: '',
    description: '',
    duration_minutes: 30,
    passing_percentage: 40,
    is_published: false,
  });
  const [selectedTest, setSelectedTest] = useState<MockTest | null>(null);
  const [testQuestions, setTestQuestions] = useState<MockTestQuestion[]>([]);
  const [previewMode, setPreviewMode] = useState(false);
  const [mcqForm, setMcqForm] = useState({
    id: '',
    question_text: '',
    optionA: '',
    optionB: '',
    optionC: '',
    optionD: '',
    correct_option: 0,
    explanation: '',
    marks: 2,
  });

  function resolveSubjectMeta(subId: string) {
    const s = subjects.find((x) => x.id === subId) || subjects[0];
    return s
      ? { course_id: s.course_id, semester_id: s.semester_id, subject_id: s.id }
      : { course_id: courses[0]?.id || '', semester_id: semesters[0]?.id || '', subject_id: '' };
  }

  async function uploadAsset(file: File, bucket: string): Promise<string> {
    const fd = new FormData();
    fd.append('bucket', bucket);
    fd.append('file', file);
    const res = await apiFetch<{ url: string }>('/api/admin/upload', {
      method: 'POST',
      token,
      body: fd,
    });
    return res.url;
  }

  // NOTES ACTIONS
  async function saveNote(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const meta = resolveSubjectMeta(noteForm.subject_id);
    try {
      if (noteForm.id) {
        await apiFetch(`/api/admin/notes/${noteForm.id}`, {
          method: 'PATCH',
          token,
          body: JSON.stringify({ ...meta, ...noteForm }),
        });
      } else {
        await apiFetch('/api/admin/notes', {
          method: 'POST',
          token,
          body: JSON.stringify({ ...meta, ...noteForm }),
        });
      }
      setNoteForm({
        id: '',
        subject_id: meta.subject_id,
        chapter_id: '',
        title: '',
        description: '',
        content_markdown: '',
        pdf_url: '',
        image_urls: [],
        is_published: true,
      });
      await onReload();
      setFeedback({ type: 'ok', text: 'Note saved and synced.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof ApiError ? err.message : 'Failed to save note.' });
    }
  }

  // IMPORTANT QUESTIONS ACTIONS
  async function saveIq(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const meta = resolveSubjectMeta(iqForm.subject_id);
    try {
      if (iqForm.id) {
        await apiFetch(`/api/admin/important-questions/${iqForm.id}`, {
          method: 'PATCH',
          token,
          body: JSON.stringify({ ...meta, ...iqForm }),
        });
      } else {
        await apiFetch('/api/admin/important-questions', {
          method: 'POST',
          token,
          body: JSON.stringify({ ...meta, ...iqForm }),
        });
      }
      setIqForm({
        id: '',
        subject_id: meta.subject_id,
        chapter_id: '',
        section_label: 'Section A (2M)',
        question_number: 1,
        question_text: '',
        answer_text: '',
        marks: 2,
        question_image_url: '',
        answer_image_url: '',
        is_published: true,
      });
      await onReload();
      setFeedback({ type: 'ok', text: 'Important question saved.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof ApiError ? err.message : 'Failed to save question.' });
    }
  }

  async function importIqJson(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const meta = resolveSubjectMeta(iqForm.subject_id);
    try {
      const res = await apiFetch<{ importedCount: number }>('/api/admin/important-questions/import', {
        method: 'POST',
        token,
        body: JSON.stringify({
          ...meta,
          chapter_id: iqForm.chapter_id || null,
          is_published: true,
          json_data: jsonImportText,
        }),
      });
      await onReload();
      setShowJsonImport(false);
      setFeedback({ type: 'ok', text: `Imported and validated ${res.importedCount} questions.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof ApiError ? err.message : 'JSON validation failed.' });
    }
  }

  async function exportIqJson() {
    const data = await apiFetch<unknown>('/api/admin/important-questions/export', { token });
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vishwasity-important-questions.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  // QUESTION PAPERS ACTIONS
  async function savePyq(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const meta = resolveSubjectMeta(pyqForm.subject_id);
    try {
      await apiFetch('/api/admin/question-papers', {
        method: 'POST',
        token,
        body: JSON.stringify({ ...meta, ...pyqForm }),
      });
      setPyqForm({ subject_id: meta.subject_id, title: '', exam_year: 2025, exam_session: 'Annual', pdf_url: '', is_published: true });
      await onReload();
      setFeedback({ type: 'ok', text: 'Previous year paper uploaded.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof ApiError ? err.message : 'Failed to add paper.' });
    }
  }

  // MOCK TEST BUILDER ACTIONS
  async function loadTestQuestions(test: MockTest) {
    setSelectedTest(test);
    setPreviewMode(false);
    const res = await apiFetch<{ questions: MockTestQuestion[] }>(`/api/admin/mock-tests/${test.id}/questions`, { token });
    setTestQuestions(res.questions);
  }

  async function createMockTest(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const meta = resolveSubjectMeta(testForm.subject_id);
    try {
      await apiFetch('/api/admin/mock-tests', {
        method: 'POST',
        token,
        body: JSON.stringify({ ...meta, ...testForm }),
      });
      setTestForm({ ...testForm, title: '', description: '' });
      await onReload();
      setFeedback({ type: 'ok', text: 'Mock test created. Select it to add questions.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof ApiError ? err.message : 'Failed to create mock test.' });
    }
  }

  async function saveMcq(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTest) return;
    setFeedback(null);
    const payload = {
      question_text: mcqForm.question_text,
      options: [mcqForm.optionA, mcqForm.optionB, mcqForm.optionC, mcqForm.optionD],
      correct_option: Number(mcqForm.correct_option),
      explanation: mcqForm.explanation,
      marks: Number(mcqForm.marks),
    };
    try {
      if (mcqForm.id) {
        await apiFetch(`/api/admin/mock-tests/${selectedTest.id}/questions/${mcqForm.id}`, {
          method: 'PATCH',
          token,
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch(`/api/admin/mock-tests/${selectedTest.id}/questions`, {
          method: 'POST',
          token,
          body: JSON.stringify(payload),
        });
      }
      setMcqForm({ id: '', question_text: '', optionA: '', optionB: '', optionC: '', optionD: '', correct_option: 0, explanation: '', marks: 2 });
      await loadTestQuestions(selectedTest);
      await onReload();
      setFeedback({ type: 'ok', text: 'Question saved.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof ApiError ? err.message : 'Failed to save MCQ.' });
    }
  }

  async function moveMcq(idx: number, dir: -1 | 1) {
    if (!selectedTest) return;
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= testQuestions.length) return;
    const copy = [...testQuestions];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    await apiFetch(`/api/admin/mock-tests/${selectedTest.id}/reorder`, {
      method: 'POST',
      token,
      body: JSON.stringify({ ordered_ids: copy.map((q) => q.id) }),
    });
    await loadTestQuestions(selectedTest);
  }

  const noteChapters = useMemo(
    () => chapters.filter((c) => c.subject_id === (noteForm.subject_id || subjects[0]?.id)),
    [chapters, noteForm.subject_id, subjects]
  );

  const iqChapters = useMemo(
    () => chapters.filter((c) => c.subject_id === (iqForm.subject_id || subjects[0]?.id)),
    [chapters, iqForm.subject_id, subjects]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
          {[
            { key: 'notes', label: `Notes (${notes.length})` },
            { key: 'important_questions', label: `Important Questions (${importantQuestions.length})` },
            { key: 'question_papers', label: `Question Papers (${questionPapers.length})` },
            { key: 'mock_tests', label: `Mock Tests (${mockTests.length})` },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setSubTab(t.key as typeof subTab)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
                subTab === t.key
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.label}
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

      {/* NOTES TAB */}
      {subTab === 'notes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={saveNote} className="lg:col-span-5 glass-surface rounded-2xl p-5 space-y-3 h-fit">
            <h2 className="text-sm font-bold">{noteForm.id ? 'Edit Note' : 'Upload / Create Note'}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label htmlFor="n-sub" className="block text-xs font-medium mb-1">Subject</label>
                <select
                  id="n-sub"
                  value={noteForm.subject_id || subjects[0]?.id || ''}
                  onChange={(e) => setNoteForm((f) => ({ ...f, subject_id: e.target.value, chapter_id: '' }))}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="n-ch" className="block text-xs font-medium mb-1">Unit / Chapter</label>
                <select
                  id="n-ch"
                  value={noteForm.chapter_id}
                  onChange={(e) => setNoteForm((f) => ({ ...f, chapter_id: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                >
                  <option value="">General Subject Note</option>
                  {noteChapters.map((c) => (
                    <option key={c.id} value={c.id}>{c.title}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="n-title" className="block text-xs font-medium mb-1">Note Title</label>
              <input
                id="n-title"
                required
                value={noteForm.title}
                onChange={(e) => setNoteForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Graph Traversal & Shortest Path Notes"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>

            <div>
              <label htmlFor="n-desc" className="block text-xs font-medium mb-1">Short Description</label>
              <input
                id="n-desc"
                value={noteForm.description}
                onChange={(e) => setNoteForm((f) => ({ ...f, description: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>

            <div>
              <label htmlFor="n-md" className="block text-xs font-medium mb-1">Note Content</label>
              <textarea
                id="n-md"
                rows={4}
                value={noteForm.content_markdown}
                onChange={(e) => setNoteForm((f) => ({ ...f, content_markdown: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono-tabular"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs cursor-pointer hover:bg-slate-100/50 dark:hover:bg-slate-800/40">
                <Upload className="w-3.5 h-3.5" />
                <span>{noteForm.pdf_url ? 'PDF Uploaded' : 'Upload PDF'}</span>
                <input
                  type="file"
                  accept="application/pdf"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const url = await uploadAsset(file, 'materials');
                      setNoteForm((f) => ({ ...f, pdf_url: url }));
                    } catch (err) {
                      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Upload failed' });
                    }
                  }}
                />
              </label>

              <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs cursor-pointer hover:bg-slate-100/50 dark:hover:bg-slate-800/40">
                <Upload className="w-3.5 h-3.5" />
                <span>Attach Image ({noteForm.image_urls.length})</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const url = await uploadAsset(file, 'materials');
                      setNoteForm((f) => ({ ...f, image_urls: [...f.image_urls, url] }));
                    } catch (err) {
                      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Upload failed' });
                    }
                  }}
                />
              </label>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={noteForm.is_published}
                onChange={(e) => setNoteForm((f) => ({ ...f, is_published: e.target.checked }))}
              />
              Publish immediately on Student Website
            </label>

            <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold">
              {noteForm.id ? 'Update Note' : 'Save Note'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            <div className="glass-surface rounded-2xl overflow-hidden">
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {notes.map((n) => (
                  <div key={n.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-500">
                        {n.subject_name} · {n.chapter_title || 'General'} · {n.is_published ? 'Published' : 'Draft'}
                      </div>
                      <div className="text-sm font-semibold">{n.title}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewNote(n)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                      >
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/notes/${n.id}`, {
                            method: 'PATCH',
                            token,
                            body: JSON.stringify({ is_published: !n.is_published }),
                          });
                          onReload();
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                          n.is_published
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {n.is_published ? 'Unpublish' : 'Publish'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Edit ${n.title}`}
                        onClick={() =>
                          setNoteForm({
                            id: n.id,
                            subject_id: n.subject_id,
                            chapter_id: n.chapter_id || '',
                            title: n.title,
                            description: n.description,
                            content_markdown: n.content_markdown,
                            pdf_url: n.pdf_url || '',
                            image_urls: n.image_urls || [],
                            is_published: n.is_published,
                          })
                        }
                        className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${n.title}`}
                        onClick={() => setDeleteTarget({ url: `/api/admin/notes/${n.id}`, label: n.title })}
                        className="p-1.5 rounded-lg text-red-600 hover:bg-red-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {previewNote && (
              <div className="glass-surface rounded-2xl p-5">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-bold">Preview: {previewNote.title}</h3>
                  <button type="button" onClick={() => setPreviewNote(null)} className="text-xs underline">
                    Close
                  </button>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                  {previewNote.content_markdown || previewNote.description}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* IMPORTANT QUESTIONS TAB */}
      {subTab === 'important_questions' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowJsonImport((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <FileUp className="w-3.5 h-3.5" /> Import Structured JSON
              </button>
              <button
                type="button"
                onClick={exportIqJson}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" /> Export JSON
              </button>
            </div>
          </div>

          {showJsonImport && (
            <form onSubmit={importIqJson} className="glass-surface rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-bold">Bulk JSON Import (Schema Validated)</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="imp-sub" className="block text-xs font-medium mb-1">Target Subject</label>
                  <select
                    id="imp-sub"
                    value={iqForm.subject_id || subjects[0]?.id || ''}
                    onChange={(e) => setIqForm((f) => ({ ...f, subject_id: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="imp-ch" className="block text-xs font-medium mb-1">Target Unit (Optional)</label>
                  <select
                    id="imp-ch"
                    value={iqForm.chapter_id}
                    onChange={(e) => setIqForm((f) => ({ ...f, chapter_id: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                  >
                    <option value="">None</option>
                    {iqChapters.map((c) => (
                      <option key={c.id} value={c.id}>{c.title}</option>
                    ))}
                  </select>
                </div>
              </div>
              <textarea
                rows={7}
                value={jsonImportText}
                onChange={(e) => setJsonImportText(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono-tabular"
              />
              <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold">
                Validate & Import Questions
              </button>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form onSubmit={saveIq} className="lg:col-span-5 glass-surface rounded-2xl p-5 space-y-3 h-fit">
              <h2 className="text-sm font-bold">{iqForm.id ? 'Edit Question' : 'Add Important Question'}</h2>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="iq-sub" className="block text-xs font-medium mb-1">Subject</label>
                  <select
                    id="iq-sub"
                    value={iqForm.subject_id || subjects[0]?.id || ''}
                    onChange={(e) => setIqForm((f) => ({ ...f, subject_id: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="iq-marks" className="block text-xs font-medium mb-1">Marks</label>
                  <input
                    id="iq-marks"
                    type="number"
                    min={1}
                    value={iqForm.marks}
                    onChange={(e) => setIqForm((f) => ({ ...f, marks: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono-tabular"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="iq-sec" className="block text-xs font-medium mb-1">Section</label>
                  <input
                    id="iq-sec"
                    value={iqForm.section_label}
                    onChange={(e) => setIqForm((f) => ({ ...f, section_label: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="iq-ch" className="block text-xs font-medium mb-1">Unit</label>
                  <select
                    id="iq-ch"
                    value={iqForm.chapter_id}
                    onChange={(e) => setIqForm((f) => ({ ...f, chapter_id: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                  >
                    <option value="">General</option>
                    {iqChapters.map((c) => (
                      <option key={c.id} value={c.id}>{c.title}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="iq-q" className="block text-xs font-medium mb-1">Question</label>
                <textarea
                  id="iq-q"
                  required
                  rows={2}
                  value={iqForm.question_text}
                  onChange={(e) => setIqForm((f) => ({ ...f, question_text: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>
              <div>
                <label htmlFor="iq-a" className="block text-xs font-medium mb-1">Answer</label>
                <textarea
                  id="iq-a"
                  required
                  rows={3}
                  value={iqForm.answer_text}
                  onChange={(e) => setIqForm((f) => ({ ...f, answer_text: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{iqForm.question_image_url ? 'Q-Img Ready' : 'Question Image'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) setIqForm((p) => ({ ...p, question_image_url: '' }));
                      if (f) {
                        const url = await uploadAsset(f, 'materials');
                        setIqForm((p) => ({ ...p, question_image_url: url }));
                      }
                    }}
                  />
                </label>
                <label className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{iqForm.answer_image_url ? 'A-Img Ready' : 'Answer Image'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        const url = await uploadAsset(f, 'materials');
                        setIqForm((p) => ({ ...p, answer_image_url: url }));
                      }
                    }}
                  />
                </label>
              </div>
              <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold">
                Save Question
              </button>
            </form>

            <div className="lg:col-span-7 glass-surface rounded-2xl divide-y divide-slate-200/70 dark:divide-slate-800">
              {importantQuestions.map((q) => (
                <div key={q.id} className="p-4 flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs text-slate-500">
                      {q.subject_name} · {q.section_label} · <span className="font-mono-tabular font-semibold">{q.marks}M</span> · {q.is_published ? 'Published' : 'Draft'}
                    </div>
                    <div className="text-sm font-semibold mt-0.5">{q.question_text}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/important-questions/${q.id}`, {
                          method: 'PATCH',
                          token,
                          body: JSON.stringify({ is_published: !q.is_published }),
                        });
                        onReload();
                      }}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400"
                    >
                      {q.is_published ? 'Unpublish' : 'Publish'}
                    </button>
                    <button
                      type="button"
                      aria-label="Delete important question"
                      onClick={() => setDeleteTarget({ url: `/api/admin/important-questions/${q.id}`, label: q.question_text })}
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
      )}

      {/* QUESTION PAPERS TAB */}
      {subTab === 'question_papers' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={savePyq} className="lg:col-span-4 glass-surface rounded-2xl p-5 space-y-3 h-fit">
            <h2 className="text-sm font-bold">Upload Question Paper</h2>
            <div>
              <label htmlFor="pyq-sub" className="block text-xs font-medium mb-1">Subject</label>
              <select
                id="pyq-sub"
                value={pyqForm.subject_id || subjects[0]?.id || ''}
                onChange={(e) => setPyqForm((f) => ({ ...f, subject_id: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pyq-title" className="block text-xs font-medium mb-1">Paper Title</label>
              <input
                id="pyq-title"
                required
                value={pyqForm.title}
                onChange={(e) => setPyqForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="CS301 End-Sem Paper 2024"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="pyq-year" className="block text-xs font-medium mb-1">Exam Year</label>
                <input
                  id="pyq-year"
                  type="number"
                  required
                  value={pyqForm.exam_year}
                  onChange={(e) => setPyqForm((f) => ({ ...f, exam_year: Number(e.target.value) }))}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="pyq-sess" className="block text-xs font-medium mb-1">Session</label>
                <input
                  id="pyq-sess"
                  value={pyqForm.exam_session}
                  onChange={(e) => setPyqForm((f) => ({ ...f, exam_session: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{pyqForm.pdf_url ? 'Paper PDF Uploaded' : 'Upload Paper PDF'}</span>
              <input
                type="file"
                accept="application/pdf,image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    const url = await uploadAsset(file, 'papers');
                    setPyqForm((f) => ({ ...f, pdf_url: url }));
                  }
                }}
              />
            </label>
            <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold">
              Publish Paper
            </button>
          </form>

          <div className="lg:col-span-8 glass-surface rounded-2xl divide-y divide-slate-200/70 dark:divide-slate-800">
            {questionPapers.map((p) => (
              <div key={p.id} className="p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-500 font-mono-tabular">
                    {p.subject_name} · {p.exam_year} · {p.exam_session}
                  </div>
                  <div className="text-sm font-semibold">{p.title}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/question-papers/${p.id}`, {
                        method: 'PATCH',
                        token,
                        body: JSON.stringify({ is_published: !p.is_published }),
                      });
                      onReload();
                    }}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400"
                  >
                    {p.is_published ? 'Unpublish' : 'Publish'}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${p.title}`}
                    onClick={() => setDeleteTarget({ url: `/api/admin/question-papers/${p.id}`, label: p.title })}
                    className="p-1.5 rounded-lg text-red-600 hover:bg-red-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MOCK TESTS BUILDER TAB */}
      {subTab === 'mock_tests' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form onSubmit={createMockTest} className="lg:col-span-4 glass-surface rounded-2xl p-5 space-y-3 h-fit">
              <h2 className="text-sm font-bold">Create Mock Test</h2>
              <div>
                <label htmlFor="mt-sub" className="block text-xs font-medium mb-1">Subject</label>
                <select
                  id="mt-sub"
                  value={testForm.subject_id || subjects[0]?.id || ''}
                  onChange={(e) => setTestForm((f) => ({ ...f, subject_id: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="mt-title" className="block text-xs font-medium mb-1">Test Title</label>
                <input
                  id="mt-title"
                  required
                  value={testForm.title}
                  onChange={(e) => setTestForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Unit 2 Graph Algorithms Quiz"
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="mt-dur" className="block text-xs font-medium mb-1">Duration (min)</label>
                  <input
                    id="mt-dur"
                    type="number"
                    min={1}
                    required
                    value={testForm.duration_minutes}
                    onChange={(e) => setTestForm((f) => ({ ...f, duration_minutes: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label htmlFor="mt-pass" className="block text-xs font-medium mb-1">Pass %</label>
                  <input
                    id="mt-pass"
                    type="number"
                    min={0}
                    max={100}
                    value={testForm.passing_percentage}
                    onChange={(e) => setTestForm((f) => ({ ...f, passing_percentage: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono-tabular"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="mt-desc" className="block text-xs font-medium mb-1">Instructions</label>
                <textarea
                  id="mt-desc"
                  rows={2}
                  value={testForm.description}
                  onChange={(e) => setTestForm((f) => ({ ...f, description: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>
              <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold">
                Create Test Shell
              </button>
            </form>

            <div className="lg:col-span-8 glass-surface rounded-2xl divide-y divide-slate-200/70 dark:divide-slate-800">
              {mockTests.map((t) => (
                <div key={t.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-slate-500">
                      {t.subject_name} · <span className="font-mono-tabular">{t.duration_minutes}m · {t.question_count ?? 0} Qs · {t.total_marks}M</span> · {t.is_published ? 'Published' : 'Draft'}
                    </div>
                    <div className="text-sm font-bold">{t.title}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => loadTestQuestions(t)}
                      className="px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
                    >
                      Manage Questions
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/mock-tests/${t.id}`, {
                          method: 'PATCH',
                          token,
                          body: JSON.stringify({ is_published: !t.is_published }),
                        });
                        onReload();
                      }}
                      className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                    >
                      {t.is_published ? 'Unpublish' : 'Publish'}
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${t.title}`}
                      onClick={() => setDeleteTarget({ url: `/api/admin/mock-tests/${t.id}`, label: t.title })}
                      className="p-1.5 rounded-lg text-red-600 hover:bg-red-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {selectedTest && (
            <div className="glass-surface rounded-2xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div>
                  <h3 className="text-base font-bold">Question Builder — {selectedTest.title}</h3>
                  <p className="text-xs text-slate-500">{testQuestions.length} Questions configured</p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewMode((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  <Eye className="w-3.5 h-3.5" /> {previewMode ? 'Back to Builder' : 'Preview Test'}
                </button>
              </div>

              {previewMode ? (
                <div className="space-y-4">
                  {testQuestions.map((q, idx) => (
                    <div key={q.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                      <div className="text-sm font-semibold mb-2">{idx + 1}. {q.question_text} ({q.marks}M)</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        {q.options.map((o, oi) => (
                          <div key={oi} className={`p-2 rounded-lg border ${oi === q.correct_option ? 'border-emerald-500 bg-emerald-500/10' : 'border-slate-200 dark:border-slate-700'}`}>
                            {String.fromCharCode(65 + oi)}. {o}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <form onSubmit={saveMcq} className="lg:col-span-5 space-y-3">
                    <div>
                      <label htmlFor="mcq-q" className="block text-xs font-medium mb-1">MCQ Question</label>
                      <textarea
                        id="mcq-q"
                        required
                        rows={2}
                        value={mcqForm.question_text}
                        onChange={(e) => setMcqForm((f) => ({ ...f, question_text: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(['optionA', 'optionB', 'optionC', 'optionD'] as const).map((k, idx) => (
                        <div key={k}>
                          <label htmlFor={`mcq-${k}`} className="block text-xs font-medium mb-1">
                            Option {String.fromCharCode(65 + idx)}
                          </label>
                          <input
                            id={`mcq-${k}`}
                            required
                            value={mcqForm[k]}
                            onChange={(e) => setMcqForm((f) => ({ ...f, [k]: e.target.value }))}
                            className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                          />
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label htmlFor="mcq-corr" className="block text-xs font-medium mb-1">Correct Answer</label>
                        <select
                          id="mcq-corr"
                          value={mcqForm.correct_option}
                          onChange={(e) => setMcqForm((f) => ({ ...f, correct_option: Number(e.target.value) }))}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                        >
                          <option value={0}>Option A</option>
                          <option value={1}>Option B</option>
                          <option value={2}>Option C</option>
                          <option value={3}>Option D</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="mcq-marks" className="block text-xs font-medium mb-1">Marks</label>
                        <input
                          id="mcq-marks"
                          type="number"
                          min={1}
                          value={mcqForm.marks}
                          onChange={(e) => setMcqForm((f) => ({ ...f, marks: Number(e.target.value) }))}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono-tabular"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="mcq-exp" className="block text-xs font-medium mb-1">Explanation (shown after submit)</label>
                      <textarea
                        id="mcq-exp"
                        rows={2}
                        value={mcqForm.explanation}
                        onChange={(e) => setMcqForm((f) => ({ ...f, explanation: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                      />
                    </div>
                    <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold inline-flex items-center gap-1.5">
                      <Plus className="w-3.5 h-3.5" /> {mcqForm.id ? 'Update Question' : 'Add Question'}
                    </button>
                  </form>

                  <div className="lg:col-span-7 space-y-2">
                    {testQuestions.map((q, idx) => (
                      <div key={q.id} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
                        <div>
                          <div className="text-xs font-mono-tabular text-slate-500">
                            Q{idx + 1} · {q.marks}M · Correct: {String.fromCharCode(65 + (q.correct_option ?? 0))}
                          </div>
                          <div className="text-sm font-medium mt-0.5">{q.question_text}</div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button type="button" onClick={() => moveMcq(idx, -1)} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800">
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={() => moveMcq(idx, 1)} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800">
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/mock-tests/${selectedTest.id}/questions/${q.id}`, {
                                method: 'DELETE',
                                token,
                              });
                              loadTestQuestions(selectedTest);
                              onReload();
                            }}
                            className="p-1 rounded text-red-600 hover:bg-red-500/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Content Item?"
        description={`Are you sure you want to permanently delete "${deleteTarget?.label}"?`}
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!deleteTarget) return;
          await apiFetch(deleteTarget.url, { method: 'DELETE', token });
          setDeleteTarget(null);
          await onReload();
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
