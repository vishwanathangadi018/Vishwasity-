export interface RawImportantQuestionItem {
  no?: number;
  q: string;
  marks: number;
  ans: string;
}

export interface RawImportantQuestionSection {
  sec: string;
  items: RawImportantQuestionItem[];
}

export interface NormalizedImportantQuestion {
  section_label: string;
  question_number: number;
  question_text: string;
  marks: number;
  answer_text: string;
}

export interface ValidationResult<T> {
  ok: boolean;
  data?: T;
  errors: string[];
}

/**
 * Validates and normalizes structured Important Questions JSON imported by admins.
 * Expected shape: [{ sec: "Section A (2M)", items: [{ no: 1, q: "...", marks: 2, ans: "..." }] }]
 */
export function validateImportantQuestionsJson(input: unknown): ValidationResult<NormalizedImportantQuestion[]> {
  const errors: string[] = [];
  if (!Array.isArray(input) || input.length === 0) {
    return { ok: false, errors: ['JSON root must be a non-empty array of sections.'] };
  }

  const normalized: NormalizedImportantQuestion[] = [];

  input.forEach((sectionObj, sIdx) => {
    if (!sectionObj || typeof sectionObj !== 'object') {
      errors.push(`Section at index ${sIdx} must be an object.`);
      return;
    }
    const sec = (sectionObj as Record<string, unknown>).sec;
    const items = (sectionObj as Record<string, unknown>).items;

    if (typeof sec !== 'string' || sec.trim().length === 0) {
      errors.push(`Section at index ${sIdx} is missing a valid "sec" title.`);
      return;
    }
    if (!Array.isArray(items) || items.length === 0) {
      errors.push(`Section "${sec}" must contain a non-empty "items" array.`);
      return;
    }

    items.forEach((item, iIdx) => {
      if (!item || typeof item !== 'object') {
        errors.push(`Section "${sec}", item ${iIdx + 1} must be an object.`);
        return;
      }
      const rec = item as Record<string, unknown>;
      const q = rec.q;
      const ans = rec.ans;
      const marks = rec.marks;
      const no = rec.no;

      if (typeof q !== 'string' || q.trim().length < 3) {
        errors.push(`Section "${sec}", item ${iIdx + 1}: "q" must be a non-empty question string.`);
      }
      if (typeof ans !== 'string' || ans.trim().length === 0) {
        errors.push(`Section "${sec}", item ${iIdx + 1}: "ans" must be a non-empty answer string.`);
      }
      if (typeof marks !== 'number' || !Number.isFinite(marks) || marks <= 0 || marks > 100) {
        errors.push(`Section "${sec}", item ${iIdx + 1}: "marks" must be a positive number between 1 and 100.`);
      }

      if (errors.length === 0) {
        normalized.push({
          section_label: sec.trim(),
          question_number: typeof no === 'number' && Number.isFinite(no) ? no : iIdx + 1,
          question_text: String(q).trim(),
          marks: Number(marks),
          answer_text: String(ans).trim(),
        });
      }
    });
  });

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, data: normalized, errors: [] };
}

export interface EvaluableQuestion {
  id: string;
  question_text: string;
  options: string[];
  correct_option: number;
  explanation: string;
  marks: number;
}

export interface EvaluationSummary {
  score: number;
  totalMarks: number;
  percentage: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  passed: boolean;
  breakdown: Array<{
    question_id: string;
    question_text: string;
    options: string[];
    selected_option: number | null;
    correct_option: number;
    explanation: string;
    is_correct: boolean;
    marks: number;
    marks_awarded: number;
  }>;
}

/**
 * Pure server-side evaluation engine for Mock Tests.
 */
export function evaluateMockTestSubmission(
  questions: EvaluableQuestion[],
  submittedAnswers: Record<string, number | null | undefined>,
  passingPercentage = 40
): EvaluationSummary {
  let score = 0;
  let totalMarks = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;

  const breakdown = questions.map((q) => {
    const rawSelected = submittedAnswers[q.id];
    const selectedOption =
      typeof rawSelected === 'number' && Number.isInteger(rawSelected) && rawSelected >= 0 && rawSelected < q.options.length
        ? rawSelected
        : null;

    totalMarks += q.marks;

    let isCorrect = false;
    let marksAwarded = 0;

    if (selectedOption === null) {
      unansweredCount += 1;
    } else if (selectedOption === q.correct_option) {
      isCorrect = true;
      marksAwarded = q.marks;
      score += q.marks;
      correctCount += 1;
    } else {
      wrongCount += 1;
    }

    return {
      question_id: q.id,
      question_text: q.question_text,
      options: q.options,
      selected_option: selectedOption,
      correct_option: q.correct_option,
      explanation: q.explanation,
      is_correct: isCorrect,
      marks: q.marks,
      marks_awarded: marksAwarded,
    };
  });

  const percentage = totalMarks > 0 ? Math.round((score / totalMarks) * 10000) / 100 : 0;
  const passed = percentage >= passingPercentage;

  return {
    score,
    totalMarks,
    percentage,
    correctCount,
    wrongCount,
    unansweredCount,
    passed,
    breakdown,
  };
}

/**
 * Sanitizes URLs to prevent javascript:, data:, or vbscript: injection.
 */
export function sanitizeSafeUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? null : trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Validates hex color strings (#RRGGBB).
 */
export function sanitizeHexColor(color: string | undefined, fallback: string): string {
  if (!color || typeof color !== 'string') return fallback;
  const trimmed = color.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}
