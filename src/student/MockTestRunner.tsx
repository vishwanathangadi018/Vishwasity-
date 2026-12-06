import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, HelpCircle, XCircle, ChevronLeft, ChevronRight, Award } from 'lucide-react';
import { apiFetch, ApiError } from '../services/api';
import type {
  GradedQuestionReview,
  MockTest,
  MockTestAttempt,
  MockTestQuestion,
  SiteSettings,
} from '../types/vishwasity';
import { ConfirmDialog, getCardSurfaceClass } from '../components/SharedUi';

interface EvaluationResponse {
  attemptId: string;
  evaluation: {
    score: number;
    totalMarks: number;
    percentage: number;
    correctCount: number;
    wrongCount: number;
    unansweredCount: number;
    passed: boolean;
    breakdown: GradedQuestionReview[];
  };
}

export function MockTestRunner({
  testId,
  token,
  settings,
  onBack,
  onCompleted,
}: {
  testId: string;
  token: string;
  settings: SiteSettings;
  onBack: () => void;
  onCompleted: () => void;
}) {
  const [test, setTest] = useState<MockTest | null>(null);
  const [questions, setQuestions] = useState<MockTestQuestion[]>([]);
  const [pastAttempts, setPastAttempts] = useState<MockTestAttempt[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [phase, setPhase] = useState<'loading' | 'intro' | 'active' | 'result' | 'error'>('loading');
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [startedAtMs, setStartedAtMs] = useState(0);
  const [result, setResult] = useState<EvaluationResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const cardClass = getCardSurfaceClass(settings);

  useEffect(() => {
    let active = true;
    async function load() {
      setPhase('loading');
      try {
        const data = await apiFetch<{
          test: MockTest;
          questions: MockTestQuestion[];
          pastAttempts: MockTestAttempt[];
        }>(`/api/student/mock-tests/${testId}`, { token });
        if (!active) return;
        setTest(data.test);
        setQuestions(data.questions);
        setPastAttempts(data.pastAttempts);
        setSecondsLeft(data.test.duration_minutes * 60);
        setPhase('intro');
      } catch (err) {
        if (!active) return;
        setErrorMsg(err instanceof ApiError ? err.message : 'Unable to load mock test.');
        setPhase('error');
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [testId, token]);

  const submitTest = useCallback(async () => {
    if (!test || submitting) return;
    setSubmitting(true);
    setConfirmSubmitOpen(false);
    try {
      const elapsed = Math.max(1, Math.round((Date.now() - startedAtMs) / 1000));
      const res = await apiFetch<EvaluationResponse>(`/api/student/mock-tests/${test.id}/submit`, {
        method: 'POST',
        token,
        body: JSON.stringify({ answers, time_taken_seconds: elapsed }),
      });
      setResult(res);
      setPhase('result');
      onCompleted();

      await apiFetch('/api/student/history', {
        method: 'POST',
        token,
        body: JSON.stringify({
          item_type: 'mock_test',
          item_id: test.id,
          title: test.title,
          subject_name: test.subject_name || '',
        }),
      }).catch(() => {});
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Failed to submit test.');
    } finally {
      setSubmitting(false);
    }
  }, [test, submitting, startedAtMs, token, answers, onCompleted]);

  useEffect(() => {
    if (phase !== 'active') return;
    if (secondsLeft <= 0) {
      submitTest();
      return;
    }
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [phase, secondsLeft, submitTest]);

  function startAttempt() {
    if (!test) return;
    setAnswers({});
    setCurrentIndex(0);
    setSecondsLeft(test.duration_minutes * 60);
    setStartedAtMs(Date.now());
    setPhase('active');
  }

  async function viewPastAttempt(attemptId: string) {
    try {
      const data = await apiFetch<{
        attempt: MockTestAttempt & { passing_percentage: number };
        breakdown: GradedQuestionReview[];
      }>(`/api/student/attempts/${attemptId}`, { token });
      const correctCount = data.breakdown.filter((b) => b.is_correct).length;
      const unansweredCount = data.breakdown.filter((b) => b.selected_option === null).length;
      const wrongCount = data.breakdown.length - correctCount - unansweredCount;
      setResult({
        attemptId: data.attempt.id,
        evaluation: {
          score: data.attempt.score,
          totalMarks: data.attempt.total_marks,
          percentage: data.attempt.percentage,
          correctCount,
          wrongCount,
          unansweredCount,
          passed: data.attempt.percentage >= (data.attempt.passing_percentage || 40),
          breakdown: data.breakdown,
        },
      });
      setPhase('result');
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to load past attempt.');
    }
  }

  const formatTimer = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  if (phase === 'loading') {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12 text-center text-sm text-slate-500">
        Loading assessment...
      </div>
    );
  }

  if (phase === 'error' || !test) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-10">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-2 text-sm font-medium mb-4 text-slate-600 dark:text-slate-300">
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
        <div className={`${cardClass} p-6 rounded-2xl text-red-600 dark:text-red-400`}>
          {errorMsg || 'Mock test unavailable.'}
        </div>
      </div>
    );
  }

  if (phase === 'intro') {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Study Section
        </button>

        <div className={`${cardClass} p-6 sm:p-8`} style={{ borderRadius: settings.border_radius || '16px' }}>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-2">
            <span>{test.subject_name}</span>
            {test.chapter_title && (
              <>
                <span aria-hidden="true">·</span>
                <span>{test.chapter_title}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{questions.length} Questions</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{test.total_marks} Total Marks</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{test.title}</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{test.description}</p>

          <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-200/70 dark:border-slate-700/70 pt-6">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Time Limit</div>
              <div className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-white mt-0.5">
                {test.duration_minutes} mins
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Passing Threshold</div>
              <div className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-white mt-0.5">
                {test.passing_percentage}%
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Answer Review</div>
              <div className="text-sm font-medium text-slate-800 dark:text-slate-200 mt-1">
                Unlocked after submission
              </div>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button
              type="button"
              disabled={questions.length === 0}
              onClick={startAttempt}
              style={{ backgroundColor: settings.primary_color }}
              className="px-6 py-3 rounded-xl text-white text-sm font-semibold hover:opacity-95 disabled:opacity-50"
            >
              {questions.length === 0 ? 'No Questions Published Yet' : 'Start Timed Mock Test'}
            </button>
          </div>
        </div>

        {pastAttempts.length > 0 && (
          <div className={`${cardClass} p-6`} style={{ borderRadius: settings.border_radius || '16px' }}>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-4">Previous Attempts</h2>
            <div className="divide-y divide-slate-200/70 dark:divide-slate-700/60">
              {pastAttempts.map((att) => (
                <div key={att.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm">
                    <span className="font-semibold font-mono-tabular text-slate-900 dark:text-white">
                      {att.score}/{att.total_marks} ({att.percentage}%)
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 ml-3">
                      {new Date(att.submitted_at).toLocaleString()}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => viewPastAttempt(att.id)}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Review Answers
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (phase === 'active') {
    const currentQ = questions[currentIndex];
    const answeredCount = Object.keys(answers).length;

    return (
      <div className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        <div className={`${cardClass} px-5 py-4 flex flex-wrap items-center justify-between gap-4`} style={{ borderRadius: settings.border_radius || '16px' }}>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{test.subject_name}</div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">{test.title}</h1>
          </div>
          <div className="flex items-center gap-4">
            <div
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-sm font-mono-tabular font-semibold ${
                secondsLeft <= 60
                  ? 'border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400'
                  : 'border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>{formatTimer(secondsLeft)}</span>
            </div>
            <button
              type="button"
              onClick={() => setConfirmSubmitOpen(true)}
              style={{ backgroundColor: settings.primary_color }}
              className="px-4 py-2 rounded-xl text-white text-sm font-semibold whitespace-nowrap"
            >
              Submit Test
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className={`lg:col-span-8 ${cardClass} p-6`} style={{ borderRadius: settings.border_radius || '16px' }}>
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-4">
              <span className="font-semibold">
                Question {currentIndex + 1} of {questions.length}
              </span>
              <span className="font-mono-tabular">{currentQ.marks} Mark{currentQ.marks > 1 ? 's' : ''}</span>
            </div>

            <h2 className="text-lg font-semibold text-slate-900 dark:text-white leading-relaxed mb-6">
              {currentQ.question_text}
            </h2>

            <div className="space-y-3">
              {currentQ.options.map((opt, idx) => {
                const selected = answers[currentQ.id] === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setAnswers((prev) => ({ ...prev, [currentQ.id]: idx }))}
                    className={`w-full text-left px-4 py-3.5 rounded-xl border transition-all flex items-start gap-3 ${
                      selected
                        ? 'border-blue-600 bg-blue-600/10 dark:bg-blue-500/20 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-mono-tabular font-semibold shrink-0 ${
                        selected
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {String.fromCharCode(65 + idx)}
                    </span>
                    <span className="text-sm leading-relaxed">{opt}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-8 pt-4 border-t border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" /> Previous
              </button>
              <button
                type="button"
                disabled={currentIndex >= questions.length - 1}
                onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium disabled:opacity-40"
              >
                Next <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className={`lg:col-span-4 ${cardClass} p-5 h-fit`} style={{ borderRadius: settings.border_radius || '16px' }}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Question Palette</h3>
              <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                {answeredCount}/{questions.length} Answered
              </span>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {questions.map((q, idx) => {
                const isAnswered = answers[q.id] !== undefined;
                const isCurrent = idx === currentIndex;
                return (
                  <button
                    key={q.id}
                    type="button"
                    aria-label={`Go to question ${idx + 1}${isAnswered ? ' (answered)' : ''}`}
                    onClick={() => setCurrentIndex(idx)}
                    className={`h-10 rounded-xl text-xs font-mono-tabular font-semibold border transition-colors ${
                      isCurrent
                        ? 'border-blue-600 ring-2 ring-blue-500/30 bg-blue-600 text-white'
                        : isAnswered
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <ConfirmDialog
          open={confirmSubmitOpen}
          destructive={false}
          title="Submit Mock Test?"
          description={`You have answered ${answeredCount} of ${questions.length} questions. Submitting will evaluate your answers and unlock solutions.`}
          confirmLabel="Submit Answers"
          onConfirm={submitTest}
          onCancel={() => setConfirmSubmitOpen(false)}
        />
      </div>
    );
  }

  // RESULT PHASE
  const ev = result?.evaluation;
  if (!ev) return null;

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Subject
        </button>
        <button
          type="button"
          onClick={startAttempt}
          className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          Retake Test
        </button>
      </div>

      <div className={`${cardClass} p-6 sm:p-8`} style={{ borderRadius: settings.border_radius || '16px' }}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className={`p-3 rounded-2xl ${ev.passed ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'}`}>
              <Award className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{test.title}</div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                {ev.passed ? 'Assessment Passed' : 'Assessment Completed'}
              </h1>
            </div>
          </div>
          <div className="text-right">
            <div className="text-3xl font-bold font-mono-tabular text-slate-900 dark:text-white">
              {ev.score} / {ev.totalMarks}
            </div>
            <div className="text-sm font-mono-tabular text-slate-500 dark:text-slate-400">
              {ev.percentage}% Accuracy
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-3 gap-4 border-t border-slate-200/70 dark:border-slate-700/70 pt-5">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Correct</div>
            <div className="text-lg font-bold font-mono-tabular text-emerald-600 dark:text-emerald-400">
              {ev.correctCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Incorrect</div>
            <div className="text-lg font-bold font-mono-tabular text-red-600 dark:text-red-400">
              {ev.wrongCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Unanswered</div>
            <div className="text-lg font-bold font-mono-tabular text-slate-600 dark:text-slate-300">
              {ev.unansweredCount}
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Detailed Answer Review & Explanations</h2>
        {ev.breakdown.map((item, idx) => (
          <div key={item.question_id} className={`${cardClass} p-5`} style={{ borderRadius: settings.border_radius || '16px' }}>
            <div className="flex items-start justify-between gap-3 mb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {idx + 1}. {item.question_text}
              </h3>
              <span
                className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${
                  item.is_correct
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : item.selected_option === null
                      ? 'text-slate-500'
                      : 'text-red-600 dark:text-red-400'
                }`}
              >
                {item.is_correct ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" /> +{item.marks_awarded}/{item.marks}M
                  </>
                ) : item.selected_option === null ? (
                  <>
                    <HelpCircle className="w-4 h-4" /> Skipped (0/{item.marks}M)
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4" /> Incorrect (0/{item.marks}M)
                  </>
                )}
              </span>
            </div>

            <div className="space-y-1.5 text-sm mb-3">
              {item.options.map((opt, optIdx) => {
                const isCorrectOpt = optIdx === item.correct_option;
                const isSelectedOpt = optIdx === item.selected_option;
                return (
                  <div
                    key={optIdx}
                    className={`px-3 py-2 rounded-lg border text-xs flex items-center justify-between ${
                      isCorrectOpt
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 font-medium'
                        : isSelectedOpt
                          ? 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
                          : 'border-slate-200/70 dark:border-slate-700/60 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <span>
                      {String.fromCharCode(65 + optIdx)}. {opt}
                    </span>
                    <span className="font-semibold">
                      {isCorrectOpt ? 'Correct Answer' : isSelectedOpt ? 'Your Choice' : ''}
                    </span>
                  </div>
                );
              })}
            </div>

            {item.explanation && (
              <div className="p-3 rounded-xl bg-slate-100/80 dark:bg-slate-800/60 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                <span className="font-semibold text-slate-900 dark:text-white">Explanation: </span>
                {item.explanation}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
