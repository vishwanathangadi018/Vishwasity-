import { relations } from 'drizzle-orm';
import {
  boolean,
  customType,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

// Firebase Auth-linked users table
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// Student & Administrator Profiles
export const profiles = pgTable('profiles', {
  id: text('id').primaryKey(),
  uid: text('uid').unique(),
  fullName: text('full_name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  phone: text('phone').notNull().default(''),
  rollNumber: text('roll_number').notNull().default(''),
  courseId: text('course_id'),
  semesterId: text('semester_id'),
  avatarUrl: text('avatar_url'),
  approvalStatus: text('approval_status').notNull().default('pending'),
  isActive: boolean('is_active').notNull().default(true),
  emailVerified: boolean('email_verified').notNull().default(false),
  verificationToken: text('verification_token'),
  resetToken: text('reset_token'),
  resetTokenExpiresAt: text('reset_token_expires_at'),
  customFields: jsonb('custom_fields').$type<Record<string, string>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const adminRoles = pgTable('admin_roles', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .unique()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  role: text('role').notNull().default('content_editor'),
  permissions: jsonb('permissions').$type<string[]>().notNull().default(['all']),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const courses = pgTable('courses', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  code: text('code').notNull().unique(),
  description: text('description').notNull().default(''),
  imageUrl: text('image_url'),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const semesters = pgTable(
  'semesters',
  {
    id: text('id').primaryKey(),
    courseId: text('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    semesterNumber: integer('semester_number').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('semesters_course_num_idx').on(table.courseId, table.semesterNumber)]
);

export const subjects = pgTable('subjects', {
  id: text('id').primaryKey(),
  courseId: text('course_id')
    .notNull()
    .references(() => courses.id, { onDelete: 'cascade' }),
  semesterId: text('semester_id')
    .notNull()
    .references(() => semesters.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  code: text('code').notNull(),
  description: text('description').notNull().default(''),
  credits: integer('credits').notNull().default(4),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const chapters = pgTable('chapters', {
  id: text('id').primaryKey(),
  subjectId: text('subject_id')
    .notNull()
    .references(() => subjects.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  unitNumber: integer('unit_number').notNull().default(1),
  description: text('description').notNull().default(''),
  sortOrder: integer('sort_order').notNull().default(0),
  isVisible: boolean('is_visible').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const notes = pgTable('notes', {
  id: text('id').primaryKey(),
  courseId: text('course_id')
    .notNull()
    .references(() => courses.id, { onDelete: 'cascade' }),
  semesterId: text('semester_id')
    .notNull()
    .references(() => semesters.id, { onDelete: 'cascade' }),
  subjectId: text('subject_id')
    .notNull()
    .references(() => subjects.id, { onDelete: 'cascade' }),
  chapterId: text('chapter_id').references(() => chapters.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  contentMarkdown: text('content_markdown').notNull().default(''),
  pdfUrl: text('pdf_url'),
  imageUrls: jsonb('image_urls').$type<string[]>().notNull().default([]),
  isPublished: boolean('is_published').notNull().default(false),
  createdBy: text('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const importantQuestions = pgTable('important_questions', {
  id: text('id').primaryKey(),
  courseId: text('course_id')
    .notNull()
    .references(() => courses.id, { onDelete: 'cascade' }),
  semesterId: text('semester_id')
    .notNull()
    .references(() => semesters.id, { onDelete: 'cascade' }),
  subjectId: text('subject_id')
    .notNull()
    .references(() => subjects.id, { onDelete: 'cascade' }),
  chapterId: text('chapter_id').references(() => chapters.id, { onDelete: 'set null' }),
  sectionLabel: text('section_label').notNull().default('Section A'),
  questionNumber: integer('question_number').notNull().default(1),
  questionText: text('question_text').notNull(),
  answerText: text('answer_text').notNull(),
  marks: integer('marks').notNull().default(2),
  questionImageUrl: text('question_image_url'),
  answerImageUrl: text('answer_image_url'),
  isPublished: boolean('is_published').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const questionPapers = pgTable('question_papers', {
  id: text('id').primaryKey(),
  courseId: text('course_id')
    .notNull()
    .references(() => courses.id, { onDelete: 'cascade' }),
  semesterId: text('semester_id')
    .notNull()
    .references(() => semesters.id, { onDelete: 'cascade' }),
  subjectId: text('subject_id')
    .notNull()
    .references(() => subjects.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  examYear: integer('exam_year').notNull(),
  examSession: text('exam_session').notNull().default('Annual'),
  pdfUrl: text('pdf_url'),
  imageUrls: jsonb('image_urls').$type<string[]>().notNull().default([]),
  structuredData: jsonb('structured_data')
    .$type<Array<{ section: string; questions: string[] }>>()
    .notNull()
    .default([]),
  isPublished: boolean('is_published').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const mockTests = pgTable('mock_tests', {
  id: text('id').primaryKey(),
  courseId: text('course_id')
    .notNull()
    .references(() => courses.id, { onDelete: 'cascade' }),
  semesterId: text('semester_id')
    .notNull()
    .references(() => semesters.id, { onDelete: 'cascade' }),
  subjectId: text('subject_id')
    .notNull()
    .references(() => subjects.id, { onDelete: 'cascade' }),
  chapterId: text('chapter_id').references(() => chapters.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  durationMinutes: integer('duration_minutes').notNull().default(30),
  totalMarks: integer('total_marks').notNull().default(0),
  passingPercentage: integer('passing_percentage').notNull().default(40),
  isPublished: boolean('is_published').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const mockTestQuestions = pgTable('mock_test_questions', {
  id: text('id').primaryKey(),
  mockTestId: text('mock_test_id')
    .notNull()
    .references(() => mockTests.id, { onDelete: 'cascade' }),
  questionText: text('question_text').notNull(),
  options: jsonb('options').$type<string[]>().notNull(),
  correctOption: integer('correct_option').notNull(),
  explanation: text('explanation').notNull().default(''),
  marks: integer('marks').notNull().default(1),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const mockTestAttempts = pgTable('mock_test_attempts', {
  id: text('id').primaryKey(),
  mockTestId: text('mock_test_id')
    .notNull()
    .references(() => mockTests.id, { onDelete: 'cascade' }),
  studentId: text('student_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  score: integer('score').notNull().default(0),
  totalMarks: integer('total_marks').notNull().default(0),
  percentage: real('percentage').notNull().default(0),
  timeTakenSeconds: integer('time_taken_seconds').notNull().default(0),
  status: text('status').notNull().default('completed'),
  startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
  submittedAt: timestamp('submitted_at', { withTimezone: true }).defaultNow().notNull(),
});

export const mockTestAnswers = pgTable(
  'mock_test_answers',
  {
    id: text('id').primaryKey(),
    attemptId: text('attempt_id')
      .notNull()
      .references(() => mockTestAttempts.id, { onDelete: 'cascade' }),
    questionId: text('question_id')
      .notNull()
      .references(() => mockTestQuestions.id, { onDelete: 'cascade' }),
    selectedOption: integer('selected_option'),
    isCorrect: boolean('is_correct').notNull().default(false),
    marksAwarded: integer('marks_awarded').notNull().default(0),
  },
  (table) => [uniqueIndex('mock_answers_attempt_q_idx').on(table.attemptId, table.questionId)]
);

export const bookmarks = pgTable(
  'bookmarks',
  {
    id: text('id').primaryKey(),
    studentId: text('student_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    itemType: text('item_type').notNull(),
    itemId: text('item_id').notNull(),
    title: text('title').notNull(),
    subjectId: text('subject_id').references(() => subjects.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('bookmarks_student_item_idx').on(table.studentId, table.itemType, table.itemId)]
);

export const studyHistory = pgTable(
  'study_history',
  {
    id: text('id').primaryKey(),
    studentId: text('student_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    itemType: text('item_type').notNull(),
    itemId: text('item_id').notNull(),
    title: text('title').notNull(),
    subjectName: text('subject_name').notNull().default(''),
    lastAccessedAt: timestamp('last_accessed_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('study_history_student_item_idx').on(table.studentId, table.itemType, table.itemId)]
);

export const advertisements = pgTable('advertisements', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  imageUrl: text('image_url'),
  targetUrl: text('target_url'),
  placement: text('placement').notNull().default('dashboard_banner'),
  isEnabled: boolean('is_enabled').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  imageUrl: text('image_url'),
  targetScope: text('target_scope').notNull().default('all'),
  targetCourseId: text('target_course_id').references(() => courses.id, { onDelete: 'set null' }),
  targetSemesterId: text('target_semester_id').references(() => semesters.id, { onDelete: 'set null' }),
  createdBy: text('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  publishedAt: timestamp('published_at', { withTimezone: true }).defaultNow().notNull(),
});

export const notificationRecipients = pgTable(
  'notification_recipients',
  {
    id: text('id').primaryKey(),
    notificationId: text('notification_id')
      .notNull()
      .references(() => notifications.id, { onDelete: 'cascade' }),
    studentId: text('student_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    isRead: boolean('is_read').notNull().default(false),
    readAt: timestamp('read_at', { withTimezone: true }),
  },
  (table) => [uniqueIndex('notif_recipient_idx').on(table.notificationId, table.studentId)]
);

export const siteSettings = pgTable('site_settings', {
  id: text('id').primaryKey().default('global'),
  websiteName: text('website_name').notNull().default('Vishwasity'),
  logoUrl: text('logo_url'),
  faviconUrl: text('favicon_url'),
  tagline: text('tagline').notNull().default('Structured Clarity for Academic Excellence'),
  heroTitle: text('hero_title').notNull().default('Master every semester with precision'),
  websiteDescription: text('website_description')
    .notNull()
    .default('Curated notes, chapter-wise important questions, past papers, and timed mock assessments.'),
  primaryColor: text('primary_color').notNull().default('#2563EB'),
  secondaryColor: text('secondary_color').notNull().default('#4F46E5'),
  accentColor: text('accent_color').notNull().default('#0EA5E9'),
  backgroundColor: text('background_color').notNull().default('#F4F7FB'),
  themeMode: text('theme_mode').notNull().default('light'),
  typographyFont: text('typography_font').notNull().default('Plus Jakarta Sans'),
  cardAppearance: text('card_appearance').notNull().default('liquid_glass'),
  borderRadius: text('border_radius').notNull().default('16px'),
  bannerEnabled: boolean('banner_enabled').notNull().default(true),
  bannerText: text('banner_text')
    .notNull()
    .default('Mid-semester mock tests and updated unit notes are now live across all branches.'),
  bannerImageUrl: text('banner_image_url'),
  homepageSections: jsonb('homepage_sections')
    .$type<string[]>()
    .notNull()
    .default(['hero', 'quick_access', 'courses', 'recent', 'advertisements']),
  featureSearch: boolean('feature_search').notNull().default(true),
  featureNotes: boolean('feature_notes').notNull().default(true),
  featureImportantQuestions: boolean('feature_important_questions').notNull().default(true),
  featurePyq: boolean('feature_pyq').notNull().default(true),
  featureMockTests: boolean('feature_mock_tests').notNull().default(true),
  featureBookmarks: boolean('feature_bookmarks').notNull().default(true),
  featureAds: boolean('feature_ads').notNull().default(true),
  registrationOpen: boolean('registration_open').notNull().default(true),
  requireStudentApproval: boolean('require_student_approval').notNull().default(false),
  maintenanceMode: boolean('maintenance_mode').notNull().default(false),
  maintenanceMessage: text('maintenance_message')
    .notNull()
    .default('Vishwasity is undergoing scheduled academic updates. Please check back shortly.'),
  contactEmail: text('contact_email').notNull().default('support@vishwasity.edu'),
  footerText: text('footer_text').notNull().default('© 2026 Vishwasity Academic Platform. All rights reserved.'),
  socialLinks: jsonb('social_links')
    .$type<Array<{ label: string; url: string }>>()
    .notNull()
    .default([{ label: 'Academic Helpdesk', url: 'https://vishwasity.edu/help' }]),
  registrationFields: jsonb('registration_fields')
    .$type<Array<{ key: string; label: string; required: boolean }>>()
    .notNull()
    .default([{ key: 'roll_number', label: 'University Roll Number', required: false }]),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const navigationItems = pgTable('navigation_items', {
  id: text('id').primaryKey(),
  label: text('label').notNull(),
  routeKey: text('route_key').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  isEnabled: boolean('is_enabled').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const adminActivityLogs = pgTable('admin_activity_logs', {
  id: text('id').primaryKey(),
  adminId: text('admin_id').references(() => profiles.id, { onDelete: 'set null' }),
  adminEmail: text('admin_email').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  details: text('details').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const uploadedFiles = pgTable('uploaded_files', {
  id: text('id').primaryKey(),
  bucket: text('bucket').notNull(),
  filename: text('filename').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  content: bytea('content').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// Relations
export const coursesRelations = relations(courses, ({ many }) => ({
  semesters: many(semesters),
  subjects: many(subjects),
}));

export const semestersRelations = relations(semesters, ({ one, many }) => ({
  course: one(courses, { fields: [semesters.courseId], references: [courses.id] }),
  subjects: many(subjects),
}));

export const subjectsRelations = relations(subjects, ({ one, many }) => ({
  course: one(courses, { fields: [subjects.courseId], references: [courses.id] }),
  semester: one(semesters, { fields: [subjects.semesterId], references: [semesters.id] }),
  chapters: many(chapters),
}));
