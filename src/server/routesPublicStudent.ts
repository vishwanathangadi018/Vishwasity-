import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { and, asc, count, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  advertisements,
  chapters,
  courses,
  importantQuestions,
  mockTestAnswers,
  mockTestAttempts,
  mockTestQuestions,
  mockTests,
  navigationItems,
  notes,
  notificationRecipients,
  notifications,
  profiles,
  questionPapers,
  semesters,
  studyHistory,
  subjects,
  bookmarks,
} from '../db/schema.ts';
import {
  ensureSeeded,
  formatProfileRow,
  getProfileWithRelations,
  getSiteSettings,
} from '../db/users.ts';
import {
  extractBearer,
  requireStudent,
  verifyFirebaseBearer,
  type AuthedRequest,
} from '../middleware/auth.ts';
import { evaluateMockTestSubmission } from '../utils/academicLogic.ts';
import { generateUuid, hashPassword, signSessionToken, verifyPassword } from './auth.ts';
import { broadcastSync } from './realtime.ts';

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch((err) => {
      console.error('Student API error:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'An internal server error occurred. Please try again.' });
      }
    });
  };
}

export const publicStudentRouter = Router();

// PUBLIC BOOTSTRAP
publicStudentRouter.get(
  '/public/bootstrap',
  asyncHandler(async (_req, res) => {
    const settings = await getSiteSettings();

    const navRows = await db
      .select()
      .from(navigationItems)
      .where(eq(navigationItems.isEnabled, true))
      .orderBy(asc(navigationItems.sortOrder));

    const courseRows = await db
      .select()
      .from(courses)
      .where(eq(courses.isActive, true))
      .orderBy(asc(courses.sortOrder), asc(courses.name));

    const semRows = await db
      .select({
        semester: semesters,
        courseName: courses.name,
      })
      .from(semesters)
      .innerJoin(courses, eq(courses.id, semesters.courseId))
      .where(and(eq(semesters.isActive, true), eq(courses.isActive, true)))
      .orderBy(asc(semesters.semesterNumber));

    const adRows = settings.feature_ads
      ? await db
          .select()
          .from(advertisements)
          .where(eq(advertisements.isEnabled, true))
          .orderBy(asc(advertisements.sortOrder))
      : [];

    const activeSubjects = await db
      .select({ courseId: subjects.courseId, name: subjects.name })
      .from(subjects)
      .where(eq(subjects.isActive, true))
      .orderBy(asc(subjects.sortOrder), asc(subjects.name));

    const publishedNoteCounts = await db
      .select({ courseId: notes.courseId, cnt: count() })
      .from(notes)
      .where(eq(notes.isPublished, true))
      .groupBy(notes.courseId);

    const subjectsByCourse = new Map<string, string[]>();
    for (const s of activeSubjects) {
      const list = subjectsByCourse.get(s.courseId) || [];
      list.push(s.name);
      subjectsByCourse.set(s.courseId, list);
    }
    const notesCountByCourse = new Map(publishedNoteCounts.map((r) => [r.courseId, Number(r.cnt)]));

    res.json({
      settings,
      navigation: navRows.map((n) => ({
        id: n.id,
        label: n.label,
        route_key: n.routeKey,
        sort_order: n.sortOrder,
        is_enabled: n.isEnabled,
      })),
      courses: courseRows.map((c) => ({
        id: c.id,
        name: c.name,
        code: c.code,
        description: c.description,
        image_url: c.imageUrl,
        is_active: c.isActive,
        sort_order: c.sortOrder,
        created_at: c.createdAt.toISOString(),
        updated_at: c.updatedAt.toISOString(),
        subject_names: subjectsByCourse.get(c.id) || [],
        published_notes_count: notesCountByCourse.get(c.id) || 0,
      })),
      semesters: semRows.map(({ semester: s, courseName }) => ({
        id: s.id,
        course_id: s.courseId,
        name: s.name,
        semester_number: s.semesterNumber,
        is_active: s.isActive,
        course_name: courseName,
      })),
      advertisements: adRows.map((a) => ({
        id: a.id,
        title: a.title,
        description: a.description,
        image_url: a.imageUrl,
        target_url: a.targetUrl,
        placement: a.placement as 'dashboard_banner' | 'study_sidebar' | 'footer_strip',
        is_enabled: a.isEnabled,
        sort_order: a.sortOrder,
      })),
    });
  })
);

// FIREBASE GOOGLE SIGN-IN SESSION SYNC FOR STUDENTS
publicStudentRouter.post(
  '/auth/firebase-session',
  asyncHandler(async (req, res) => {
    const settings = await getSiteSettings();
    const bearer = extractBearer(req);
    if (!bearer) {
      res.status(401).json({ error: 'Firebase ID token is required.' });
      return;
    }

    const decoded = await verifyFirebaseBearer(bearer);
    if (!decoded || !decoded.email) {
      res.status(401).json({ error: 'Invalid or expired Google sign-in token.' });
      return;
    }

    const normalizedEmail = decoded.email.toLowerCase();
    let existing = (await db.select().from(profiles).where(eq(profiles.uid, decoded.uid)).limit(1))[0];
    if (!existing) {
      existing = (await db.select().from(profiles).where(eq(profiles.email, normalizedEmail)).limit(1))[0];
      if (existing) {
        const updated = await db
          .update(profiles)
          .set({ uid: decoded.uid, emailVerified: Boolean(decoded.email_verified), updatedAt: new Date() })
          .where(eq(profiles.id, existing.id))
          .returning();
        existing = updated[0];
      }
    }

    if (existing) {
      if (!existing.isActive) {
        res.status(403).json({ error: 'This student account is currently deactivated. Contact your administrator.' });
        return;
      }
      if (existing.approvalStatus === 'rejected') {
        res.status(403).json({ error: 'Your registration request was declined by the administrator.' });
        return;
      }
      if (existing.approvalStatus === 'pending') {
        res.status(403).json({
          error: 'Your account is pending administrator approval.',
          code: 'PENDING_APPROVAL',
        });
        return;
      }
      const profile = await getProfileWithRelations(existing.id);
      res.json({ token: bearer, profile });
      return;
    }

    // New student via Google Sign-In
    if (!settings.registration_open) {
      res.status(403).json({ error: 'Student registrations are currently closed by the administrator.' });
      return;
    }

    const { course_id, semester_id, phone, roll_number, full_name, custom_fields } = req.body ?? {};
    if (!course_id || !semester_id) {
      res.json({
        needsOnboarding: true,
        email: normalizedEmail,
        full_name: decoded.name || normalizedEmail.split('@')[0],
      });
      return;
    }

    const validCourse = await db
      .select({ id: courses.id })
      .from(courses)
      .where(and(eq(courses.id, String(course_id)), eq(courses.isActive, true)))
      .limit(1);
    const validSem = await db
      .select({ id: semesters.id })
      .from(semesters)
      .where(
        and(
          eq(semesters.id, String(semester_id)),
          eq(semesters.courseId, String(course_id)),
          eq(semesters.isActive, true)
        )
      )
      .limit(1);

    if (!validCourse[0] || !validSem[0]) {
      res.status(400).json({ error: 'Selected course or semester is invalid or inactive.' });
      return;
    }

    const customObj = (custom_fields && typeof custom_fields === 'object' ? custom_fields : {}) as Record<string, string>;
    for (const field of settings.registration_fields) {
      if (field.required) {
        const val = field.key === 'roll_number' ? roll_number : field.key === 'phone' ? phone : customObj[field.key];
        if (!val || String(val).trim().length === 0) {
          res.status(400).json({ error: `${field.label} is required.` });
          return;
        }
      }
    }

    const id = generateUuid();
    const approvalStatus = settings.require_student_approval ? 'pending' : 'approved';
    await db.insert(profiles).values({
      id,
      uid: decoded.uid,
      fullName: String(full_name || decoded.name || normalizedEmail.split('@')[0]).trim(),
      email: normalizedEmail,
      passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
      phone: typeof phone === 'string' ? phone.trim() : '',
      rollNumber: typeof roll_number === 'string' ? roll_number.trim() : '',
      courseId: String(course_id),
      semesterId: String(semester_id),
      approvalStatus,
      isActive: true,
      emailVerified: Boolean(decoded.email_verified),
      customFields: customObj,
    });

    broadcastSync('students', 'registered');
    const profile = await getProfileWithRelations(id);

    if (approvalStatus === 'pending') {
      res.status(201).json({
        approval_status: 'pending',
        message: 'Registration submitted! Your account is awaiting administrator approval.',
        token: null,
        profile,
      });
      return;
    }

    res.status(201).json({
      approval_status: 'approved',
      token: bearer,
      profile,
    });
  })
);

// STUDENT REGISTRATION
publicStudentRouter.post(
  '/auth/register',
  asyncHandler(async (req, res) => {
    const settings = await getSiteSettings();
    if (!settings.registration_open) {
      res.status(403).json({ error: 'Student registrations are currently closed by the administrator.' });
      return;
    }

    const { full_name, email, password, phone, roll_number, course_id, semester_id, custom_fields } = req.body ?? {};
    if (!full_name || typeof full_name !== 'string' || full_name.trim().length < 2) {
      res.status(400).json({ error: 'Please provide your full name (at least 2 characters).' });
      return;
    }
    if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (!password || typeof password !== 'string' || password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      return;
    }
    if (!course_id || !semester_id) {
      res.status(400).json({ error: 'Please select both your course and semester.' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(eq(profiles.email, normalizedEmail))
      .limit(1);
    if (existing[0]) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const course = await db
      .select({ id: courses.id })
      .from(courses)
      .where(and(eq(courses.id, String(course_id)), eq(courses.isActive, true)))
      .limit(1);
    const semester = await db
      .select({ id: semesters.id })
      .from(semesters)
      .where(
        and(
          eq(semesters.id, String(semester_id)),
          eq(semesters.courseId, String(course_id)),
          eq(semesters.isActive, true)
        )
      )
      .limit(1);

    if (!course[0] || !semester[0]) {
      res.status(400).json({ error: 'Selected course or semester is invalid or inactive.' });
      return;
    }

    const customObj = (custom_fields && typeof custom_fields === 'object' ? custom_fields : {}) as Record<string, string>;
    for (const field of settings.registration_fields) {
      if (field.required) {
        const val = field.key === 'roll_number' ? roll_number : field.key === 'phone' ? phone : customObj[field.key];
        if (!val || String(val).trim().length === 0) {
          res.status(400).json({ error: `${field.label} is required.` });
          return;
        }
      }
    }

    const id = generateUuid();
    const approvalStatus = settings.require_student_approval ? 'pending' : 'approved';
    const verificationToken = crypto.randomBytes(16).toString('hex');

    await db.insert(profiles).values({
      id,
      fullName: full_name.trim(),
      email: normalizedEmail,
      passwordHash: hashPassword(password),
      phone: typeof phone === 'string' ? phone.trim() : '',
      rollNumber: typeof roll_number === 'string' ? roll_number.trim() : '',
      courseId: String(course_id),
      semesterId: String(semester_id),
      approvalStatus,
      isActive: true,
      emailVerified: false,
      verificationToken,
      customFields: customObj,
    });

    broadcastSync('students', 'registered');

    const token =
      approvalStatus === 'approved'
        ? signSessionToken({ sub: id, email: normalizedEmail, scope: 'student' })
        : null;

    const profile = await getProfileWithRelations(id);
    res.status(201).json({
      message:
        approvalStatus === 'pending'
          ? 'Registration submitted! Your account is awaiting administrator approval.'
          : 'Registration successful. Please verify your email using the verification token.',
      approval_status: approvalStatus,
      verification_token: verificationToken,
      token,
      profile,
    });
  })
);

// EMAIL VERIFICATION
publicStudentRouter.post(
  '/auth/verify-email',
  asyncHandler(async (req, res) => {
    await ensureSeeded();
    const { email, token } = req.body ?? {};
    if (!email || !token) {
      res.status(400).json({ error: 'Email and verification token are required.' });
      return;
    }
    const rows = await db
      .select({ id: profiles.id, verificationToken: profiles.verificationToken })
      .from(profiles)
      .where(eq(profiles.email, String(email).trim().toLowerCase()))
      .limit(1);

    const row = rows[0];
    if (!row || row.verificationToken !== String(token).trim()) {
      res.status(400).json({ error: 'Invalid verification token.' });
      return;
    }

    await db
      .update(profiles)
      .set({ emailVerified: true, verificationToken: null, updatedAt: new Date() })
      .where(eq(profiles.id, row.id));

    res.json({ ok: true, message: 'Email address verified successfully.' });
  })
);

// STUDENT LOGIN
publicStudentRouter.post(
  '/auth/login',
  asyncHandler(async (req, res) => {
    await ensureSeeded();
    const { email, password } = req.body ?? {};
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const rows = await db
      .select({
        profile: profiles,
        courseName: courses.name,
        semesterName: semesters.name,
      })
      .from(profiles)
      .leftJoin(courses, eq(courses.id, profiles.courseId))
      .leftJoin(semesters, eq(semesters.id, profiles.semesterId))
      .where(eq(profiles.email, String(email).trim().toLowerCase()))
      .limit(1);

    const match = rows[0];
    if (!match || !verifyPassword(String(password), match.profile.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const row = match.profile;
    if (!row.isActive) {
      res.status(403).json({ error: 'This student account is currently deactivated. Contact your administrator.' });
      return;
    }
    if (row.approvalStatus === 'rejected') {
      res.status(403).json({ error: 'Your registration request was declined by the administrator.' });
      return;
    }
    if (row.approvalStatus === 'pending') {
      res.status(403).json({
        error: 'Your account is pending administrator approval.',
        code: 'PENDING_APPROVAL',
      });
      return;
    }

    const token = signSessionToken({ sub: row.id, email: row.email, scope: 'student' });
    res.json({ token, profile: formatProfileRow(row, match.courseName, match.semesterName) });
  })
);

// FORGOT & RESET PASSWORD
publicStudentRouter.post(
  '/auth/forgot-password',
  asyncHandler(async (req, res) => {
    await ensureSeeded();
    const { email } = req.body ?? {};
    if (!email || typeof email !== 'string') {
      res.status(400).json({ error: 'Please enter your registered email address.' });
      return;
    }
    const normalized = email.trim().toLowerCase();
    const rows = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.email, normalized)).limit(1);
    if (!rows[0]) {
      res.json({ ok: true, message: 'If an account matches this email, a reset code has been generated.' });
      return;
    }
    const resetToken = crypto.randomInt(100000, 999999).toString();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    await db
      .update(profiles)
      .set({ resetToken, resetTokenExpiresAt: expiresAt })
      .where(eq(profiles.id, rows[0].id));

    res.json({
      ok: true,
      message: 'Password reset code generated (valid for 15 minutes).',
      demo_reset_code: resetToken,
    });
  })
);

publicStudentRouter.post(
  '/auth/reset-password',
  asyncHandler(async (req, res) => {
    await ensureSeeded();
    const { email, code, new_password } = req.body ?? {};
    if (!email || !code || !new_password || String(new_password).length < 6) {
      res.status(400).json({ error: 'Valid email, 6-digit reset code, and new password (min 6 chars) are required.' });
      return;
    }

    const rows = await db
      .select({
        id: profiles.id,
        resetToken: profiles.resetToken,
        resetTokenExpiresAt: profiles.resetTokenExpiresAt,
      })
      .from(profiles)
      .where(eq(profiles.email, String(email).trim().toLowerCase()))
      .limit(1);

    const user = rows[0];
    if (
      !user ||
      !user.resetToken ||
      user.resetToken !== String(code).trim() ||
      !user.resetTokenExpiresAt ||
      new Date(user.resetTokenExpiresAt).getTime() < Date.now()
    ) {
      res.status(400).json({ error: 'Invalid or expired reset code.' });
      return;
    }

    await db
      .update(profiles)
      .set({
        passwordHash: hashPassword(String(new_password)),
        resetToken: null,
        resetTokenExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, user.id));

    res.json({ ok: true, message: 'Password updated successfully. You can now log in.' });
  })
);

// AUTHENTICATED PROFILE
publicStudentRouter.get(
  '/auth/me',
  requireStudent,
  asyncHandler(async (req: AuthedRequest, res) => {
    const profile = await getProfileWithRelations(req.user!.id);
    res.json({ profile });
  })
);

publicStudentRouter.patch(
  '/auth/profile',
  requireStudent,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { full_name, phone, roll_number, course_id, semester_id } = req.body ?? {};
    if (!full_name || typeof full_name !== 'string' || full_name.trim().length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    if (course_id && semester_id) {
      const validSem = await db
        .select({ id: semesters.id })
        .from(semesters)
        .where(
          and(
            eq(semesters.id, String(semester_id)),
            eq(semesters.courseId, String(course_id)),
            eq(semesters.isActive, true)
          )
        )
        .limit(1);
      if (!validSem[0]) {
        res.status(400).json({ error: 'Selected course and semester combination is invalid.' });
        return;
      }
    }

    const currentRows = await db.select().from(profiles).where(eq(profiles.id, req.user!.id)).limit(1);
    const current = currentRows[0];
    await db
      .update(profiles)
      .set({
        fullName: full_name.trim(),
        phone: typeof phone === 'string' ? phone.trim() : current.phone,
        rollNumber: typeof roll_number === 'string' ? roll_number.trim() : current.rollNumber,
        courseId: course_id ? String(course_id) : current.courseId,
        semesterId: semester_id ? String(semester_id) : current.semesterId,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, req.user!.id));

    const profile = await getProfileWithRelations(req.user!.id);
    res.json({ profile });
  })
);

publicStudentRouter.post(
  '/auth/change-password',
  requireStudent,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { current_password, new_password } = req.body ?? {};
    if (!current_password || !new_password || String(new_password).length < 6) {
      res.status(400).json({ error: 'Current password and new password (min 6 characters) are required.' });
      return;
    }
    const userRows = await db
      .select({ passwordHash: profiles.passwordHash })
      .from(profiles)
      .where(eq(profiles.id, req.user!.id))
      .limit(1);

    if (!userRows[0] || !verifyPassword(String(current_password), userRows[0].passwordHash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }
    await db
      .update(profiles)
      .set({ passwordHash: hashPassword(String(new_password)), updatedAt: new Date() })
      .where(eq(profiles.id, req.user!.id));

    res.json({ ok: true, message: 'Password updated successfully.' });
  })
);

// STUDENT LEARNING DASHBOARD
publicStudentRouter.get(
  '/student/dashboard',
  requireStudent,
  asyncHandler(async (req: AuthedRequest, res) => {
    const settings = await getSiteSettings();
    if (settings.maintenance_mode) {
      res.status(503).json({ error: settings.maintenance_message, maintenance: true });
      return;
    }

    let profile = await getProfileWithRelations(req.user!.id);
    if (!profile) {
      res.status(404).json({ error: 'Profile not found.' });
      return;
    }

    // Reconcile orphaned course/semester assignments (e.g. if admin replaced old courses/semesters)
    let needsReconcile = !profile.course_id || !profile.semester_id;
    if (!needsReconcile && profile.course_id && profile.semester_id) {
      const validSem = await db
        .select({ id: semesters.id })
        .from(semesters)
        .innerJoin(courses, and(eq(courses.id, semesters.courseId), eq(courses.isActive, true)))
        .where(
          and(
            eq(semesters.id, profile.semester_id),
            eq(semesters.courseId, profile.course_id),
            eq(semesters.isActive, true)
          )
        )
        .limit(1);
      if (!validSem[0]) {
        needsReconcile = true;
      }
    }

    if (needsReconcile) {
      const firstActive = await db
        .select({ courseId: courses.id, semesterId: semesters.id })
        .from(semesters)
        .innerJoin(courses, and(eq(courses.id, semesters.courseId), eq(courses.isActive, true)))
        .where(eq(semesters.isActive, true))
        .orderBy(asc(courses.sortOrder), asc(semesters.semesterNumber))
        .limit(1);
      if (firstActive[0]) {
        await db
          .update(profiles)
          .set({
            courseId: firstActive[0].courseId,
            semesterId: firstActive[0].semesterId,
            updatedAt: new Date(),
          })
          .where(eq(profiles.id, profile.id));
        profile = (await getProfileWithRelations(profile.id)) || profile;
      }
    }

    const courseId = profile.course_id;
    const semesterId = profile.semester_id;

    let subjectList: Array<Record<string, unknown>> = [];
    if (courseId && semesterId) {
      const activeSubs = await db
        .select({ sub: subjects })
        .from(subjects)
        .innerJoin(courses, and(eq(courses.id, subjects.courseId), eq(courses.isActive, true)))
        .innerJoin(semesters, and(eq(semesters.id, subjects.semesterId), eq(semesters.isActive, true)))
        .where(and(eq(subjects.courseId, courseId), eq(subjects.semesterId, semesterId), eq(subjects.isActive, true)))
        .orderBy(asc(subjects.sortOrder), asc(subjects.name));

      const noteCounts = await db
        .select({ subjectId: notes.subjectId, cnt: count() })
        .from(notes)
        .where(and(eq(notes.courseId, courseId), eq(notes.semesterId, semesterId), eq(notes.isPublished, true)))
        .groupBy(notes.subjectId);
      const iqCounts = await db
        .select({ subjectId: importantQuestions.subjectId, cnt: count() })
        .from(importantQuestions)
        .where(
          and(
            eq(importantQuestions.courseId, courseId),
            eq(importantQuestions.semesterId, semesterId),
            eq(importantQuestions.isPublished, true)
          )
        )
        .groupBy(importantQuestions.subjectId);
      const pyqCounts = await db
        .select({ subjectId: questionPapers.subjectId, cnt: count() })
        .from(questionPapers)
        .where(
          and(
            eq(questionPapers.courseId, courseId),
            eq(questionPapers.semesterId, semesterId),
            eq(questionPapers.isPublished, true)
          )
        )
        .groupBy(questionPapers.subjectId);
      const mtCounts = await db
        .select({ subjectId: mockTests.subjectId, cnt: count() })
        .from(mockTests)
        .where(
          and(
            eq(mockTests.courseId, courseId),
            eq(mockTests.semesterId, semesterId),
            eq(mockTests.isPublished, true)
          )
        )
        .groupBy(mockTests.subjectId);

      const mapCount = (rows: Array<{ subjectId: string; cnt: number }>) =>
        new Map(rows.map((r) => [r.subjectId, Number(r.cnt)]));
      const nMap = mapCount(noteCounts);
      const iqMap = mapCount(iqCounts);
      const pyqMap = mapCount(pyqCounts);
      const mtMap = mapCount(mtCounts);

      subjectList = activeSubs.map(({ sub }) => ({
        id: sub.id,
        course_id: sub.courseId,
        semester_id: sub.semesterId,
        name: sub.name,
        code: sub.code,
        description: sub.description,
        credits: sub.credits,
        is_active: sub.isActive,
        sort_order: sub.sortOrder,
        notes_count: nMap.get(sub.id) || 0,
        iq_count: iqMap.get(sub.id) || 0,
        pyq_count: pyqMap.get(sub.id) || 0,
        mock_test_count: mtMap.get(sub.id) || 0,
      }));
    }

    const bookmarkRows = settings.feature_bookmarks
      ? await db
          .select()
          .from(bookmarks)
          .where(eq(bookmarks.studentId, req.user!.id))
          .orderBy(desc(bookmarks.createdAt))
          .limit(20)
      : [];

    const historyRows = await db
      .select()
      .from(studyHistory)
      .where(eq(studyHistory.studentId, req.user!.id))
      .orderBy(desc(studyHistory.lastAccessedAt))
      .limit(8);

    const unreadRows = await db
      .select({ cnt: count() })
      .from(notificationRecipients)
      .where(and(eq(notificationRecipients.studentId, req.user!.id), eq(notificationRecipients.isRead, false)));

    const recentAttemptRows = settings.feature_mock_tests
      ? await db
          .select({
            attempt: mockTestAttempts,
            mockTestTitle: mockTests.title,
            subjectName: subjects.name,
          })
          .from(mockTestAttempts)
          .innerJoin(mockTests, eq(mockTests.id, mockTestAttempts.mockTestId))
          .innerJoin(subjects, eq(subjects.id, mockTests.subjectId))
          .where(eq(mockTestAttempts.studentId, req.user!.id))
          .orderBy(desc(mockTestAttempts.submittedAt))
          .limit(10)
      : [];

    let mockTestList: Array<Record<string, unknown>> = [];
    if (settings.feature_mock_tests && courseId && semesterId) {
      const mtRows = await db
        .select({
          test: mockTests,
          subjectName: subjects.name,
          chapterTitle: chapters.title,
        })
        .from(mockTests)
        .innerJoin(subjects, and(eq(subjects.id, mockTests.subjectId), eq(subjects.isActive, true)))
        .leftJoin(chapters, eq(chapters.id, mockTests.chapterId))
        .where(
          and(
            eq(mockTests.courseId, courseId),
            eq(mockTests.semesterId, semesterId),
            eq(mockTests.isPublished, true)
          )
        )
        .orderBy(desc(mockTests.createdAt));

      const qCounts = await db
        .select({ mockTestId: mockTestQuestions.mockTestId, cnt: count() })
        .from(mockTestQuestions)
        .groupBy(mockTestQuestions.mockTestId);
      const qMap = new Map(qCounts.map((r) => [r.mockTestId, Number(r.cnt)]));

      mockTestList = mtRows.map(({ test, subjectName, chapterTitle }) => ({
        id: test.id,
        course_id: test.courseId,
        semester_id: test.semesterId,
        subject_id: test.subjectId,
        chapter_id: test.chapterId,
        title: test.title,
        description: test.description,
        duration_minutes: test.durationMinutes,
        total_marks: test.totalMarks,
        passing_percentage: test.passingPercentage,
        is_published: test.isPublished,
        subject_name: subjectName,
        chapter_title: chapterTitle,
        question_count: qMap.get(test.id) || 0,
      }));
    }

    res.json({
      profile,
      subjects: subjectList,
      bookmarks: bookmarkRows.map((b) => ({
        id: b.id,
        student_id: b.studentId,
        item_type: b.itemType,
        item_id: b.itemId,
        title: b.title,
        subject_id: b.subjectId,
        created_at: b.createdAt.toISOString(),
      })),
      studyHistory: historyRows.map((h) => ({
        id: h.id,
        student_id: h.studentId,
        item_type: h.itemType,
        item_id: h.itemId,
        title: h.title,
        subject_name: h.subjectName,
        last_accessed_at: h.lastAccessedAt.toISOString(),
      })),
      unreadNotifications: Number(unreadRows[0]?.cnt || 0),
      recentAttempts: recentAttemptRows.map(({ attempt: a, mockTestTitle, subjectName }) => ({
        id: a.id,
        mock_test_id: a.mockTestId,
        student_id: a.studentId,
        score: a.score,
        total_marks: a.totalMarks,
        percentage: a.percentage,
        time_taken_seconds: a.timeTakenSeconds,
        status: a.status,
        started_at: a.startedAt.toISOString(),
        submitted_at: a.submittedAt.toISOString(),
        mock_test_title: mockTestTitle,
        subject_name: subjectName,
      })),
      mockTests: mockTestList,
    });
  })
);

// SUBJECT STUDY HUB
publicStudentRouter.get(
  '/student/subjects/:id',
  requireStudent,
  asyncHandler(async (req: AuthedRequest, res) => {
    const settings = await getSiteSettings();
    if (settings.maintenance_mode) {
      res.status(503).json({ error: settings.maintenance_message, maintenance: true });
      return;
    }

    const profRows = await db
      .select({ courseId: profiles.courseId, semesterId: profiles.semesterId })
      .from(profiles)
      .where(eq(profiles.id, req.user!.id))
      .limit(1);
    const prof = profRows[0];

    const subjectId = String(req.params.id);
    const subRows = await db
      .select({
        sub: subjects,
        courseName: courses.name,
        semesterName: semesters.name,
      })
      .from(subjects)
      .innerJoin(courses, and(eq(courses.id, subjects.courseId), eq(courses.isActive, true)))
      .innerJoin(semesters, and(eq(semesters.id, subjects.semesterId), eq(semesters.isActive, true)))
      .where(and(eq(subjects.id, subjectId), eq(subjects.isActive, true)))
      .limit(1);

    const subMatch = subRows[0];
    if (!subMatch) {
      res.status(404).json({ error: 'Subject not found or currently inactive.' });
      return;
    }
    if (subMatch.sub.courseId !== prof?.courseId || subMatch.sub.semesterId !== prof?.semesterId) {
      res.status(403).json({ error: 'This subject belongs to a different course or semester.' });
      return;
    }

    const chRows = await db
      .select()
      .from(chapters)
      .where(and(eq(chapters.subjectId, subjectId), eq(chapters.isVisible, true)))
      .orderBy(asc(chapters.sortOrder), asc(chapters.unitNumber));

    const noteRows = settings.feature_notes
      ? await db
          .select({ note: notes, chapterTitle: chapters.title, chSort: chapters.sortOrder })
          .from(notes)
          .leftJoin(chapters, eq(chapters.id, notes.chapterId))
          .where(and(eq(notes.subjectId, subjectId), eq(notes.isPublished, true)))
          .orderBy(sql`COALESCE(${chapters.sortOrder}, 999) ASC`, desc(notes.createdAt))
      : [];

    const iqRows = settings.feature_important_questions
      ? await db
          .select({ iq: importantQuestions, chapterTitle: chapters.title })
          .from(importantQuestions)
          .leftJoin(chapters, eq(chapters.id, importantQuestions.chapterId))
          .where(and(eq(importantQuestions.subjectId, subjectId), eq(importantQuestions.isPublished, true)))
          .orderBy(
            sql`COALESCE(${chapters.sortOrder}, 999) ASC`,
            asc(importantQuestions.marks),
            asc(importantQuestions.questionNumber)
          )
      : [];

    const paperRows = settings.feature_pyq
      ? await db
          .select()
          .from(questionPapers)
          .where(and(eq(questionPapers.subjectId, subjectId), eq(questionPapers.isPublished, true)))
          .orderBy(desc(questionPapers.examYear), asc(questionPapers.title))
      : [];

    const testRows = settings.feature_mock_tests
      ? await db
          .select({ test: mockTests, chapterTitle: chapters.title })
          .from(mockTests)
          .leftJoin(chapters, eq(chapters.id, mockTests.chapterId))
          .where(and(eq(mockTests.subjectId, subjectId), eq(mockTests.isPublished, true)))
          .orderBy(desc(mockTests.createdAt))
      : [];

    const qCounts = await db
      .select({ mockTestId: mockTestQuestions.mockTestId, cnt: count() })
      .from(mockTestQuestions)
      .groupBy(mockTestQuestions.mockTestId);
    const qMap = new Map(qCounts.map((r) => [r.mockTestId, Number(r.cnt)]));

    res.json({
      subject: {
        id: subMatch.sub.id,
        course_id: subMatch.sub.courseId,
        semester_id: subMatch.sub.semesterId,
        name: subMatch.sub.name,
        code: subMatch.sub.code,
        description: subMatch.sub.description,
        credits: subMatch.sub.credits,
        is_active: subMatch.sub.isActive,
        sort_order: subMatch.sub.sortOrder,
        course_name: subMatch.courseName,
        semester_name: subMatch.semesterName,
      },
      chapters: chRows.map((ch) => ({
        id: ch.id,
        subject_id: ch.subjectId,
        title: ch.title,
        unit_number: ch.unitNumber,
        description: ch.description,
        sort_order: ch.sortOrder,
        is_visible: ch.isVisible,
      })),
      notes: noteRows.map(({ note: n, chapterTitle }) => ({
        id: n.id,
        course_id: n.courseId,
        semester_id: n.semesterId,
        subject_id: n.subjectId,
        chapter_id: n.chapterId,
        title: n.title,
        description: n.description,
        content_markdown: n.contentMarkdown,
        pdf_url: n.pdfUrl,
        image_urls: n.imageUrls,
        is_published: n.isPublished,
        created_at: n.createdAt.toISOString(),
        chapter_title: chapterTitle || undefined,
      })),
      importantQuestions: iqRows.map(({ iq, chapterTitle }) => ({
        id: iq.id,
        course_id: iq.courseId,
        semester_id: iq.semesterId,
        subject_id: iq.subjectId,
        chapter_id: iq.chapterId,
        section_label: iq.sectionLabel,
        question_number: iq.questionNumber,
        question_text: iq.questionText,
        answer_text: iq.answerText,
        marks: iq.marks,
        question_image_url: iq.questionImageUrl,
        answer_image_url: iq.answerImageUrl,
        is_published: iq.isPublished,
        chapter_title: chapterTitle || undefined,
      })),
      questionPapers: paperRows.map((p) => ({
        id: p.id,
        course_id: p.courseId,
        semester_id: p.semesterId,
        subject_id: p.subjectId,
        title: p.title,
        exam_year: p.examYear,
        exam_session: p.examSession,
        pdf_url: p.pdfUrl,
        image_urls: p.imageUrls,
        structured_data: p.structuredData,
        is_published: p.isPublished,
      })),
      mockTests: testRows.map(({ test: t, chapterTitle }) => ({
        id: t.id,
        course_id: t.courseId,
        semester_id: t.semesterId,
        subject_id: t.subjectId,
        chapter_id: t.chapterId,
        title: t.title,
        description: t.description,
        duration_minutes: t.durationMinutes,
        total_marks: t.totalMarks,
        passing_percentage: t.passingPercentage,
        is_published: t.isPublished,
        chapter_title: chapterTitle || undefined,
        question_count: qMap.get(t.id) || 0,
      })),
    });
  })
);

// GLOBAL SEARCH
publicStudentRouter.get(
  '/student/search',
  requireStudent,
  asyncHandler(async (req: AuthedRequest, res) => {
    const settings = await getSiteSettings();
    if (!settings.feature_search) {
      res.status(403).json({ error: 'Search is currently disabled by administrator.' });
      return;
    }

    const query = String(req.query.q || '').trim();
    if (!query) {
      res.json({ subjects: [], notes: [], importantQuestions: [], questionPapers: [], mockTests: [] });
      return;
    }

    const profRows = await db
      .select({ courseId: profiles.courseId, semesterId: profiles.semesterId })
      .from(profiles)
      .where(eq(profiles.id, req.user!.id))
      .limit(1);
    const prof = profRows[0];

    if (!prof?.courseId || !prof?.semesterId) {
      res.json({ subjects: [], notes: [], importantQuestions: [], questionPapers: [], mockTests: [] });
      return;
    }

    const pattern = `%${query}%`;

    const subMatches = await db
      .select({ id: subjects.id, name: subjects.name, code: subjects.code, description: subjects.description })
      .from(subjects)
      .where(
        and(
          eq(subjects.courseId, prof.courseId),
          eq(subjects.semesterId, prof.semesterId),
          eq(subjects.isActive, true),
          or(ilike(subjects.name, pattern), ilike(subjects.code, pattern), ilike(subjects.description, pattern))
        )
      )
      .limit(10);

    const noteMatches = settings.feature_notes
      ? await db
          .select({
            id: notes.id,
            subject_id: notes.subjectId,
            title: notes.title,
            description: notes.description,
            subject_name: subjects.name,
          })
          .from(notes)
          .innerJoin(subjects, and(eq(subjects.id, notes.subjectId), eq(subjects.isActive, true)))
          .where(
            and(
              eq(notes.courseId, prof.courseId),
              eq(notes.semesterId, prof.semesterId),
              eq(notes.isPublished, true),
              or(ilike(notes.title, pattern), ilike(notes.description, pattern), ilike(notes.contentMarkdown, pattern))
            )
          )
          .limit(15)
      : [];

    const iqMatches = settings.feature_important_questions
      ? await db
          .select({
            id: importantQuestions.id,
            subject_id: importantQuestions.subjectId,
            question_text: importantQuestions.questionText,
            marks: importantQuestions.marks,
            subject_name: subjects.name,
          })
          .from(importantQuestions)
          .innerJoin(subjects, and(eq(subjects.id, importantQuestions.subjectId), eq(subjects.isActive, true)))
          .where(
            and(
              eq(importantQuestions.courseId, prof.courseId),
              eq(importantQuestions.semesterId, prof.semesterId),
              eq(importantQuestions.isPublished, true),
              or(ilike(importantQuestions.questionText, pattern), ilike(importantQuestions.answerText, pattern))
            )
          )
          .limit(15)
      : [];

    const paperMatches = settings.feature_pyq
      ? await db
          .select({
            id: questionPapers.id,
            subject_id: questionPapers.subjectId,
            title: questionPapers.title,
            exam_year: questionPapers.examYear,
            subject_name: subjects.name,
          })
          .from(questionPapers)
          .innerJoin(subjects, and(eq(subjects.id, questionPapers.subjectId), eq(subjects.isActive, true)))
          .where(
            and(
              eq(questionPapers.courseId, prof.courseId),
              eq(questionPapers.semesterId, prof.semesterId),
              eq(questionPapers.isPublished, true),
              or(ilike(questionPapers.title, pattern), sql`CAST(${questionPapers.examYear} AS TEXT) ILIKE ${pattern}`)
            )
          )
          .limit(10)
      : [];

    const testMatches = settings.feature_mock_tests
      ? await db
          .select({
            id: mockTests.id,
            subject_id: mockTests.subjectId,
            title: mockTests.title,
            duration_minutes: mockTests.durationMinutes,
            subject_name: subjects.name,
          })
          .from(mockTests)
          .innerJoin(subjects, and(eq(subjects.id, mockTests.subjectId), eq(subjects.isActive, true)))
          .where(
            and(
              eq(mockTests.courseId, prof.courseId),
              eq(mockTests.semesterId, prof.semesterId),
              eq(mockTests.isPublished, true),
              or(ilike(mockTests.title, pattern), ilike(mockTests.description, pattern))
            )
          )
          .limit(10)
      : [];

    res.json({
      subjects: subMatches,
      notes: noteMatches,
      importantQuestions: iqMatches,
      questionPapers: paperMatches,
      mockTests: testMatches,
    });
  })
);

// BOOKMARKS & STUDY HISTORY
publicStudentRouter.get(
  '/student/bookmarks',
  requireStudent,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await db
      .select()
      .from(bookmarks)
      .where(eq(bookmarks.studentId, req.user!.id))
      .orderBy(desc(bookmarks.createdAt));

    res.json({
      bookmarks: rows.map((b) => ({
        id: b.id,
        student_id: b.studentId,
        item_type: b.itemType,
        item_id: b.itemId,
        title: b.title,
        subject_id: b.subjectId,
        created_at: b.createdAt.toISOString(),
      })),
    });
  })
);

publicStudentRouter.post(
  '/student/bookmarks',
  requireStudent,
  asyncHandler(async (req: AuthedRequest, res) => {
    const settings = await getSiteSettings();
    if (!settings.feature_bookmarks) {
      res.status(403).json({ error: 'Bookmarks are currently disabled.' });
      return;
    }
    const { item_type, item_id, title, subject_id } = req.body ?? {};
    const allowed = ['note', 'important_question', 'question_paper', 'mock_test'];
    if (!allowed.includes(item_type) || !item_id || !title) {
      res.status(400).json({ error: 'Invalid bookmark payload.' });
      return;
    }

    const existing = await db
      .select({ id: bookmarks.id })
      .from(bookmarks)
      .where(
        and(
          eq(bookmarks.studentId, req.user!.id),
          eq(bookmarks.itemType, String(item_type)),
          eq(bookmarks.itemId, String(item_id))
        )
      )
      .limit(1);

    if (existing[0]) {
      await db.delete(bookmarks).where(eq(bookmarks.id, existing[0].id));
      res.json({ bookmarked: false });
      return;
    }

    await db.insert(bookmarks).values({
      id: generateUuid(),
      studentId: req.user!.id,
      itemType: String(item_type),
      itemId: String(item_id),
      title: String(title).trim(),
      subjectId: subject_id ? String(subject_id) : null,
    });

    res.status(201).json({ bookmarked: true });
  })
);

publicStudentRouter.post(
  '/student/history',
  requireStudent,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { item_type, item_id, title, subject_name } = req.body ?? {};
    const allowed = ['subject', 'note', 'important_question', 'question_paper', 'mock_test'];
    if (!allowed.includes(item_type) || !item_id || !title) {
      res.status(400).json({ error: 'Invalid study history payload.' });
      return;
    }

    await db
      .insert(studyHistory)
      .values({
        id: generateUuid(),
        studentId: req.user!.id,
        itemType: String(item_type),
        itemId: String(item_id),
        title: String(title),
        subjectName: String(subject_name || ''),
        lastAccessedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [studyHistory.studentId, studyHistory.itemType, studyHistory.itemId],
        set: {
          title: String(title),
          subjectName: String(subject_name || ''),
          lastAccessedAt: new Date(),
        },
      });

    res.json({ ok: true });
  })
);

// NOTIFICATIONS
publicStudentRouter.get(
  '/student/notifications',
  requireStudent,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await db
      .select({
        notif: notifications,
        isRead: notificationRecipients.isRead,
        readAt: notificationRecipients.readAt,
      })
      .from(notificationRecipients)
      .innerJoin(notifications, eq(notifications.id, notificationRecipients.notificationId))
      .where(eq(notificationRecipients.studentId, req.user!.id))
      .orderBy(desc(notifications.publishedAt));

    res.json({
      notifications: rows.map(({ notif: n, isRead, readAt }) => ({
        id: n.id,
        title: n.title,
        message: n.message,
        image_url: n.imageUrl,
        target_scope: n.targetScope,
        published_at: n.publishedAt.toISOString(),
        is_read: isRead,
        read_at: readAt ? readAt.toISOString() : null,
      })),
    });
  })
);

publicStudentRouter.post(
  '/student/notifications/:id/read',
  requireStudent,
  asyncHandler(async (req: AuthedRequest, res) => {
    await db
      .update(notificationRecipients)
      .set({ isRead: true, readAt: new Date() })
      .where(
        and(
          eq(notificationRecipients.notificationId, String(req.params.id)),
          eq(notificationRecipients.studentId, req.user!.id)
        )
      );
    res.json({ ok: true });
  })
);

// MOCK TEST FETCH (NEVER returns correct_option or explanation before submission!)
publicStudentRouter.get(
  '/student/mock-tests/:id',
  requireStudent,
  asyncHandler(async (req: AuthedRequest, res) => {
    const settings = await getSiteSettings();
    if (!settings.feature_mock_tests) {
      res.status(403).json({ error: 'Mock tests are disabled by administrator.' });
      return;
    }

    const profRows = await db
      .select({ courseId: profiles.courseId, semesterId: profiles.semesterId })
      .from(profiles)
      .where(eq(profiles.id, req.user!.id))
      .limit(1);
    const prof = profRows[0];

    const testId = String(req.params.id);
    const testRows = await db
      .select({
        test: mockTests,
        subjectName: subjects.name,
        chapterTitle: chapters.title,
      })
      .from(mockTests)
      .innerJoin(subjects, and(eq(subjects.id, mockTests.subjectId), eq(subjects.isActive, true)))
      .leftJoin(chapters, eq(chapters.id, mockTests.chapterId))
      .where(and(eq(mockTests.id, testId), eq(mockTests.isPublished, true)))
      .limit(1);

    const testMatch = testRows[0];
    if (!testMatch) {
      res.status(404).json({ error: 'Mock test not found or unpublished.' });
      return;
    }
    if (testMatch.test.courseId !== prof?.courseId || testMatch.test.semesterId !== prof?.semesterId) {
      res.status(403).json({ error: 'You do not have access to tests outside your course/semester.' });
      return;
    }

    const questionRows = await db
      .select({
        id: mockTestQuestions.id,
        mockTestId: mockTestQuestions.mockTestId,
        questionText: mockTestQuestions.questionText,
        options: mockTestQuestions.options,
        marks: mockTestQuestions.marks,
        sortOrder: mockTestQuestions.sortOrder,
      })
      .from(mockTestQuestions)
      .where(eq(mockTestQuestions.mockTestId, testId))
      .orderBy(asc(mockTestQuestions.sortOrder));

    const attemptRows = await db
      .select()
      .from(mockTestAttempts)
      .where(and(eq(mockTestAttempts.mockTestId, testId), eq(mockTestAttempts.studentId, req.user!.id)))
      .orderBy(desc(mockTestAttempts.submittedAt));

    res.json({
      test: {
        id: testMatch.test.id,
        course_id: testMatch.test.courseId,
        semester_id: testMatch.test.semesterId,
        subject_id: testMatch.test.subjectId,
        chapter_id: testMatch.test.chapterId,
        title: testMatch.test.title,
        description: testMatch.test.description,
        duration_minutes: testMatch.test.durationMinutes,
        total_marks: testMatch.test.totalMarks,
        passing_percentage: testMatch.test.passingPercentage,
        is_published: testMatch.test.isPublished,
        subject_name: testMatch.subjectName,
        chapter_title: testMatch.chapterTitle,
      },
      questions: questionRows.map((q) => ({
        id: q.id,
        mock_test_id: q.mockTestId,
        question_text: q.questionText,
        options: q.options,
        marks: q.marks,
        sort_order: q.sortOrder,
      })),
      pastAttempts: attemptRows.map((a) => ({
        id: a.id,
        mock_test_id: a.mockTestId,
        student_id: a.studentId,
        score: a.score,
        total_marks: a.totalMarks,
        percentage: a.percentage,
        time_taken_seconds: a.timeTakenSeconds,
        status: a.status,
        started_at: a.startedAt.toISOString(),
        submitted_at: a.submittedAt.toISOString(),
      })),
    });
  })
);

// MOCK TEST SUBMIT & TRANSACTIONAL EVALUATION
publicStudentRouter.post(
  '/student/mock-tests/:id/submit',
  requireStudent,
  asyncHandler(async (req: AuthedRequest, res) => {
    const settings = await getSiteSettings();
    if (!settings.feature_mock_tests) {
      res.status(403).json({ error: 'Mock tests are disabled.' });
      return;
    }

    const testId = String(req.params.id);
    const testRows = await db
      .select()
      .from(mockTests)
      .where(and(eq(mockTests.id, testId), eq(mockTests.isPublished, true)))
      .limit(1);
    const test = testRows[0];
    if (!test) {
      res.status(404).json({ error: 'Mock test not found or no longer published.' });
      return;
    }

    const questionsRaw = await db
      .select()
      .from(mockTestQuestions)
      .where(eq(mockTestQuestions.mockTestId, testId))
      .orderBy(asc(mockTestQuestions.sortOrder));

    const questions = questionsRaw.map((q) => ({
      id: q.id,
      question_text: q.questionText,
      options: q.options,
      correct_option: q.correctOption,
      explanation: q.explanation,
      marks: q.marks,
    }));

    const { answers, time_taken_seconds } = req.body ?? {};
    const submittedAnswers = (answers && typeof answers === 'object' ? answers : {}) as Record<string, number | null>;
    const durationSeconds = Math.max(0, Math.min(Number(time_taken_seconds || 0), test.durationMinutes * 60));

    const evaluation = evaluateMockTestSubmission(questions, submittedAnswers, test.passingPercentage || 40);
    const attemptId = generateUuid();

    await db.transaction(async (tx) => {
      await tx.insert(mockTestAttempts).values({
        id: attemptId,
        mockTestId: testId,
        studentId: req.user!.id,
        score: evaluation.score,
        totalMarks: evaluation.totalMarks,
        percentage: evaluation.percentage,
        timeTakenSeconds: durationSeconds,
        status: 'completed',
        submittedAt: new Date(),
      });

      if (evaluation.breakdown.length > 0) {
        await tx.insert(mockTestAnswers).values(
          evaluation.breakdown.map((item) => ({
            id: generateUuid(),
            attemptId,
            questionId: item.question_id,
            selectedOption: item.selected_option,
            isCorrect: item.is_correct,
            marksAwarded: item.marks_awarded,
          }))
        );
      }
    });

    res.status(201).json({ attemptId, evaluation });
  })
);

publicStudentRouter.get(
  '/student/attempts',
  requireStudent,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await db
      .select({
        attempt: mockTestAttempts,
        mockTestTitle: mockTests.title,
        subjectName: subjects.name,
      })
      .from(mockTestAttempts)
      .innerJoin(mockTests, eq(mockTests.id, mockTestAttempts.mockTestId))
      .innerJoin(subjects, eq(subjects.id, mockTests.subjectId))
      .where(eq(mockTestAttempts.studentId, req.user!.id))
      .orderBy(desc(mockTestAttempts.submittedAt));

    res.json({
      attempts: rows.map(({ attempt: a, mockTestTitle, subjectName }) => ({
        id: a.id,
        mock_test_id: a.mockTestId,
        student_id: a.studentId,
        score: a.score,
        total_marks: a.totalMarks,
        percentage: a.percentage,
        time_taken_seconds: a.timeTakenSeconds,
        status: a.status,
        started_at: a.startedAt.toISOString(),
        submitted_at: a.submittedAt.toISOString(),
        mock_test_title: mockTestTitle,
        subject_name: subjectName,
      })),
    });
  })
);

publicStudentRouter.get(
  '/student/attempts/:attemptId',
  requireStudent,
  asyncHandler(async (req: AuthedRequest, res) => {
    const attemptId = String(req.params.attemptId);
    const rows = await db
      .select({
        attempt: mockTestAttempts,
        mockTestTitle: mockTests.title,
        passingPercentage: mockTests.passingPercentage,
        subjectName: subjects.name,
      })
      .from(mockTestAttempts)
      .innerJoin(mockTests, eq(mockTests.id, mockTestAttempts.mockTestId))
      .innerJoin(subjects, eq(subjects.id, mockTests.subjectId))
      .where(and(eq(mockTestAttempts.id, attemptId), eq(mockTestAttempts.studentId, req.user!.id)))
      .limit(1);

    const match = rows[0];
    if (!match) {
      res.status(404).json({ error: 'Attempt not found.' });
      return;
    }

    const breakdownRows = await db
      .select({
        question_id: mockTestAnswers.questionId,
        selected_option: mockTestAnswers.selectedOption,
        is_correct: mockTestAnswers.isCorrect,
        marks_awarded: mockTestAnswers.marksAwarded,
        question_text: mockTestQuestions.questionText,
        options: mockTestQuestions.options,
        correct_option: mockTestQuestions.correctOption,
        explanation: mockTestQuestions.explanation,
        marks: mockTestQuestions.marks,
      })
      .from(mockTestAnswers)
      .innerJoin(mockTestQuestions, eq(mockTestQuestions.id, mockTestAnswers.questionId))
      .where(eq(mockTestAnswers.attemptId, attemptId))
      .orderBy(asc(mockTestQuestions.sortOrder));

    res.json({
      attempt: {
        id: match.attempt.id,
        mock_test_id: match.attempt.mockTestId,
        score: match.attempt.score,
        total_marks: match.attempt.totalMarks,
        percentage: match.attempt.percentage,
        time_taken_seconds: match.attempt.timeTakenSeconds,
        mock_test_title: match.mockTestTitle,
        passing_percentage: match.passingPercentage,
        subject_name: match.subjectName,
      },
      breakdown: breakdownRows,
    });
  })
);
