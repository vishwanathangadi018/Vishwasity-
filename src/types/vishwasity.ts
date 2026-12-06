export type ApprovalStatus = 'pending' | 'approved' | 'rejected';
export type AdminRoleType = 'super_admin' | 'academic_admin' | 'content_editor' | 'moderator';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone?: string;
  roll_number?: string;
  course_id: string | null;
  semester_id: string | null;
  avatar_url?: string | null;
  approval_status: ApprovalStatus;
  is_active: boolean;
  email_verified: boolean;
  custom_fields: Record<string, string>;
  created_at: string;
  updated_at: string;
  course_name?: string;
  semester_name?: string;
  admin_role?: AdminRoleType | null;
}

export interface Course {
  id: string;
  name: string;
  code: string;
  description: string;
  image_url?: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  subject_names?: string[];
  published_notes_count?: number;
}

export interface Semester {
  id: string;
  course_id: string;
  name: string;
  semester_number: number;
  is_active: boolean;
  course_name?: string;
}

export interface Subject {
  id: string;
  course_id: string;
  semester_id: string;
  name: string;
  code: string;
  description: string;
  credits: number;
  is_active: boolean;
  sort_order: number;
  course_name?: string;
  semester_name?: string;
}

export interface Chapter {
  id: string;
  subject_id: string;
  title: string;
  unit_number: number;
  description: string;
  sort_order: number;
  is_visible: boolean;
}

export interface Note {
  id: string;
  course_id: string;
  semester_id: string;
  subject_id: string;
  chapter_id: string | null;
  title: string;
  description: string;
  content_markdown: string;
  pdf_url?: string | null;
  image_urls: string[];
  is_published: boolean;
  created_at: string;
  updated_at: string;
  chapter_title?: string;
  subject_name?: string;
}

export interface ImportantQuestion {
  id: string;
  course_id: string;
  semester_id: string;
  subject_id: string;
  chapter_id: string | null;
  section_label: string;
  question_number: number;
  question_text: string;
  answer_text: string;
  marks: number;
  question_image_url?: string | null;
  answer_image_url?: string | null;
  is_published: boolean;
  created_at: string;
  chapter_title?: string;
  subject_name?: string;
}

export interface QuestionPaper {
  id: string;
  course_id: string;
  semester_id: string;
  subject_id: string;
  title: string;
  exam_year: number;
  exam_session: string;
  pdf_url?: string | null;
  image_urls: string[];
  structured_data: Array<{ section: string; questions: string[] }>;
  is_published: boolean;
  created_at: string;
  subject_name?: string;
}

export interface MockTest {
  id: string;
  course_id: string;
  semester_id: string;
  subject_id: string;
  chapter_id: string | null;
  title: string;
  description: string;
  duration_minutes: number;
  total_marks: number;
  passing_percentage: number;
  is_published: boolean;
  question_count?: number;
  chapter_title?: string;
  subject_name?: string;
  created_at: string;
}

export interface MockTestQuestion {
  id: string;
  mock_test_id: string;
  question_text: string;
  options: string[];
  correct_option?: number; // stripped on student pre-submission endpoints
  explanation?: string;    // stripped on student pre-submission endpoints
  marks: number;
  sort_order: number;
}

export interface MockTestAttempt {
  id: string;
  mock_test_id: string;
  mock_test_title?: string;
  subject_name?: string;
  student_id: string;
  score: number;
  total_marks: number;
  percentage: number;
  time_taken_seconds: number;
  status: 'in_progress' | 'completed';
  started_at: string;
  submitted_at: string;
}

export interface GradedQuestionReview {
  question_id: string;
  question_text: string;
  options: string[];
  selected_option: number | null;
  correct_option: number;
  explanation: string;
  is_correct: boolean;
  marks: number;
  marks_awarded: number;
}

export interface Bookmark {
  id: string;
  student_id: string;
  item_type: 'note' | 'important_question' | 'question_paper' | 'mock_test';
  item_id: string;
  title: string;
  subject_id: string | null;
  created_at: string;
}

export interface StudyHistoryItem {
  id: string;
  student_id: string;
  item_type: 'subject' | 'note' | 'important_question' | 'question_paper' | 'mock_test';
  item_id: string;
  title: string;
  subject_name: string;
  last_accessed_at: string;
}

export interface Advertisement {
  id: string;
  title: string;
  description: string;
  image_url?: string | null;
  target_url?: string | null;
  placement: 'dashboard_banner' | 'study_sidebar' | 'footer_strip';
  is_enabled: boolean;
  sort_order: number;
}

export interface StudentNotification {
  id: string;
  title: string;
  message: string;
  image_url?: string | null;
  target_scope: 'all' | 'course' | 'semester' | 'students';
  target_course_id?: string | null;
  target_semester_id?: string | null;
  published_at: string;
  is_read?: boolean;
  read_at?: string | null;
  recipient_count?: number;
  read_count?: number;
}

export interface RegistrationFieldConfig {
  key: string;
  label: string;
  required: boolean;
}

export interface SiteSettings {
  id: string;
  website_name: string;
  logo_url: string | null;
  favicon_url: string | null;
  tagline: string;
  hero_title: string;
  website_description: string;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  background_color: string;
  theme_mode: 'light' | 'dark';
  typography_font: string;
  card_appearance: 'liquid_glass' | 'solid_clean' | 'bordered';
  border_radius: string;
  banner_enabled: boolean;
  banner_text: string;
  banner_image_url: string | null;
  homepage_sections: string[];
  feature_search: boolean;
  feature_notes: boolean;
  feature_important_questions: boolean;
  feature_pyq: boolean;
  feature_mock_tests: boolean;
  feature_bookmarks: boolean;
  feature_ads: boolean;
  registration_open: boolean;
  require_student_approval: boolean;
  maintenance_mode: boolean;
  maintenance_message: string;
  contact_email: string;
  footer_text: string;
  social_links: Array<{ label: string; url: string }>;
  registration_fields: RegistrationFieldConfig[];
  updated_at: string;
}

export interface NavigationItem {
  id: string;
  label: string;
  route_key: string;
  sort_order: number;
  is_enabled: boolean;
}

export interface AdminActivityLog {
  id: string;
  admin_id: string | null;
  admin_email: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: string;
  created_at: string;
}
