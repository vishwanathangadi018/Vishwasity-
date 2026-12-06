import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateMockTestSubmission,
  sanitizeHexColor,
  sanitizeSafeUrl,
  validateImportantQuestionsJson,
} from './academicLogic';

test('validateImportantQuestionsJson accepts valid structured sections', () => {
  const res = validateImportantQuestionsJson([
    {
      sec: 'Section A (2M)',
      items: [
        { no: 1, q: 'Explain Big-O notation.', marks: 2, ans: 'Upper asymptotic bound.' },
      ],
    },
  ]);
  assert.equal(res.ok, true);
  assert.equal(res.data?.length, 1);
  assert.equal(res.data?.[0].section_label, 'Section A (2M)');
  assert.equal(res.data?.[0].marks, 2);
});

test('validateImportantQuestionsJson rejects empty or malformed items', () => {
  const res = validateImportantQuestionsJson([
    {
      sec: 'Section A',
      items: [{ no: 1, q: 'Hi', marks: -5, ans: '' }],
    },
  ]);
  assert.equal(res.ok, false);
  assert.ok(res.errors.length >= 2);
});

test('evaluateMockTestSubmission computes score, accuracy, and pass status accurately', () => {
  const questions = [
    { id: 'q1', question_text: 'Q1', options: ['A', 'B', 'C', 'D'], correct_option: 1, explanation: 'B is right', marks: 2 },
    { id: 'q2', question_text: 'Q2', options: ['A', 'B', 'C', 'D'], correct_option: 2, explanation: 'C is right', marks: 3 },
    { id: 'q3', question_text: 'Q3', options: ['A', 'B', 'C', 'D'], correct_option: 0, explanation: 'A is right', marks: 5 },
  ];
  const result = evaluateMockTestSubmission(questions, { q1: 1, q2: 0 }, 40);
  assert.equal(result.score, 2);
  assert.equal(result.totalMarks, 10);
  assert.equal(result.percentage, 20);
  assert.equal(result.correctCount, 1);
  assert.equal(result.wrongCount, 1);
  assert.equal(result.unansweredCount, 1);
  assert.equal(result.passed, false);
});

test('sanitizeSafeUrl blocks javascript: and data: schemes while permitting safe URLs', () => {
  assert.equal(sanitizeSafeUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeSafeUrl('data:text/html,<script>'), null);
  assert.equal(sanitizeSafeUrl('//evil.example.com'), null);
  assert.equal(sanitizeSafeUrl('/uploads/materials/note.pdf'), '/uploads/materials/note.pdf');
  assert.equal(sanitizeSafeUrl('https://vishwasity.edu/help'), 'https://vishwasity.edu/help');
});

test('sanitizeHexColor validates 6-digit hex codes', () => {
  assert.equal(sanitizeHexColor('#2563EB', '#000000'), '#2563EB');
  assert.equal(sanitizeHexColor('red', '#111111'), '#111111');
});
