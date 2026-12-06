import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark as BookmarkIcon,
  BookOpen,
  ClipboardCheck,
  ExternalLink,
  FileText,
  HelpCircle,
} from 'lucide-react';
import { apiFetch, ApiError } from '../services/api';
import type {
  Bookmark,
  Chapter,
  ImportantQuestion,
  MockTest,
  Note,
  QuestionPaper,
  SiteSettings,
  Subject,
} from '../types/vishwasity';
import { getCardSurfaceClass, SafeImage } from '../components/SharedUi';

type StudyTab = 'notes' | 'important_questions' | 'question_papers' | 'mock_tests';

export function SubjectStudyHub({
  subjectId,
  token,
  settings,
  bookmarks,
  onBookmarkChanged,
  onBack,
  onStartMockTest,
}: {
  subjectId: string;
  token: string;
  settings: SiteSettings;
  bookmarks: Bookmark[];
  onBookmarkChanged: () => void;
  onBack: () => void;
  onStartMockTest: (testId: string) => void;
}) {
  const [subject, setSubject] = useState<Subject | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [importantQuestions, setImportantQuestions] = useState<ImportantQuestion[]>([]);
  const [questionPapers, setQuestionPapers] = useState<QuestionPaper[]>([]);
  const [mockTests, setMockTests] = useState<MockTest[]>([]);
  const [selectedChapterId, setSelectedChapterId] = useState<string>('all');
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [activeNote, setActiveNote] = useState<Note | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const availableTabs = useMemo(() => {
    const list: Array<{ key: StudyTab; label: string; count: number }> = [];
    if (settings.feature_notes) list.push({ key: 'notes', label: 'Notes', count: notes.length });
    if (settings.feature_important_questions)
      list.push({ key: 'important_questions', label: 'Important Questions', count: importantQuestions.length });
    if (settings.feature_pyq) list.push({ key: 'question_papers', label: 'Previous Papers', count: questionPapers.length });
    if (settings.feature_mock_tests) list.push({ key: 'mock_tests', label: 'Mock Tests', count: mockTests.length });
    return list;
  }, [settings, notes.length, importantQuestions.length, questionPapers.length, mockTests.length]);

  const [activeTab, setActiveTab] = useState<StudyTab>('notes');

  useEffect(() => {
    if (availableTabs.length > 0 && !availableTabs.some((t) => t.key === activeTab)) {
      setActiveTab(availableTabs[0].key);
    }
  }, [availableTabs, activeTab]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const data = await apiFetch<{
          subject: Subject;
          chapters: Chapter[];
          notes: Note[];
          importantQuestions: ImportantQuestion[];
          questionPapers: QuestionPaper[];
          mockTests: MockTest[];
        }>(`/api/student/subjects/${subjectId}`, { token });
        if (!active) return;
        setSubject(data.subject);
        setChapters(data.chapters);
        setNotes(data.notes);
        setImportantQuestions(data.importantQuestions);
        setQuestionPapers(data.questionPapers);
        setMockTests(data.mockTests);
        setActiveNote(data.notes[0] || null);

        await apiFetch('/api/student/history', {
          method: 'POST',
          token,
          body: JSON.stringify({
            item_type: 'subject',
            item_id: data.subject.id,
            title: data.subject.name,
            subject_name: data.subject.code,
          }),
        }).catch(() => {});
      } catch (err) {
        if (!active) return;
        setError(err instanceof ApiError ? err.message : 'Unable to load subject resources.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [subjectId, token]);

  const cardClass = getCardSurfaceClass(settings);

  const isBookmarked = (type: Bookmark['item_type'], id: string) =>
    bookmarks.some((b) => b.item_type === type && b.item_id === id);

  async function toggleBookmark(item_type: Bookmark['item_type'], item_id: string, title: string) {
    if (!settings.feature_bookmarks) return;
    await apiFetch('/api/student/bookmarks', {
      method: 'POST',
      token,
      body: JSON.stringify({ item_type, item_id, title, subject_id: subjectId }),
    });
    onBookmarkChanged();
  }

  async function recordNoteOpen(note: Note) {
    setActiveNote(note);
    await apiFetch('/api/student/history', {
      method: 'POST',
      token,
      body: JSON.stringify({
        item_type: 'note',
        item_id: note.id,
        title: note.title,
        subject_name: subject?.name || '',
      }),
    }).catch(() => {});
  }

  const filteredNotes = useMemo(
    () => (selectedChapterId === 'all' ? notes : notes.filter((n) => n.chapter_id === selectedChapterId)),
    [notes, selectedChapterId]
  );

  const filteredIqs = useMemo(
    () =>
      selectedChapterId === 'all'
        ? importantQuestions
        : importantQuestions.filter((q) => q.chapter_id === selectedChapterId),
    [importantQuestions, selectedChapterId]
  );

  const paperYears = useMemo(
    () => Array.from(new Set(questionPapers.map((p) => p.exam_year))).sort((a, b) => b - a),
    [questionPapers]
  );

  const filteredPapers = useMemo(
    () =>
      selectedYear === 'all'
        ? questionPapers
        : questionPapers.filter((p) => String(p.exam_year) === selectedYear),
    [questionPapers, selectedYear]
  );

  const filteredTests = useMemo(
    () => (selectedChapterId === 'all' ? mockTests : mockTests.filter((t) => t.chapter_id === selectedChapterId)),
    [mockTests, selectedChapterId]
  );

  if (loading) {
    return <div className="max-w-6xl mx-auto px-4 py-12 text-center text-sm text-slate-500">Loading study section...</div>;
  }

  if (error || !subject) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-10">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-2 text-sm font-medium mb-4">
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </button>
        <div className={`${cardClass} p-6 rounded-2xl text-red-600 dark:text-red-400`}>
          {error || 'Subject not found.'}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Dashboard
        </button>
      </div>

      <div className={`${cardClass} p-6`} style={{ borderRadius: settings.border_radius || '16px' }}>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-1.5">
          <span className="font-mono-tabular font-semibold">{subject.code}</span>
          <span aria-hidden="true">·</span>
          <span>{subject.course_name}</span>
          <span aria-hidden="true">·</span>
          <span>{subject.semester_name}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{subject.credits} Credits</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">{subject.name}</h1>
        {subject.description && (
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 max-w-3xl">{subject.description}</p>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200/70 dark:border-slate-700/70 pt-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl">
            {availableTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  activeTab === tab.key
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            ))}
          </div>

          {activeTab !== 'question_papers' && chapters.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor="chapter-filter" className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Unit:
              </label>
              <select
                id="chapter-filter"
                value={selectedChapterId}
                onChange={(e) => setSelectedChapterId(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-xs font-medium"
              >
                <option value="all">All Chapters / Units</option>
                {chapters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.title}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* NOTES TAB */}
      {activeTab === 'notes' && settings.feature_notes && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 space-y-3">
            {filteredNotes.length === 0 ? (
              <div className={`${cardClass} p-6 text-sm text-slate-500 dark:text-slate-400`} style={{ borderRadius: settings.border_radius || '16px' }}>
                No published notes available for this selection yet.
              </div>
            ) : (
              filteredNotes.map((note) => {
                const selected = activeNote?.id === note.id;
                return (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => recordNoteOpen(note)}
                    className={`w-full text-left p-4 transition-all ${cardClass} ${
                      selected ? 'ring-2 ring-blue-600' : 'hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                    style={{ borderRadius: settings.border_radius || '16px' }}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 mb-1">
                      <span>{note.chapter_title || 'General Unit'}</span>
                      {note.pdf_url && <span>PDF Attached</span>}
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{note.title}</h3>
                    {note.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 line-clamp-2">{note.description}</p>
                    )}
                  </button>
                );
              })
            )}
          </div>

          <div className="lg:col-span-8">
            {activeNote ? (
              <article className={`${cardClass} p-6 sm:p-8`} style={{ borderRadius: settings.border_radius || '16px' }}>
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200/70 dark:border-slate-700/70 pb-4 mb-6">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">
                      {activeNote.chapter_title || 'Subject Note'}
                    </div>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white">{activeNote.title}</h2>
                  </div>
                  <div className="flex items-center gap-2">
                    {activeNote.pdf_url && (
                      <a
                        href={activeNote.pdf_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <FileText className="w-3.5 h-3.5" /> Open PDF <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {settings.feature_bookmarks && (
                      <button
                        type="button"
                        onClick={() => toggleBookmark('note', activeNote.id, activeNote.title)}
                        aria-label={`Bookmark ${activeNote.title}`}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold ${
                          isBookmarked('note', activeNote.id)
                            ? 'border-blue-600 bg-blue-600/10 text-blue-600 dark:text-blue-400'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <BookmarkIcon className="w-3.5 h-3.5" />
                        {isBookmarked('note', activeNote.id) ? 'Saved' : 'Bookmark'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="prose prose-slate dark:prose-invert max-w-none text-sm leading-7 whitespace-pre-wrap text-slate-700 dark:text-slate-200">
                  {activeNote.content_markdown || activeNote.description}
                </div>

                {activeNote.image_urls?.length > 0 && (
                  <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {activeNote.image_urls.map((imgUrl, i) => (
                      <SafeImage
                        key={i}
                        src={imgUrl}
                        alt={`${activeNote.title} figure ${i + 1}`}
                        className="w-full h-56 object-cover rounded-xl border border-slate-200 dark:border-slate-700"
                      />
                    ))}
                  </div>
                )}
              </article>
            ) : (
              <div className={`${cardClass} p-8 text-center text-sm text-slate-500`} style={{ borderRadius: settings.border_radius || '16px' }}>
                <BookOpen className="w-8 h-8 mx-auto mb-2 opacity-50" />
                Select a note from the list to begin reading.
              </div>
            )}
          </div>
        </div>
      )}

      {/* IMPORTANT QUESTIONS TAB */}
      {activeTab === 'important_questions' && settings.feature_important_questions && (
        <div className="space-y-4">
          {filteredIqs.length === 0 ? (
            <div className={`${cardClass} p-8 text-center text-sm text-slate-500`} style={{ borderRadius: settings.border_radius || '16px' }}>
              No published important questions for this selection yet.
            </div>
          ) : (
            filteredIqs.map((q) => (
              <div key={q.id} className={`${cardClass} p-6`} style={{ borderRadius: settings.border_radius || '16px' }}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">{q.section_label}</span>
                    <span aria-hidden="true">·</span>
                    <span>{q.chapter_title || 'Unit Question'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular font-semibold text-blue-600 dark:text-blue-400">
                      {q.marks} Marks
                    </span>
                  </div>
                  {settings.feature_bookmarks && (
                    <button
                      type="button"
                      onClick={() => toggleBookmark('important_question', q.id, q.question_text)}
                      aria-label={`Bookmark question ${q.question_number}`}
                      className={`inline-flex items-center gap-1 text-xs font-medium ${
                        isBookmarked('important_question', q.id)
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <BookmarkIcon className="w-3.5 h-3.5" />
                      {isBookmarked('important_question', q.id) ? 'Saved' : 'Save'}
                    </button>
                  )}
                </div>

                <h3 className="text-base font-semibold text-slate-900 dark:text-white leading-relaxed">
                  Q{q.question_number}. {q.question_text}
                </h3>

                {q.question_image_url && (
                  <SafeImage
                    src={q.question_image_url}
                    alt="Question diagram"
                    className="mt-3 max-h-64 rounded-xl border border-slate-200 dark:border-slate-700 object-contain"
                  />
                )}

                <div className="mt-4 pt-4 border-t border-slate-200/70 dark:border-slate-700/70">
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">Exam Answer</div>
                  <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                    {q.answer_text}
                  </p>
                  {q.answer_image_url && (
                    <SafeImage
                      src={q.answer_image_url}
                      alt="Answer illustration"
                      className="mt-3 max-h-64 rounded-xl border border-slate-200 dark:border-slate-700 object-contain"
                    />
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* PREVIOUS YEAR PAPERS TAB */}
      {activeTab === 'question_papers' && settings.feature_pyq && (
        <div className="space-y-4">
          {paperYears.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor="pyq-year-filter" className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Examination Year:
              </label>
              <select
                id="pyq-year-filter"
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-xs font-medium"
              >
                <option value="all">All Years</option>
                {paperYears.map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          )}

          {filteredPapers.length === 0 ? (
            <div className={`${cardClass} p-8 text-center text-sm text-slate-500`} style={{ borderRadius: settings.border_radius || '16px' }}>
              No published previous year papers found.
            </div>
          ) : (
            filteredPapers.map((paper) => (
              <div key={paper.id} className={`${cardClass} p-6`} style={{ borderRadius: settings.border_radius || '16px' }}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                      {paper.exam_year} · {paper.exam_session}
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">{paper.title}</h3>
                  </div>
                  <div className="flex items-center gap-2">
                    {paper.pdf_url && (
                      <a
                        href={paper.pdf_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <FileText className="w-3.5 h-3.5" /> Open Question Paper PDF <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {settings.feature_bookmarks && (
                      <button
                        type="button"
                        onClick={() => toggleBookmark('question_paper', paper.id, paper.title)}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold ${
                          isBookmarked('question_paper', paper.id)
                            ? 'border-blue-600 bg-blue-600/10 text-blue-600 dark:text-blue-400'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <BookmarkIcon className="w-3.5 h-3.5" />
                        {isBookmarked('question_paper', paper.id) ? 'Saved' : 'Bookmark'}
                      </button>
                    )}
                  </div>
                </div>

                {paper.structured_data?.length > 0 && (
                  <div className="mt-5 space-y-4 border-t border-slate-200/70 dark:border-slate-700/70 pt-4">
                    {paper.structured_data.map((sec, idx) => (
                      <div key={idx}>
                        <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">{sec.section}</h4>
                        <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-200">
                          {sec.questions.map((qStr, qi) => (
                            <li key={qi}>{qStr}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}

                {paper.image_urls?.length > 0 && (
                  <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {paper.image_urls.map((u, idx) => (
                      <SafeImage
                        key={idx}
                        src={u}
                        alt={`${paper.title} page ${idx + 1}`}
                        className="w-full h-64 object-contain rounded-xl border border-slate-200 dark:border-slate-700"
                      />
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* MOCK TESTS TAB */}
      {activeTab === 'mock_tests' && settings.feature_mock_tests && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredTests.length === 0 ? (
            <div className={`${cardClass} p-8 text-center text-sm text-slate-500 md:col-span-2`} style={{ borderRadius: settings.border_radius || '16px' }}>
              No published mock tests for this subject yet.
            </div>
          ) : (
            filteredTests.map((test) => (
              <div key={test.id} className={`${cardClass} p-6 flex flex-col justify-between`} style={{ borderRadius: settings.border_radius || '16px' }}>
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                    <span>{test.chapter_title || 'Full Subject'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{test.duration_minutes} mins</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{test.question_count ?? 0} Questions</span>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">{test.title}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">{test.description}</p>
                </div>

                <div className="mt-6 flex items-center justify-between pt-4 border-t border-slate-200/70 dark:border-slate-700/70">
                  <span className="text-xs font-mono-tabular font-semibold text-slate-600 dark:text-slate-300">
                    Total: {test.total_marks} Marks
                  </span>
                  <button
                    type="button"
                    onClick={() => onStartMockTest(test.id)}
                    style={{ backgroundColor: settings.primary_color }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-white text-xs font-semibold hover:opacity-95"
                  >
                    <ClipboardCheck className="w-4 h-4" />
                    Attempt Test
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
