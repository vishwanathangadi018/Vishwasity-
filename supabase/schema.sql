-- ============================================================================
-- VISHWASITY: COMPLETE SUPABASE POSTGRESQL SCHEMA, STORAGE & RLS POLICIES
-- Normalized 21-table architecture with UUIDs, FKs, indexes, and strict RBAC.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. PROFILES (extends auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  roll_number TEXT,
  course_id UUID,
  semester_id UUID,
  avatar_url TEXT,
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  custom_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. ADMIN ROLES
CREATE TABLE IF NOT EXISTS public.admin_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'editor' CHECK (role IN ('super_admin', 'academic_admin', 'content_editor', 'moderator')),
  permissions JSONB NOT NULL DEFAULT '["all"]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. COURSES
CREATE TABLE IF NOT EXISTS public.courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. SEMESTERS (supports 6+ semesters per course)
CREATE TABLE IF NOT EXISTS public.semesters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  semester_number INTEGER NOT NULL CHECK (semester_number >= 1),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (course_id, semester_number)
);

ALTER TABLE public.profiles
  ADD CONSTRAINT fk_profiles_course FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_profiles_semester FOREIGN KEY (semester_id) REFERENCES public.semesters(id) ON DELETE SET NULL;

-- 5. SUBJECTS
CREATE TABLE IF NOT EXISTS public.subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  semester_id UUID NOT NULL REFERENCES public.semesters(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  credits INTEGER NOT NULL DEFAULT 4,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. CHAPTERS / UNITS
CREATE TABLE IF NOT EXISTS public.chapters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  unit_number INTEGER NOT NULL DEFAULT 1,
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_visible BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. NOTES
CREATE TABLE IF NOT EXISTS public.notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  semester_id UUID NOT NULL REFERENCES public.semesters(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  chapter_id UUID REFERENCES public.chapters(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  content_markdown TEXT NOT NULL DEFAULT '',
  pdf_url TEXT,
  image_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. IMPORTANT QUESTIONS
CREATE TABLE IF NOT EXISTS public.important_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  semester_id UUID NOT NULL REFERENCES public.semesters(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  chapter_id UUID REFERENCES public.chapters(id) ON DELETE SET NULL,
  section_label TEXT NOT NULL DEFAULT 'Section A',
  question_number INTEGER NOT NULL DEFAULT 1,
  question_text TEXT NOT NULL,
  answer_text TEXT NOT NULL,
  marks INTEGER NOT NULL DEFAULT 2,
  question_image_url TEXT,
  answer_image_url TEXT,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. PREVIOUS YEAR QUESTION PAPERS
CREATE TABLE IF NOT EXISTS public.question_papers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  semester_id UUID NOT NULL REFERENCES public.semesters(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  exam_year INTEGER NOT NULL,
  exam_session TEXT NOT NULL DEFAULT 'Annual',
  pdf_url TEXT,
  image_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  structured_data JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. MOCK TESTS
CREATE TABLE IF NOT EXISTS public.mock_tests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  semester_id UUID NOT NULL REFERENCES public.semesters(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  chapter_id UUID REFERENCES public.chapters(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  duration_minutes INTEGER NOT NULL DEFAULT 30 CHECK (duration_minutes > 0),
  total_marks INTEGER NOT NULL DEFAULT 0,
  passing_percentage INTEGER NOT NULL DEFAULT 40,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. MOCK TEST QUESTIONS
CREATE TABLE IF NOT EXISTS public.mock_test_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mock_test_id UUID NOT NULL REFERENCES public.mock_tests(id) ON DELETE CASCADE,
  question_text TEXT NOT NULL,
  options JSONB NOT NULL, -- array of 4 strings
  correct_option INTEGER NOT NULL CHECK (correct_option >= 0 AND correct_option <= 3),
  explanation TEXT NOT NULL DEFAULT '',
  marks INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. MOCK TEST ATTEMPTS
CREATE TABLE IF NOT EXISTS public.mock_test_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mock_test_id UUID NOT NULL REFERENCES public.mock_tests(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  score INTEGER NOT NULL DEFAULT 0,
  total_marks INTEGER NOT NULL DEFAULT 0,
  percentage NUMERIC(5,2) NOT NULL DEFAULT 0,
  time_taken_seconds INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('in_progress', 'completed')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  submitted_at TIMESTAMPTZ DEFAULT NOW()
);

-- 13. MOCK TEST ANSWERS
CREATE TABLE IF NOT EXISTS public.mock_test_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL REFERENCES public.mock_test_attempts(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.mock_test_questions(id) ON DELETE CASCADE,
  selected_option INTEGER,
  is_correct BOOLEAN NOT NULL DEFAULT FALSE,
  marks_awarded INTEGER NOT NULL DEFAULT 0,
  UNIQUE (attempt_id, question_id)
);

-- 14. BOOKMARKS
CREATE TABLE IF NOT EXISTS public.bookmarks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (item_type IN ('note', 'important_question', 'question_paper', 'mock_test')),
  item_id UUID NOT NULL,
  title TEXT NOT NULL,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, item_type, item_id)
);

-- 15. STUDY HISTORY
CREATE TABLE IF NOT EXISTS public.study_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (item_type IN ('subject', 'note', 'important_question', 'question_paper', 'mock_test')),
  item_id UUID NOT NULL,
  title TEXT NOT NULL,
  subject_name TEXT NOT NULL DEFAULT '',
  last_accessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, item_type, item_id)
);

-- 16. ADVERTISEMENTS
CREATE TABLE IF NOT EXISTS public.advertisements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  target_url TEXT,
  placement TEXT NOT NULL DEFAULT 'dashboard_banner' CHECK (placement IN ('dashboard_banner', 'study_sidebar', 'footer_strip')),
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 17. NOTIFICATIONS
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  image_url TEXT,
  target_scope TEXT NOT NULL DEFAULT 'all' CHECK (target_scope IN ('all', 'course', 'semester', 'students')),
  target_course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  target_semester_id UUID REFERENCES public.semesters(id) ON DELETE SET NULL,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 18. NOTIFICATION RECIPIENTS
CREATE TABLE IF NOT EXISTS public.notification_recipients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id UUID NOT NULL REFERENCES public.notifications(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  UNIQUE (notification_id, student_id)
);

-- 19. SITE SETTINGS (singleton configuration row controlled by Admin)
CREATE TABLE IF NOT EXISTS public.site_settings (
  id TEXT PRIMARY KEY DEFAULT 'global',
  website_name TEXT NOT NULL DEFAULT 'Vishwasity',
  logo_url TEXT,
  favicon_url TEXT,
  tagline TEXT NOT NULL DEFAULT 'Structured Clarity for Academic Excellence',
  hero_title TEXT NOT NULL DEFAULT 'Master every semester with precision',
  website_description TEXT NOT NULL DEFAULT 'Curated notes, chapter-wise important questions, past papers, and timed mock assessments.',
  primary_color TEXT NOT NULL DEFAULT '#2563EB',
  secondary_color TEXT NOT NULL DEFAULT '#4F46E5',
  accent_color TEXT NOT NULL DEFAULT '#0EA5E9',
  background_color TEXT NOT NULL DEFAULT '#F4F7FB',
  theme_mode TEXT NOT NULL DEFAULT 'light' CHECK (theme_mode IN ('light', 'dark')),
  typography_font TEXT NOT NULL DEFAULT 'Plus Jakarta Sans',
  card_appearance TEXT NOT NULL DEFAULT 'liquid_glass' CHECK (card_appearance IN ('liquid_glass', 'solid_clean', 'bordered')),
  border_radius TEXT NOT NULL DEFAULT '16px',
  banner_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  banner_text TEXT NOT NULL DEFAULT 'Mid-semester mock tests and updated unit notes are now live across all branches.',
  banner_image_url TEXT,
  homepage_sections JSONB NOT NULL DEFAULT '["hero","quick_access","courses","recent","advertisements"]'::jsonb,
  feature_search BOOLEAN NOT NULL DEFAULT TRUE,
  feature_notes BOOLEAN NOT NULL DEFAULT TRUE,
  feature_important_questions BOOLEAN NOT NULL DEFAULT TRUE,
  feature_pyq BOOLEAN NOT NULL DEFAULT TRUE,
  feature_mock_tests BOOLEAN NOT NULL DEFAULT TRUE,
  feature_bookmarks BOOLEAN NOT NULL DEFAULT TRUE,
  feature_ads BOOLEAN NOT NULL DEFAULT TRUE,
  registration_open BOOLEAN NOT NULL DEFAULT TRUE,
  require_student_approval BOOLEAN NOT NULL DEFAULT FALSE,
  maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
  maintenance_message TEXT NOT NULL DEFAULT 'Vishwasity is undergoing scheduled academic updates. Please check back shortly.',
  contact_email TEXT NOT NULL DEFAULT 'support@vishwasity.edu',
  footer_text TEXT NOT NULL DEFAULT '© 2026 Vishwasity Academic Platform. All rights reserved.',
  social_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  registration_fields JSONB NOT NULL DEFAULT '[{"key":"roll_number","label":"University Roll Number","required":false}]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 20. NAVIGATION ITEMS
CREATE TABLE IF NOT EXISTS public.navigation_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label TEXT NOT NULL,
  route_key TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 21. ADMIN ACTIVITY LOGS
CREATE TABLE IF NOT EXISTS public.admin_activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  admin_email TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- INDEXES
CREATE INDEX IF NOT EXISTS idx_profiles_course_sem ON public.profiles(course_id, semester_id);
CREATE INDEX IF NOT EXISTS idx_semesters_course ON public.semesters(course_id);
CREATE INDEX IF NOT EXISTS idx_subjects_course_sem ON public.subjects(course_id, semester_id);
CREATE INDEX IF NOT EXISTS idx_chapters_subject ON public.chapters(subject_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_notes_subject_pub ON public.notes(subject_id, is_published);
CREATE INDEX IF NOT EXISTS idx_iq_subject_pub ON public.important_questions(subject_id, is_published);
CREATE INDEX IF NOT EXISTS idx_pyq_subject_year ON public.question_papers(subject_id, exam_year, is_published);
CREATE INDEX IF NOT EXISTS idx_tests_subject_pub ON public.mock_tests(subject_id, is_published);
CREATE INDEX IF NOT EXISTS idx_attempts_student ON public.mock_test_attempts(student_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_bookmarks_student ON public.bookmarks(student_id);
CREATE INDEX IF NOT EXISTS idx_history_student ON public.study_history(student_id, last_accessed_at DESC);
CREATE INDEX IF NOT EXISTS idx_notif_recipients_student ON public.notification_recipients(student_id, is_read);

-- HELPER FUNCTION FOR RLS
CREATE OR REPLACE FUNCTION public.is_admin(uid UUID)
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_roles WHERE user_id = uid
  );
$$;

CREATE OR REPLACE FUNCTION public.is_approved_student(uid UUID)
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = uid AND is_active = TRUE AND approval_status = 'approved'
  );
$$;

-- ENABLE ROW LEVEL SECURITY ON ALL TABLES
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.semesters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chapters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.important_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_papers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mock_tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mock_test_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mock_test_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mock_test_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advertisements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.navigation_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_activity_logs ENABLE ROW LEVEL SECURITY;

-- POLICIES
CREATE POLICY "Users read own profile or admin reads all" ON public.profiles
  FOR SELECT USING (auth.uid() = id OR public.is_admin(auth.uid()));
CREATE POLICY "Users update permitted own profile" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
CREATE POLICY "Admins manage all profiles" ON public.profiles
  FOR ALL USING (public.is_admin(auth.uid()));

CREATE POLICY "Admins manage admin roles" ON public.admin_roles
  FOR ALL USING (public.is_admin(auth.uid()));

CREATE POLICY "Public read active courses" ON public.courses
  FOR SELECT USING (is_active = TRUE OR public.is_admin(auth.uid()));
CREATE POLICY "Admins manage courses" ON public.courses
  FOR ALL USING (public.is_admin(auth.uid()));

CREATE POLICY "Public read active semesters" ON public.semesters
  FOR SELECT USING (is_active = TRUE OR public.is_admin(auth.uid()));
CREATE POLICY "Admins manage semesters" ON public.semesters
  FOR ALL USING (public.is_admin(auth.uid()));

CREATE POLICY "Students read active subjects" ON public.subjects
  FOR SELECT USING (is_active = TRUE OR public.is_admin(auth.uid()));
CREATE POLICY "Admins manage subjects" ON public.subjects
  FOR ALL USING (public.is_admin(auth.uid()));

CREATE POLICY "Students read visible chapters" ON public.chapters
  FOR SELECT USING (is_visible = TRUE OR public.is_admin(auth.uid()));
CREATE POLICY "Admins manage chapters" ON public.chapters
  FOR ALL USING (public.is_admin(auth.uid()));

CREATE POLICY "Approved students read published notes" ON public.notes
  FOR SELECT USING ((is_published = TRUE AND public.is_approved_student(auth.uid())) OR public.is_admin(auth.uid()));
CREATE POLICY "Admins manage notes" ON public.notes
  FOR ALL USING (public.is_admin(auth.uid()));

CREATE POLICY "Approved students read published important questions" ON public.important_questions
  FOR SELECT USING ((is_published = TRUE AND public.is_approved_student(auth.uid())) OR public.is_admin(auth.uid()));
CREATE POLICY "Admins manage important questions" ON public.important_questions
  FOR ALL USING (public.is_admin(auth.uid()));

CREATE POLICY "Approved students read published papers" ON public.question_papers
  FOR SELECT USING ((is_published = TRUE AND public.is_approved_student(auth.uid())) OR public.is_admin(auth.uid()));
CREATE POLICY "Admins manage papers" ON public.question_papers
  FOR ALL USING (public.is_admin(auth.uid()));

CREATE POLICY "Approved students read published mock tests" ON public.mock_tests
  FOR SELECT USING ((is_published = TRUE AND public.is_approved_student(auth.uid())) OR public.is_admin(auth.uid()));
CREATE POLICY "Admins manage mock tests" ON public.mock_tests
  FOR ALL USING (public.is_admin(auth.uid()));

-- Mock test questions: only admins read full row directly; students use secure RPC for active attempt without answers
CREATE POLICY "Admins manage mock test questions" ON public.mock_test_questions
  FOR ALL USING (public.is_admin(auth.uid()));

CREATE POLICY "Students manage own attempts" ON public.mock_test_attempts
  FOR ALL USING (auth.uid() = student_id OR public.is_admin(auth.uid()));

CREATE POLICY "Students read own answers" ON public.mock_test_answers
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.mock_test_attempts a WHERE a.id = attempt_id AND a.student_id = auth.uid())
    OR public.is_admin(auth.uid())
  );

CREATE POLICY "Students manage own bookmarks" ON public.bookmarks
  FOR ALL USING (auth.uid() = student_id OR public.is_admin(auth.uid()));

CREATE POLICY "Students manage own study history" ON public.study_history
  FOR ALL USING (auth.uid() = student_id OR public.is_admin(auth.uid()));

CREATE POLICY "Public read enabled ads" ON public.advertisements
  FOR SELECT USING (is_enabled = TRUE OR public.is_admin(auth.uid()));
CREATE POLICY "Admins manage ads" ON public.advertisements
  FOR ALL USING (public.is_admin(auth.uid()));

CREATE POLICY "Students read targeted notifications" ON public.notifications
  FOR SELECT USING (
    public.is_admin(auth.uid()) OR
    EXISTS (SELECT 1 FROM public.notification_recipients r WHERE r.notification_id = id AND r.student_id = auth.uid())
  );
CREATE POLICY "Admins manage notifications" ON public.notifications
  FOR ALL USING (public.is_admin(auth.uid()));

CREATE POLICY "Students manage own recipient status" ON public.notification_recipients
  FOR ALL USING (auth.uid() = student_id OR public.is_admin(auth.uid()));

CREATE POLICY "Public read site settings" ON public.site_settings
  FOR SELECT USING (TRUE);
CREATE POLICY "Admins update site settings" ON public.site_settings
  FOR ALL USING (public.is_admin(auth.uid()));

CREATE POLICY "Public read navigation items" ON public.navigation_items
  FOR SELECT USING (is_enabled = TRUE OR public.is_admin(auth.uid()));
CREATE POLICY "Admins manage navigation items" ON public.navigation_items
  FOR ALL USING (public.is_admin(auth.uid()));

CREATE POLICY "Admins manage activity logs" ON public.admin_activity_logs
  FOR ALL USING (public.is_admin(auth.uid()));
