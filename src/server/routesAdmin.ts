import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { and, asc, avg, count, desc, eq, ilike, isNull, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  adminActivityLogs,
  adminRoles,
  advertisements,
  bookmarks,
  chapters,
  courses,
  importantQuestions,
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
  siteSettings,
  studyHistory,
  subjects,
  uploadedFiles,
} from '../db/schema.ts';
import { ensureSeeded, getSiteSettings } from '../db/users.ts';
import {
  extractBearer,
  requireAdmin,
  verifyFirebaseBearer,
  type AdminAuthedRequest,
} from '../middleware/auth.ts';
import {
  sanitizeHexColor,
  sanitizeSafeUrl,
  validateImportantQuestionsJson,
} from '../utils/academicLogic.ts';
import { generateUuid, hashPassword, signSessionToken, verifyPassword } from './auth.ts';
import { broadcastSync, logAdminActivity } from './realtime.ts';

export const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOADS_ROOT, { recursive: true });

const ALLOWED_MIME_TYPES: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
};

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES[file.mimetype]) {
      cb(new Error('Unsupported file format. Allowed: PDF, PNG, JPG, WEBP.'));
      return;
    }
    cb(null, true);
  },
});

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch((err) => {
      console.error('Admin API error:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'An internal server error occurred. Please try again.' });
      }
    });
  };
}

async function getAdminCount(): Promise<number> {
  const rows = await db.select({ cnt: count() }).from(adminRoles);
  return Number(rows[0]?.cnt || 0);
}

async function recomputeMockTestTotalMarks(mockTestId: string): Promise<void> {
  const rows = await db
    .select({ total: sql<number>`COALESCE(SUM(${mockTestQuestions.marks}), 0)` })
    .from(mockTestQuestions)
    .where(eq(mockTestQuestions.mockTestId, mockTestId));
  const total = Number(rows[0]?.total || 0);
  await db
    .update(mockTests)
    .set({ totalMarks: total, updatedAt: new Date() })
    .where(eq(mockTests.id, mockTestId));
}

export const adminRouter = Router();

// FIRST-RUN ADMIN BOOTSTRAP STATUS
adminRouter.get(
  '/bootstrap-status',
  asyncHandler(async (_req, res) => {
    await ensureSeeded();
    const adminCount = await getAdminCount();
    const envPasscodeSet = Boolean(
      process.env.ADMIN_BOOTSTRAP_PASSCODE && process.env.ADMIN_BOOTSTRAP_PASSCODE.trim().length > 0
    );
    res.json({
      needsSetup: adminCount === 0,
      passcodeRequired: envPasscodeSet,
    });
  })
);

// ONE-TIME SUPER ADMIN SETUP / CLAIM
adminRouter.post(
  '/bootstrap',
  asyncHandler(async (req, res) => {
    await ensureSeeded();
    const envPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
    const adminCount = await getAdminCount();

    if (adminCount > 0 && !envPasscode) {
      res.status(403).json({ error: 'Initial administrator has already been claimed. Please sign in.' });
      return;
    }

    if (envPasscode) {
      const providedPasscode = String(req.body?.passcode || '');
      const bufA = Buffer.from(providedPasscode);
      const bufB = Buffer.from(envPasscode);
      if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
        res.status(403).json({ error: 'Invalid administrator bootstrap passcode.' });
        return;
      }
    }

    const { full_name, email, password } = req.body ?? {};
    if (!full_name || String(full_name).trim().length < 2) {
      res.status(400).json({ error: 'Administrator full name is required.' });
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
      res.status(400).json({ error: 'Valid administrator email is required.' });
      return;
    }
    if (!password || String(password).length < 8) {
      res.status(400).json({ error: 'Administrator password must be at least 8 characters.' });
      return;
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const trimmedName = String(full_name).trim();

    let userId = '';
    await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: profiles.id })
        .from(profiles)
        .where(eq(profiles.email, normalizedEmail))
        .limit(1);

      if (!existing[0]) {
        userId = generateUuid();
        await tx.insert(profiles).values({
          id: userId,
          fullName: trimmedName,
          email: normalizedEmail,
          passwordHash: hashPassword(String(password)),
          approvalStatus: 'approved',
          isActive: true,
          emailVerified: true,
        });
      } else {
        userId = existing[0].id;
        await tx
          .update(profiles)
          .set({
            fullName: trimmedName,
            passwordHash: hashPassword(String(password)),
            approvalStatus: 'approved',
            isActive: true,
            updatedAt: new Date(),
          })
          .where(eq(profiles.id, userId));
      }

      await tx
        .insert(adminRoles)
        .values({
          id: generateUuid(),
          userId,
          role: 'super_admin',
          permissions: ['all'],
        })
        .onConflictDoUpdate({
          target: adminRoles.userId,
          set: { role: 'super_admin', updatedAt: new Date() },
        });
    });

    await logAdminActivity(userId, normalizedEmail, 'bootstrap', 'admin_roles', userId, 'Claimed initial Super Admin account');
    const token = signSessionToken({ sub: userId, email: normalizedEmail, scope: 'admin' });
    res.status(201).json({
      token,
      admin: { id: userId, email: normalizedEmail, full_name: trimmedName, role: 'super_admin' },
    });
  })
);

// FIREBASE GOOGLE SIGN-IN FOR ADMIN (Verifies existing admin role or claims first-run Super Admin when uninitialized)
adminRouter.post(
  '/firebase-login',
  asyncHandler(async (req, res) => {
    await ensureSeeded();
    const bearer = extractBearer(req);
    if (!bearer) {
      res.status(401).json({ error: 'Firebase ID token is required.' });
      return;
    }

    const decoded = await verifyFirebaseBearer(bearer);
    if (!decoded || !decoded.email) {
      res.status(401).json({ error: 'Invalid Google sign-in token.' });
      return;
    }

    const normalizedEmail = decoded.email.toLowerCase();
    const existingAdminRows = await db
      .select({
        id: profiles.id,
        email: profiles.email,
        fullName: profiles.fullName,
        isActive: profiles.isActive,
        role: adminRoles.role,
      })
      .from(profiles)
      .innerJoin(adminRoles, eq(adminRoles.userId, profiles.id))
      .where(or(eq(profiles.uid, decoded.uid), eq(profiles.email, normalizedEmail)))
      .limit(1);

    if (existingAdminRows[0]) {
      const row = existingAdminRows[0];
      if (!row.isActive) {
        res.status(403).json({ error: 'Administrator account is deactivated.' });
        return;
      }
      await db.update(profiles).set({ uid: decoded.uid, updatedAt: new Date() }).where(eq(profiles.id, row.id));
      await logAdminActivity(row.id, row.email, 'login', 'session', row.id, 'Signed in via Google Auth');
      res.json({
        token: bearer,
        admin: { id: row.id, email: row.email, full_name: row.fullName, role: row.role },
      });
      return;
    }

    const adminCount = await getAdminCount();
    const envPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
    if (adminCount > 0 || envPasscode) {
      res.status(403).json({
        error: 'This Google account does not have administrator privileges. Ask a Super Admin to assign your role.',
      });
      return;
    }

    // First-run Google Super Admin claim
    const fullName = decoded.name || normalizedEmail.split('@')[0];
    let userId = '';
    await db.transaction(async (tx) => {
      const existingProf = await tx
        .select({ id: profiles.id })
        .from(profiles)
        .where(eq(profiles.email, normalizedEmail))
        .limit(1);
      if (existingProf[0]) {
        userId = existingProf[0].id;
        await tx
          .update(profiles)
          .set({ uid: decoded.uid, fullName, approvalStatus: 'approved', isActive: true, emailVerified: true })
          .where(eq(profiles.id, userId));
      } else {
        userId = generateUuid();
        await tx.insert(profiles).values({
          id: userId,
          uid: decoded.uid,
          fullName,
          email: normalizedEmail,
          passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
          approvalStatus: 'approved',
          isActive: true,
          emailVerified: true,
        });
      }

      await tx.insert(adminRoles).values({
        id: generateUuid(),
        userId,
        role: 'super_admin',
        permissions: ['all'],
      });
    });

    await logAdminActivity(userId, normalizedEmail, 'bootstrap', 'admin_roles', userId, 'Claimed Super Admin via Google Sign-In');
    res.status(201).json({
      token: bearer,
      admin: { id: userId, email: normalizedEmail, full_name: fullName, role: 'super_admin' },
    });
  })
);

// ADMIN PASSWORD LOGIN
adminRouter.post(
  '/login',
  asyncHandler(async (req, res) => {
    await ensureSeeded();
    const { email, password } = req.body ?? {};
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const rows = await db
      .select({
        id: profiles.id,
        email: profiles.email,
        fullName: profiles.fullName,
        passwordHash: profiles.passwordHash,
        isActive: profiles.isActive,
        role: adminRoles.role,
      })
      .from(profiles)
      .innerJoin(adminRoles, eq(adminRoles.userId, profiles.id))
      .where(eq(profiles.email, String(email).trim().toLowerCase()))
      .limit(1);

    const row = rows[0];
    if (!row || !verifyPassword(String(password), row.passwordHash)) {
      res.status(401).json({ error: 'Invalid administrator credentials.' });
      return;
    }
    if (!row.isActive) {
      res.status(403).json({ error: 'Administrator account is deactivated.' });
      return;
    }

    const token = signSessionToken({ sub: row.id, email: row.email, scope: 'admin' });
    await logAdminActivity(row.id, row.email, 'login', 'session', row.id, 'Signed in to Vishwasity Admin');
    res.json({
      token,
      admin: { id: row.id, email: row.email, full_name: row.fullName, role: row.role },
    });
  })
);

adminRouter.get('/me', requireAdmin, (req: AdminAuthedRequest, res) => {
  res.json({ admin: req.admin });
});

adminRouter.post(
  '/change-password',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    const { current_password, new_password } = req.body ?? {};
    if (!current_password || !new_password || String(new_password).length < 8) {
      res.status(400).json({ error: 'Current password and new password (min 8 characters) are required.' });
      return;
    }
    const rows = await db
      .select({ passwordHash: profiles.passwordHash })
      .from(profiles)
      .where(eq(profiles.id, req.admin!.id))
      .limit(1);

    if (!rows[0] || !verifyPassword(String(current_password), rows[0].passwordHash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }

    await db
      .update(profiles)
      .set({ passwordHash: hashPassword(String(new_password)), updatedAt: new Date() })
      .where(eq(profiles.id, req.admin!.id));

    await logAdminActivity(req.admin!.id, req.admin!.email, 'update', 'password', req.admin!.id, 'Updated admin password');
    res.json({ ok: true });
  })
);

// LIVE DASHBOARD ANALYTICS
adminRouter.get(
  '/stats',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const [
      totalStudentRows,
      activeStudentRows,
      pendingRows,
      courseCountRows,
      semCountRows,
      subCountRows,
      noteCountRows,
      iqCountRows,
      pyqCountRows,
      mtCountRows,
      attemptCountRows,
    ] = await Promise.all([
      db
        .select({ cnt: count() })
        .from(profiles)
        .leftJoin(adminRoles, eq(adminRoles.userId, profiles.id))
        .where(isNull(adminRoles.id)),
      db
        .select({ cnt: count() })
        .from(profiles)
        .leftJoin(adminRoles, eq(adminRoles.userId, profiles.id))
        .where(and(isNull(adminRoles.id), eq(profiles.isActive, true), eq(profiles.approvalStatus, 'approved'))),
      db
        .select({ cnt: count() })
        .from(profiles)
        .leftJoin(adminRoles, eq(adminRoles.userId, profiles.id))
        .where(and(isNull(adminRoles.id), eq(profiles.approvalStatus, 'pending'))),
      db.select({ cnt: count() }).from(courses),
      db.select({ cnt: count() }).from(semesters),
      db.select({ cnt: count() }).from(subjects),
      db.select({ cnt: count() }).from(notes),
      db.select({ cnt: count() }).from(importantQuestions),
      db.select({ cnt: count() }).from(questionPapers),
      db.select({ cnt: count() }).from(mockTests),
      db.select({ cnt: count() }).from(mockTestAttempts),
    ]);

    const stats = {
      totalStudents: Number(totalStudentRows[0]?.cnt || 0),
      activeStudents: Number(activeStudentRows[0]?.cnt || 0),
      pendingApprovals: Number(pendingRows[0]?.cnt || 0),
      totalCourses: Number(courseCountRows[0]?.cnt || 0),
      totalSemesters: Number(semCountRows[0]?.cnt || 0),
      totalSubjects: Number(subCountRows[0]?.cnt || 0),
      totalNotes: Number(noteCountRows[0]?.cnt || 0),
      totalImportantQuestions: Number(iqCountRows[0]?.cnt || 0),
      totalQuestionPapers: Number(pyqCountRows[0]?.cnt || 0),
      totalMockTests: Number(mtCountRows[0]?.cnt || 0),
      totalAttempts: Number(attemptCountRows[0]?.cnt || 0),
    };

    const recentRegRows = await db
      .select({
        id: profiles.id,
        full_name: profiles.fullName,
        email: profiles.email,
        approval_status: profiles.approvalStatus,
        is_active: profiles.isActive,
        created_at: profiles.createdAt,
        course_name: courses.name,
        semester_name: semesters.name,
      })
      .from(profiles)
      .leftJoin(adminRoles, eq(adminRoles.userId, profiles.id))
      .leftJoin(courses, eq(courses.id, profiles.courseId))
      .leftJoin(semesters, eq(semesters.id, profiles.semesterId))
      .where(isNull(adminRoles.id))
      .orderBy(desc(profiles.createdAt))
      .limit(8);

    const recentActivitiesRows = await db
      .select({
        id: studyHistory.id,
        item_type: studyHistory.itemType,
        title: studyHistory.title,
        subject_name: studyHistory.subjectName,
        last_accessed_at: studyHistory.lastAccessedAt,
        student_name: profiles.fullName,
        student_email: profiles.email,
      })
      .from(studyHistory)
      .innerJoin(profiles, eq(profiles.id, studyHistory.studentId))
      .orderBy(desc(studyHistory.lastAccessedAt))
      .limit(10);

    const allCourses = await db.select().from(courses).orderBy(asc(courses.sortOrder));
    const subByCourse = await db.select({ courseId: subjects.courseId, cnt: count() }).from(subjects).groupBy(subjects.courseId);
    const notesByCourse = await db.select({ courseId: notes.courseId, cnt: count() }).from(notes).groupBy(notes.courseId);
    const iqByCourse = await db
      .select({ courseId: importantQuestions.courseId, cnt: count() })
      .from(importantQuestions)
      .groupBy(importantQuestions.courseId);
    const mtByCourse = await db.select({ courseId: mockTests.courseId, cnt: count() }).from(mockTests).groupBy(mockTests.courseId);

    const toMap = (arr: Array<{ courseId: string; cnt: number }>) => new Map(arr.map((r) => [r.courseId, Number(r.cnt)]));
    const subMap = toMap(subByCourse);
    const noteMap = toMap(notesByCourse);
    const iqMap = toMap(iqByCourse);
    const mtMap = toMap(mtByCourse);

    const contentDistribution = allCourses.map((c) => ({
      course: c.code,
      subjects: subMap.get(c.id) || 0,
      notes: noteMap.get(c.id) || 0,
      questions: iqMap.get(c.id) || 0,
      tests: mtMap.get(c.id) || 0,
    }));

    const attemptAggRows = await db
      .select({
        test: mockTests.title,
        avgScore: avg(mockTestAttempts.percentage),
        attempts: count(mockTestAttempts.id),
      })
      .from(mockTests)
      .leftJoin(mockTestAttempts, eq(mockTestAttempts.mockTestId, mockTests.id))
      .groupBy(mockTests.id, mockTests.title, mockTests.createdAt)
      .orderBy(desc(mockTests.createdAt))
      .limit(6);

    res.json({
      stats,
      recentRegistrations: recentRegRows.map((r) => ({ ...r, created_at: r.created_at.toISOString() })),
      recentStudentActivities: recentActivitiesRows.map((a) => ({
        ...a,
        last_accessed_at: a.last_accessed_at.toISOString(),
      })),
      contentDistribution,
      recentAttemptsChart: attemptAggRows.map((r) => ({
        test: r.test,
        avg_score: r.avgScore ? Math.round(Number(r.avgScore) * 10) / 10 : 0,
        attempts: Number(r.attempts || 0),
      })),
    });
  })
);

// FILE UPLOAD
adminRouter.post('/upload', requireAdmin, uploadMiddleware.single('file'), async (req: AdminAuthedRequest, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'No valid file uploaded.' });
    return;
  }
  const bucketRaw = String(req.body?.bucket || 'materials').replace(/[^a-z0-9_-]/gi, '');
  const allowedBuckets = ['materials', 'branding', 'ads', 'papers'];
  const bucket = allowedBuckets.includes(bucketRaw) ? bucketRaw : 'materials';

  const ext = ALLOWED_MIME_TYPES[req.file.mimetype];
  const fileName = `${generateUuid()}${ext}`;
  const bucketDir = path.resolve(UPLOADS_ROOT, bucket);
  fs.mkdirSync(bucketDir, { recursive: true });
  const destination = path.resolve(bucketDir, fileName);

  if (!destination.startsWith(bucketDir + path.sep)) {
    res.status(400).json({ error: 'Invalid upload destination.' });
    return;
  }

  fs.writeFileSync(destination, req.file.buffer);
  const fileId = `${bucket}/${fileName}`;
  await db
    .insert(uploadedFiles)
    .values({
      id: fileId,
      bucket,
      filename: fileName,
      mimeType: req.file.mimetype,
      sizeBytes: req.file.size,
      content: req.file.buffer,
    })
    .onConflictDoNothing();

  const publicUrl = `/uploads/${bucket}/${fileName}`;
  await logAdminActivity(
    req.admin!.id,
    req.admin!.email,
    'upload',
    'storage',
    fileName,
    `Uploaded ${req.file.originalname} to ${bucket}`
  );

  res.status(201).json({
    url: publicUrl,
    fileName: req.file.originalname,
    size: req.file.size,
    mimeType: req.file.mimetype,
  });
});

// STUDENT MANAGEMENT
adminRouter.get(
  '/students',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const search = String(req.query.search || '').trim();
    const courseId = String(req.query.course_id || '').trim();
    const semesterId = String(req.query.semester_id || '').trim();
    const status = String(req.query.status || '').trim();

    const conditions = [isNull(adminRoles.id)];
    if (search) {
      const p = `%${search}%`;
      conditions.push(or(ilike(profiles.fullName, p), ilike(profiles.email, p), ilike(profiles.rollNumber, p))!);
    }
    if (courseId) conditions.push(eq(profiles.courseId, courseId));
    if (semesterId) conditions.push(eq(profiles.semesterId, semesterId));
    if (status === 'pending' || status === 'approved' || status === 'rejected') {
      conditions.push(eq(profiles.approvalStatus, status));
    }

    const rows = await db
      .select({
        profile: profiles,
        courseName: courses.name,
        semesterName: semesters.name,
      })
      .from(profiles)
      .leftJoin(adminRoles, eq(adminRoles.userId, profiles.id))
      .leftJoin(courses, eq(courses.id, profiles.courseId))
      .leftJoin(semesters, eq(semesters.id, profiles.semesterId))
      .where(and(...conditions))
      .orderBy(desc(profiles.createdAt));

    const attCounts = await db
      .select({ studentId: mockTestAttempts.studentId, cnt: count() })
      .from(mockTestAttempts)
      .groupBy(mockTestAttempts.studentId);
    const bmCounts = await db
      .select({ studentId: bookmarks.studentId, cnt: count() })
      .from(bookmarks)
      .groupBy(bookmarks.studentId);
    const attMap = new Map(attCounts.map((r) => [r.studentId, Number(r.cnt)]));
    const bmMap = new Map(bmCounts.map((r) => [r.studentId, Number(r.cnt)]));

    res.json({
      students: rows.map(({ profile: p, courseName, semesterName }) => ({
        id: p.id,
        full_name: p.fullName,
        email: p.email,
        phone: p.phone,
        roll_number: p.rollNumber,
        course_id: p.courseId,
        semester_id: p.semesterId,
        approval_status: p.approvalStatus,
        is_active: p.isActive,
        email_verified: p.emailVerified,
        created_at: p.createdAt.toISOString(),
        updated_at: p.updatedAt.toISOString(),
        course_name: courseName || undefined,
        semester_name: semesterName || undefined,
        attempts_count: attMap.get(p.id) || 0,
        bookmarks_count: bmMap.get(p.id) || 0,
      })),
    });
  })
);

adminRouter.patch(
  '/students/:id',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    const id = String(req.params.id);
    const { approval_status, is_active, full_name, phone, roll_number, course_id, semester_id } = req.body ?? {};
    const existing = await db.select().from(profiles).where(eq(profiles.id, id)).limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    if (approval_status && !['pending', 'approved', 'rejected'].includes(approval_status)) {
      res.status(400).json({ error: 'Invalid approval status.' });
      return;
    }

    const cur = existing[0];
    await db
      .update(profiles)
      .set({
        approvalStatus: approval_status ?? cur.approvalStatus,
        isActive: typeof is_active === 'boolean' ? is_active : cur.isActive,
        fullName: typeof full_name === 'string' && full_name.trim() ? full_name.trim() : cur.fullName,
        phone: typeof phone === 'string' ? phone.trim() : cur.phone,
        rollNumber: typeof roll_number === 'string' ? roll_number.trim() : cur.rollNumber,
        courseId: course_id !== undefined ? course_id || null : cur.courseId,
        semesterId: semester_id !== undefined ? semester_id || null : cur.semesterId,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, id));

    await logAdminActivity(req.admin!.id, req.admin!.email, 'update', 'student', id, `Updated student ${cur.email}`);
    broadcastSync('students', 'updated');
    res.json({ ok: true });
  })
);

adminRouter.delete(
  '/students/:id',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    const id = String(req.params.id);
    const isAdminUser = await db.select({ id: adminRoles.id }).from(adminRoles).where(eq(adminRoles.userId, id)).limit(1);
    if (isAdminUser[0]) {
      res.status(403).json({ error: 'Cannot delete an administrator profile from student management.' });
      return;
    }
    await db.delete(profiles).where(eq(profiles.id, id));
    await logAdminActivity(req.admin!.id, req.admin!.email, 'delete', 'student', id, 'Deleted student profile');
    broadcastSync('students', 'deleted');
    res.json({ ok: true });
  })
);

// COURSES CRUD
adminRouter.get(
  '/courses',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const rows = await db.select().from(courses).orderBy(asc(courses.sortOrder), asc(courses.name));
    res.json({
      courses: rows.map((c) => ({
        id: c.id,
        name: c.name,
        code: c.code,
        description: c.description,
        image_url: c.imageUrl,
        is_active: c.isActive,
        sort_order: c.sortOrder,
        created_at: c.createdAt.toISOString(),
        updated_at: c.updatedAt.toISOString(),
      })),
    });
  })
);

adminRouter.post(
  '/courses',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    const { name, code, description, image_url, is_active, sort_order } = req.body ?? {};
    if (!name || !code) {
      res.status(400).json({ error: 'Course name and code are required.' });
      return;
    }
    const id = generateUuid();
    try {
      await db.insert(courses).values({
        id,
        name: String(name).trim(),
        code: String(code).trim().toUpperCase(),
        description: String(description || '').trim(),
        imageUrl: sanitizeSafeUrl(image_url),
        isActive: is_active !== false,
        sortOrder: Number(sort_order || 0),
      });
    } catch {
      res.status(409).json({ error: 'A course with this code already exists.' });
      return;
    }
    await logAdminActivity(req.admin!.id, req.admin!.email, 'create', 'course', id, `Created course ${name}`);
    broadcastSync('courses', 'created');
    res.status(201).json({ id });
  })
);

adminRouter.patch(
  '/courses/:id',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    const id = String(req.params.id);
    const { name, code, description, image_url, is_active, sort_order } = req.body ?? {};
    const existing = await db.select().from(courses).where(eq(courses.id, id)).limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    const cur = existing[0];
    await db
      .update(courses)
      .set({
        name: name ? String(name).trim() : cur.name,
        code: code ? String(code).trim().toUpperCase() : cur.code,
        description: typeof description === 'string' ? description.trim() : cur.description,
        imageUrl: image_url !== undefined ? sanitizeSafeUrl(image_url) : cur.imageUrl,
        isActive: typeof is_active === 'boolean' ? is_active : cur.isActive,
        sortOrder: typeof sort_order === 'number' ? sort_order : cur.sortOrder,
        updatedAt: new Date(),
      })
      .where(eq(courses.id, id));
    await logAdminActivity(req.admin!.id, req.admin!.email, 'update', 'course', id, 'Updated course');
    broadcastSync('courses', 'updated');
    res.json({ ok: true });
  })
);

adminRouter.delete(
  '/courses/:id',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    const id = String(req.params.id);
    await db.delete(courses).where(eq(courses.id, id));
    await logAdminActivity(req.admin!.id, req.admin!.email, 'delete', 'course', id, 'Deleted course');
    broadcastSync('courses', 'deleted');
    res.json({ ok: true });
  })
);

// SEMESTERS CRUD
adminRouter.get(
  '/semesters',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const rows = await db
      .select({ sem: semesters, courseName: courses.name })
      .from(semesters)
      .innerJoin(courses, eq(courses.id, semesters.courseId))
      .orderBy(asc(courses.sortOrder), asc(semesters.semesterNumber));

    res.json({
      semesters: rows.map(({ sem: s, courseName }) => ({
        id: s.id,
        course_id: s.courseId,
        name: s.name,
        semester_number: s.semesterNumber,
        is_active: s.isActive,
        course_name: courseName,
      })),
    });
  })
);

adminRouter.post(
  '/semesters',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    const { course_id, name, semester_number, is_active } = req.body ?? {};
    if (!course_id || !name || !Number.isInteger(Number(semester_number)) || Number(semester_number) < 1) {
      res.status(400).json({ error: 'Course, semester name, and valid semester number (>=1) are required.' });
      return;
    }
    const id = generateUuid();
    try {
      await db.insert(semesters).values({
        id,
        courseId: String(course_id),
        name: String(name).trim(),
        semesterNumber: Number(semester_number),
        isActive: is_active !== false,
      });
    } catch {
      res.status(409).json({ error: 'This semester number already exists for the selected course.' });
      return;
    }
    await logAdminActivity(req.admin!.id, req.admin!.email, 'create', 'semester', id, `Created semester ${name}`);
    broadcastSync('semesters', 'created');
    res.status(201).json({ id });
  })
);

adminRouter.patch(
  '/semesters/:id',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    const id = String(req.params.id);
    const { course_id, name, semester_number, is_active } = req.body ?? {};
    const existing = await db.select().from(semesters).where(eq(semesters.id, id)).limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Semester not found.' });
      return;
    }
    const cur = existing[0];
    await db
      .update(semesters)
      .set({
        courseId: course_id ? String(course_id) : cur.courseId,
        name: name ? String(name).trim() : cur.name,
        semesterNumber: semester_number ? Number(semester_number) : cur.semesterNumber,
        isActive: typeof is_active === 'boolean' ? is_active : cur.isActive,
        updatedAt: new Date(),
      })
      .where(eq(semesters.id, id));
    await logAdminActivity(req.admin!.id, req.admin!.email, 'update', 'semester', id, 'Updated semester');
    broadcastSync('semesters', 'updated');
    res.json({ ok: true });
  })
);

adminRouter.delete(
  '/semesters/:id',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    const id = String(req.params.id);
    await db.delete(semesters).where(eq(semesters.id, id));
    await logAdminActivity(req.admin!.id, req.admin!.email, 'delete', 'semester', id, 'Deleted semester');
    broadcastSync('semesters', 'deleted');
    res.json({ ok: true });
  })
);

// SUBJECTS CRUD
adminRouter.get(
  '/subjects',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const rows = await db
      .select({ sub: subjects, courseName: courses.name, semesterName: semesters.name })
      .from(subjects)
      .innerJoin(courses, eq(courses.id, subjects.courseId))
      .innerJoin(semesters, eq(semesters.id, subjects.semesterId))
      .orderBy(asc(courses.sortOrder), asc(semesters.semesterNumber), asc(subjects.sortOrder));

    res.json({
      subjects: rows.map(({ sub, courseName, semesterName }) => ({
        id: sub.id,
        course_id: sub.courseId,
        semester_id: sub.semesterId,
        name: sub.name,
        code: sub.code,
        description: sub.description,
        credits: sub.credits,
        is_active: sub.isActive,
        sort_order: sub.sortOrder,
        course_name: courseName,
        semester_name: semesterName,
      })),
    });
  })
);

adminRouter.post(
  '/subjects',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    const { course_id, semester_id, name, code, description, credits, is_active, sort_order } = req.body ?? {};
    if (!course_id || !semester_id || !name || !code) {
      res.status(400).json({ error: 'Course, semester, subject name, and subject code are required.' });
      return;
    }
    const id = generateUuid();
    await db.insert(subjects).values({
      id,
      courseId: String(course_id),
      semesterId: String(semester_id),
      name: String(name).trim(),
      code: String(code).trim().toUpperCase(),
      description: String(description || '').trim(),
      credits: Number(credits || 4),
      isActive: is_active !== false,
      sortOrder: Number(sort_order || 0),
    });
    await logAdminActivity(req.admin!.id, req.admin!.email, 'create', 'subject', id, `Created subject ${code} - ${name}`);
    broadcastSync('subjects', 'created');
    res.status(201).json({ id });
  })
);

adminRouter.patch(
  '/subjects/:id',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    const id = String(req.params.id);
    const { course_id, semester_id, name, code, description, credits, is_active, sort_order } = req.body ?? {};
    const existing = await db.select().from(subjects).where(eq(subjects.id, id)).limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }
    const cur = existing[0];
    await db
      .update(subjects)
      .set({
        courseId: course_id ? String(course_id) : cur.courseId,
        semesterId: semester_id ? String(semester_id) : cur.semesterId,
        name: name ? String(name).trim() : cur.name,
        code: code ? String(code).trim().toUpperCase() : cur.code,
        description: typeof description === 'string' ? description.trim() : cur.description,
        credits: typeof credits === 'number' ? credits : cur.credits,
        isActive: typeof is_active === 'boolean' ? is_active : cur.isActive,
        sortOrder: typeof sort_order === 'number' ? sort_order : cur.sortOrder,
        updatedAt: new Date(),
      })
      .where(eq(subjects.id, id));
    await logAdminActivity(req.admin!.id, req.admin!.email, 'update', 'subject', id, 'Updated subject');
    broadcastSync('subjects', 'updated');
    res.json({ ok: true });
  })
);

adminRouter.delete(
  '/subjects/:id',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    const id = String(req.params.id);
    await db.delete(subjects).where(eq(subjects.id, id));
    await logAdminActivity(req.admin!.id, req.admin!.email, 'delete', 'subject', id, 'Deleted subject');
    broadcastSync('subjects', 'deleted');
    res.json({ ok: true });
  })
);

// CHAPTERS CRUD + REORDER
adminRouter.get(
  '/chapters',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const subjectId = req.query.subject_id ? String(req.query.subject_id) : null;
    const rows = subjectId
      ? await db
          .select()
          .from(chapters)
          .where(eq(chapters.subjectId, subjectId))
          .orderBy(asc(chapters.sortOrder), asc(chapters.unitNumber))
      : await db.select().from(chapters).orderBy(asc(chapters.sortOrder), asc(chapters.unitNumber));

    res.json({
      chapters: rows.map((ch) => ({
        id: ch.id,
        subject_id: ch.subjectId,
        title: ch.title,
        unit_number: ch.unitNumber,
        description: ch.description,
        sort_order: ch.sortOrder,
        is_visible: ch.isVisible,
      })),
    });
  })
);

adminRouter.post(
  '/chapters',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    const { subject_id, title, unit_number, description, sort_order, is_visible } = req.body ?? {};
    if (!subject_id || !title) {
      res.status(400).json({ error: 'Subject and chapter title are required.' });
      return;
    }
    const id = generateUuid();
    await db.insert(chapters).values({
      id,
      subjectId: String(subject_id),
      title: String(title).trim(),
      unitNumber: Number(unit_number || 1),
      description: String(description || '').trim(),
      sortOrder: Number(sort_order || unit_number || 1),
      isVisible: is_visible !== false,
    });
    await logAdminActivity(req.admin!.id, req.admin!.email, 'create', 'chapter', id, `Added chapter ${title}`);
    broadcastSync('chapters', 'created');
    res.status(201).json({ id });
  })
);

adminRouter.patch(
  '/chapters/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const { title, unit_number, description, sort_order, is_visible } = req.body ?? {};
    const existing = await db.select().from(chapters).where(eq(chapters.id, id)).limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Chapter not found.' });
      return;
    }
    const cur = existing[0];
    await db
      .update(chapters)
      .set({
        title: title ? String(title).trim() : cur.title,
        unitNumber: typeof unit_number === 'number' ? unit_number : cur.unitNumber,
        description: typeof description === 'string' ? description.trim() : cur.description,
        sortOrder: typeof sort_order === 'number' ? sort_order : cur.sortOrder,
        isVisible: typeof is_visible === 'boolean' ? is_visible : cur.isVisible,
        updatedAt: new Date(),
      })
      .where(eq(chapters.id, id));
    broadcastSync('chapters', 'updated');
    res.json({ ok: true });
  })
);

adminRouter.post(
  '/chapters/reorder',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const orderedIds = Array.isArray(req.body?.ordered_ids) ? (req.body.ordered_ids as string[]) : [];
    await db.transaction(async (tx) => {
      for (let i = 0; i < orderedIds.length; i++) {
        await tx.update(chapters).set({ sortOrder: i + 1 }).where(eq(chapters.id, String(orderedIds[i])));
      }
    });
    broadcastSync('chapters', 'reordered');
    res.json({ ok: true });
  })
);

adminRouter.delete(
  '/chapters/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    await db.delete(chapters).where(eq(chapters.id, String(req.params.id)));
    broadcastSync('chapters', 'deleted');
    res.json({ ok: true });
  })
);

// NOTES CRUD
adminRouter.get(
  '/notes',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const rows = await db
      .select({ note: notes, subjectName: subjects.name, chapterTitle: chapters.title })
      .from(notes)
      .innerJoin(subjects, eq(subjects.id, notes.subjectId))
      .leftJoin(chapters, eq(chapters.id, notes.chapterId))
      .orderBy(desc(notes.createdAt));

    res.json({
      notes: rows.map(({ note: n, subjectName, chapterTitle }) => ({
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
        subject_name: subjectName,
        chapter_title: chapterTitle || undefined,
      })),
    });
  })
);

adminRouter.post(
  '/notes',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    const {
      course_id,
      semester_id,
      subject_id,
      chapter_id,
      title,
      description,
      content_markdown,
      pdf_url,
      image_urls,
      is_published,
    } = req.body ?? {};
    if (!course_id || !semester_id || !subject_id || !title) {
      res.status(400).json({ error: 'Course, semester, subject, and note title are required.' });
      return;
    }
    const id = generateUuid();
    const safeImages = Array.isArray(image_urls)
      ? image_urls.map((u) => sanitizeSafeUrl(String(u))).filter((u): u is string => Boolean(u))
      : [];

    await db.insert(notes).values({
      id,
      courseId: String(course_id),
      semesterId: String(semester_id),
      subjectId: String(subject_id),
      chapterId: chapter_id ? String(chapter_id) : null,
      title: String(title).trim(),
      description: String(description || '').trim(),
      contentMarkdown: String(content_markdown || ''),
      pdfUrl: sanitizeSafeUrl(pdf_url),
      imageUrls: safeImages,
      isPublished: Boolean(is_published),
      createdBy: req.admin!.id,
    });
    await logAdminActivity(req.admin!.id, req.admin!.email, 'create', 'note', id, `Created note ${title}`);
    broadcastSync('notes', 'created');
    res.status(201).json({ id });
  })
);

adminRouter.patch(
  '/notes/:id',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    const id = String(req.params.id);
    const existing = await db.select().from(notes).where(eq(notes.id, id)).limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Note not found.' });
      return;
    }
    const cur = existing[0];
    const {
      course_id,
      semester_id,
      subject_id,
      chapter_id,
      title,
      description,
      content_markdown,
      pdf_url,
      image_urls,
      is_published,
    } = req.body ?? {};
    const safeImages = Array.isArray(image_urls)
      ? image_urls.map((u) => sanitizeSafeUrl(String(u))).filter((u): u is string => Boolean(u))
      : cur.imageUrls;

    await db
      .update(notes)
      .set({
        courseId: course_id ? String(course_id) : cur.courseId,
        semesterId: semester_id ? String(semester_id) : cur.semesterId,
        subjectId: subject_id ? String(subject_id) : cur.subjectId,
        chapterId: chapter_id === undefined ? cur.chapterId : chapter_id || null,
        title: title ? String(title).trim() : cur.title,
        description: typeof description === 'string' ? description.trim() : cur.description,
        contentMarkdown: typeof content_markdown === 'string' ? content_markdown : cur.contentMarkdown,
        pdfUrl: pdf_url !== undefined ? sanitizeSafeUrl(pdf_url) : cur.pdfUrl,
        imageUrls: safeImages,
        isPublished: typeof is_published === 'boolean' ? is_published : cur.isPublished,
        updatedAt: new Date(),
      })
      .where(eq(notes.id, id));
    await logAdminActivity(req.admin!.id, req.admin!.email, 'update', 'note', id, 'Updated note');
    broadcastSync('notes', 'updated');
    res.json({ ok: true });
  })
);

adminRouter.delete(
  '/notes/:id',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    const id = String(req.params.id);
    await db.delete(notes).where(eq(notes.id, id));
    await logAdminActivity(req.admin!.id, req.admin!.email, 'delete', 'note', id, 'Deleted note');
    broadcastSync('notes', 'deleted');
    res.json({ ok: true });
  })
);

// IMPORTANT QUESTIONS + JSON IMPORT/EXPORT
adminRouter.get(
  '/important-questions',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const rows = await db
      .select({ iq: importantQuestions, subjectName: subjects.name, chapterTitle: chapters.title })
      .from(importantQuestions)
      .innerJoin(subjects, eq(subjects.id, importantQuestions.subjectId))
      .leftJoin(chapters, eq(chapters.id, importantQuestions.chapterId))
      .orderBy(desc(importantQuestions.createdAt));

    res.json({
      importantQuestions: rows.map(({ iq, subjectName, chapterTitle }) => ({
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
        subject_name: subjectName,
        chapter_title: chapterTitle || undefined,
      })),
    });
  })
);

adminRouter.post(
  '/important-questions',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    const {
      course_id,
      semester_id,
      subject_id,
      chapter_id,
      section_label,
      question_number,
      question_text,
      answer_text,
      marks,
      question_image_url,
      answer_image_url,
      is_published,
    } = req.body ?? {};
    if (!course_id || !semester_id || !subject_id || !question_text || !answer_text) {
      res.status(400).json({ error: 'Course, semester, subject, question, and answer are required.' });
      return;
    }
    const id = generateUuid();
    await db.insert(importantQuestions).values({
      id,
      courseId: String(course_id),
      semesterId: String(semester_id),
      subjectId: String(subject_id),
      chapterId: chapter_id ? String(chapter_id) : null,
      sectionLabel: String(section_label || 'Section A').trim(),
      questionNumber: Number(question_number || 1),
      questionText: String(question_text).trim(),
      answerText: String(answer_text).trim(),
      marks: Number(marks || 2),
      questionImageUrl: sanitizeSafeUrl(question_image_url),
      answerImageUrl: sanitizeSafeUrl(answer_image_url),
      isPublished: Boolean(is_published),
    });
    await logAdminActivity(req.admin!.id, req.admin!.email, 'create', 'important_question', id, 'Created important question');
    broadcastSync('important_questions', 'created');
    res.status(201).json({ id });
  })
);

adminRouter.patch(
  '/important-questions/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const existing = await db.select().from(importantQuestions).where(eq(importantQuestions.id, id)).limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }
    const cur = existing[0];
    const {
      chapter_id,
      section_label,
      question_number,
      question_text,
      answer_text,
      marks,
      question_image_url,
      answer_image_url,
      is_published,
    } = req.body ?? {};

    await db
      .update(importantQuestions)
      .set({
        chapterId: chapter_id === undefined ? cur.chapterId : chapter_id || null,
        sectionLabel: section_label ? String(section_label).trim() : cur.sectionLabel,
        questionNumber: typeof question_number === 'number' ? question_number : cur.questionNumber,
        questionText: question_text ? String(question_text).trim() : cur.questionText,
        answerText: answer_text ? String(answer_text).trim() : cur.answerText,
        marks: typeof marks === 'number' ? marks : cur.marks,
        questionImageUrl: question_image_url !== undefined ? sanitizeSafeUrl(question_image_url) : cur.questionImageUrl,
        answerImageUrl: answer_image_url !== undefined ? sanitizeSafeUrl(answer_image_url) : cur.answerImageUrl,
        isPublished: typeof is_published === 'boolean' ? is_published : cur.isPublished,
        updatedAt: new Date(),
      })
      .where(eq(importantQuestions.id, id));
    broadcastSync('important_questions', 'updated');
    res.json({ ok: true });
  })
);

adminRouter.post(
  '/important-questions/import',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    const { course_id, semester_id, subject_id, chapter_id, is_published, json_data } = req.body ?? {};
    if (!course_id || !semester_id || !subject_id) {
      res.status(400).json({ error: 'Target course, semester, and subject must be selected before importing.' });
      return;
    }

    let parsed = json_data;
    if (typeof json_data === 'string') {
      try {
        parsed = JSON.parse(json_data);
      } catch {
        res.status(400).json({ error: 'Invalid JSON syntax.' });
        return;
      }
    }

    const validation = validateImportantQuestionsJson(parsed);
    if (!validation.ok || !validation.data) {
      res.status(400).json({ error: validation.errors.join(' ') });
      return;
    }

    await db.transaction(async (tx) => {
      await tx.insert(importantQuestions).values(
        validation.data!.map((q) => ({
          id: generateUuid(),
          courseId: String(course_id),
          semesterId: String(semester_id),
          subjectId: String(subject_id),
          chapterId: chapter_id ? String(chapter_id) : null,
          sectionLabel: q.section_label,
          questionNumber: q.question_number,
          questionText: q.question_text,
          answerText: q.answer_text,
          marks: q.marks,
          isPublished: Boolean(is_published),
        }))
      );
    });

    await logAdminActivity(
      req.admin!.id,
      req.admin!.email,
      'import',
      'important_questions',
      String(subject_id),
      `Imported ${validation.data.length} important questions via JSON`
    );
    broadcastSync('important_questions', 'imported');
    res.status(201).json({ importedCount: validation.data.length });
  })
);

adminRouter.get(
  '/important-questions/export',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const subjectId = String(req.query.subject_id || '');
    const rows = subjectId
      ? await db
          .select()
          .from(importantQuestions)
          .where(eq(importantQuestions.subjectId, subjectId))
          .orderBy(asc(importantQuestions.sectionLabel), asc(importantQuestions.questionNumber))
      : await db
          .select()
          .from(importantQuestions)
          .orderBy(asc(importantQuestions.sectionLabel), asc(importantQuestions.questionNumber));

    const grouped = new Map<string, Array<{ no: number; q: string; marks: number; ans: string }>>();
    for (const r of rows) {
      if (!grouped.has(r.sectionLabel)) grouped.set(r.sectionLabel, []);
      grouped.get(r.sectionLabel)!.push({
        no: r.questionNumber,
        q: r.questionText,
        marks: r.marks,
        ans: r.answerText,
      });
    }
    res.json(Array.from(grouped.entries()).map(([sec, items]) => ({ sec, items })));
  })
);

adminRouter.delete(
  '/important-questions/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    await db.delete(importantQuestions).where(eq(importantQuestions.id, String(req.params.id)));
    broadcastSync('important_questions', 'deleted');
    res.json({ ok: true });
  })
);

// QUESTION PAPERS CRUD
adminRouter.get(
  '/question-papers',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const rows = await db
      .select({ paper: questionPapers, subjectName: subjects.name })
      .from(questionPapers)
      .innerJoin(subjects, eq(subjects.id, questionPapers.subjectId))
      .orderBy(desc(questionPapers.examYear), desc(questionPapers.createdAt));

    res.json({
      questionPapers: rows.map(({ paper: p, subjectName }) => ({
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
        subject_name: subjectName,
      })),
    });
  })
);

adminRouter.post(
  '/question-papers',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    const {
      course_id,
      semester_id,
      subject_id,
      title,
      exam_year,
      exam_session,
      pdf_url,
      image_urls,
      structured_data,
      is_published,
    } = req.body ?? {};
    if (!course_id || !semester_id || !subject_id || !title || !exam_year) {
      res.status(400).json({ error: 'Course, semester, subject, title, and exam year are required.' });
      return;
    }
    const id = generateUuid();
    await db.insert(questionPapers).values({
      id,
      courseId: String(course_id),
      semesterId: String(semester_id),
      subjectId: String(subject_id),
      title: String(title).trim(),
      examYear: Number(exam_year),
      examSession: String(exam_session || 'Annual').trim(),
      pdfUrl: sanitizeSafeUrl(pdf_url),
      imageUrls: Array.isArray(image_urls)
        ? image_urls.map((u) => sanitizeSafeUrl(String(u))).filter((u): u is string => Boolean(u))
        : [],
      structuredData: Array.isArray(structured_data) ? structured_data : [],
      isPublished: Boolean(is_published),
    });
    await logAdminActivity(req.admin!.id, req.admin!.email, 'create', 'question_paper', id, `Added question paper ${title}`);
    broadcastSync('question_papers', 'created');
    res.status(201).json({ id });
  })
);

adminRouter.patch(
  '/question-papers/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const existing = await db.select().from(questionPapers).where(eq(questionPapers.id, id)).limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Question paper not found.' });
      return;
    }
    const cur = existing[0];
    const { title, exam_year, exam_session, pdf_url, image_urls, is_published } = req.body ?? {};
    await db
      .update(questionPapers)
      .set({
        title: title ? String(title).trim() : cur.title,
        examYear: exam_year ? Number(exam_year) : cur.examYear,
        examSession: exam_session ? String(exam_session).trim() : cur.examSession,
        pdfUrl: pdf_url !== undefined ? sanitizeSafeUrl(pdf_url) : cur.pdfUrl,
        imageUrls: Array.isArray(image_urls) ? image_urls : cur.imageUrls,
        isPublished: typeof is_published === 'boolean' ? is_published : cur.isPublished,
        updatedAt: new Date(),
      })
      .where(eq(questionPapers.id, id));
    broadcastSync('question_papers', 'updated');
    res.json({ ok: true });
  })
);

adminRouter.delete(
  '/question-papers/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    await db.delete(questionPapers).where(eq(questionPapers.id, String(req.params.id)));
    broadcastSync('question_papers', 'deleted');
    res.json({ ok: true });
  })
);

// MOCK TESTS & MCQ BUILDER
adminRouter.get(
  '/mock-tests',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const rows = await db
      .select({ test: mockTests, subjectName: subjects.name, chapterTitle: chapters.title })
      .from(mockTests)
      .innerJoin(subjects, eq(subjects.id, mockTests.subjectId))
      .leftJoin(chapters, eq(chapters.id, mockTests.chapterId))
      .orderBy(desc(mockTests.createdAt));

    const qCounts = await db
      .select({ mockTestId: mockTestQuestions.mockTestId, cnt: count() })
      .from(mockTestQuestions)
      .groupBy(mockTestQuestions.mockTestId);
    const qMap = new Map(qCounts.map((r) => [r.mockTestId, Number(r.cnt)]));

    res.json({
      mockTests: rows.map(({ test: t, subjectName, chapterTitle }) => ({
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
        subject_name: subjectName,
        chapter_title: chapterTitle || undefined,
        question_count: qMap.get(t.id) || 0,
      })),
    });
  })
);

adminRouter.post(
  '/mock-tests',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    const {
      course_id,
      semester_id,
      subject_id,
      chapter_id,
      title,
      description,
      duration_minutes,
      passing_percentage,
      is_published,
    } = req.body ?? {};
    if (!course_id || !semester_id || !subject_id || !title || !duration_minutes) {
      res.status(400).json({ error: 'Course, semester, subject, title, and duration are required.' });
      return;
    }
    const id = generateUuid();
    await db.insert(mockTests).values({
      id,
      courseId: String(course_id),
      semesterId: String(semester_id),
      subjectId: String(subject_id),
      chapterId: chapter_id ? String(chapter_id) : null,
      title: String(title).trim(),
      description: String(description || '').trim(),
      durationMinutes: Math.max(1, Number(duration_minutes)),
      totalMarks: 0,
      passingPercentage: Math.max(0, Math.min(100, Number(passing_percentage || 40))),
      isPublished: Boolean(is_published),
    });
    await logAdminActivity(req.admin!.id, req.admin!.email, 'create', 'mock_test', id, `Created mock test ${title}`);
    broadcastSync('mock_tests', 'created');
    res.status(201).json({ id });
  })
);

adminRouter.patch(
  '/mock-tests/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const existing = await db.select().from(mockTests).where(eq(mockTests.id, id)).limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Mock test not found.' });
      return;
    }
    const cur = existing[0];
    const { title, description, duration_minutes, passing_percentage, is_published, chapter_id } = req.body ?? {};
    await db
      .update(mockTests)
      .set({
        title: title ? String(title).trim() : cur.title,
        description: typeof description === 'string' ? description.trim() : cur.description,
        durationMinutes: duration_minutes ? Math.max(1, Number(duration_minutes)) : cur.durationMinutes,
        passingPercentage: typeof passing_percentage === 'number' ? passing_percentage : cur.passingPercentage,
        chapterId: chapter_id === undefined ? cur.chapterId : chapter_id || null,
        isPublished: typeof is_published === 'boolean' ? is_published : cur.isPublished,
        updatedAt: new Date(),
      })
      .where(eq(mockTests.id, id));
    broadcastSync('mock_tests', 'updated');
    res.json({ ok: true });
  })
);

adminRouter.delete(
  '/mock-tests/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    await db.delete(mockTests).where(eq(mockTests.id, String(req.params.id)));
    broadcastSync('mock_tests', 'deleted');
    res.json({ ok: true });
  })
);

adminRouter.get(
  '/mock-tests/:id/questions',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const rows = await db
      .select()
      .from(mockTestQuestions)
      .where(eq(mockTestQuestions.mockTestId, String(req.params.id)))
      .orderBy(asc(mockTestQuestions.sortOrder));

    res.json({
      questions: rows.map((q) => ({
        id: q.id,
        mock_test_id: q.mockTestId,
        question_text: q.questionText,
        options: q.options,
        correct_option: q.correctOption,
        explanation: q.explanation,
        marks: q.marks,
        sort_order: q.sortOrder,
      })),
    });
  })
);

adminRouter.post(
  '/mock-tests/:id/questions',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const testId = String(req.params.id);
    const { question_text, options, correct_option, explanation, marks } = req.body ?? {};
    if (!question_text || !Array.isArray(options) || options.length < 2 || options.length > 4) {
      res.status(400).json({ error: 'Question text and 2-4 answer options are required.' });
      return;
    }
    const idx = Number(correct_option);
    if (!Number.isInteger(idx) || idx < 0 || idx >= options.length) {
      res.status(400).json({ error: 'Valid correct option index is required.' });
      return;
    }
    const cntRows = await db
      .select({ cnt: count() })
      .from(mockTestQuestions)
      .where(eq(mockTestQuestions.mockTestId, testId));
    const qId = generateUuid();
    await db.insert(mockTestQuestions).values({
      id: qId,
      mockTestId: testId,
      questionText: String(question_text).trim(),
      options: options.map((o) => String(o).trim()),
      correctOption: idx,
      explanation: String(explanation || '').trim(),
      marks: Math.max(1, Number(marks || 1)),
      sortOrder: Number(cntRows[0]?.cnt || 0) + 1,
    });
    await recomputeMockTestTotalMarks(testId);
    broadcastSync('mock_tests', 'question_added');
    res.status(201).json({ id: qId });
  })
);

adminRouter.patch(
  '/mock-tests/:id/questions/:questionId',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const testId = String(req.params.id);
    const questionId = String(req.params.questionId);
    const existing = await db
      .select()
      .from(mockTestQuestions)
      .where(and(eq(mockTestQuestions.id, questionId), eq(mockTestQuestions.mockTestId, testId)))
      .limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }
    const cur = existing[0];
    const { question_text, options, correct_option, explanation, marks } = req.body ?? {};
    await db
      .update(mockTestQuestions)
      .set({
        questionText: question_text ? String(question_text).trim() : cur.questionText,
        options: Array.isArray(options) ? options.map((o) => String(o).trim()) : cur.options,
        correctOption: typeof correct_option === 'number' ? correct_option : cur.correctOption,
        explanation: typeof explanation === 'string' ? explanation.trim() : cur.explanation,
        marks: typeof marks === 'number' ? Math.max(1, marks) : cur.marks,
      })
      .where(and(eq(mockTestQuestions.id, questionId), eq(mockTestQuestions.mockTestId, testId)));
    await recomputeMockTestTotalMarks(testId);
    broadcastSync('mock_tests', 'question_updated');
    res.json({ ok: true });
  })
);

adminRouter.delete(
  '/mock-tests/:id/questions/:questionId',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const testId = String(req.params.id);
    await db
      .delete(mockTestQuestions)
      .where(and(eq(mockTestQuestions.id, String(req.params.questionId)), eq(mockTestQuestions.mockTestId, testId)));
    await recomputeMockTestTotalMarks(testId);
    broadcastSync('mock_tests', 'question_deleted');
    res.json({ ok: true });
  })
);

adminRouter.post(
  '/mock-tests/:id/reorder',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const testId = String(req.params.id);
    const orderedIds = Array.isArray(req.body?.ordered_ids) ? (req.body.ordered_ids as string[]) : [];
    await db.transaction(async (tx) => {
      for (let i = 0; i < orderedIds.length; i++) {
        await tx
          .update(mockTestQuestions)
          .set({ sortOrder: i + 1 })
          .where(and(eq(mockTestQuestions.id, String(orderedIds[i])), eq(mockTestQuestions.mockTestId, testId)));
      }
    });
    broadcastSync('mock_tests', 'reordered');
    res.json({ ok: true });
  })
);

// ADVERTISEMENTS
adminRouter.get(
  '/advertisements',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const rows = await db.select().from(advertisements).orderBy(asc(advertisements.sortOrder), desc(advertisements.createdAt));
    res.json({
      advertisements: rows.map((a) => ({
        id: a.id,
        title: a.title,
        description: a.description,
        image_url: a.imageUrl,
        target_url: a.targetUrl,
        placement: a.placement,
        is_enabled: a.isEnabled,
        sort_order: a.sortOrder,
      })),
    });
  })
);

adminRouter.post(
  '/advertisements',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { title, description, image_url, target_url, placement, is_enabled, sort_order } = req.body ?? {};
    if (!title) {
      res.status(400).json({ error: 'Advertisement title is required.' });
      return;
    }
    const id = generateUuid();
    await db.insert(advertisements).values({
      id,
      title: String(title).trim(),
      description: String(description || '').trim(),
      imageUrl: sanitizeSafeUrl(image_url),
      targetUrl: sanitizeSafeUrl(target_url),
      placement: ['dashboard_banner', 'study_sidebar', 'footer_strip'].includes(placement)
        ? String(placement)
        : 'dashboard_banner',
      isEnabled: is_enabled !== false,
      sortOrder: Number(sort_order || 0),
    });
    broadcastSync('advertisements', 'created');
    res.status(201).json({ id });
  })
);

adminRouter.patch(
  '/advertisements/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const existing = await db.select().from(advertisements).where(eq(advertisements.id, id)).limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Advertisement not found.' });
      return;
    }
    const cur = existing[0];
    const { title, description, image_url, target_url, placement, is_enabled, sort_order } = req.body ?? {};
    await db
      .update(advertisements)
      .set({
        title: title ? String(title).trim() : cur.title,
        description: typeof description === 'string' ? description.trim() : cur.description,
        imageUrl: image_url !== undefined ? sanitizeSafeUrl(image_url) : cur.imageUrl,
        targetUrl: target_url !== undefined ? sanitizeSafeUrl(target_url) : cur.targetUrl,
        placement: placement || cur.placement,
        isEnabled: typeof is_enabled === 'boolean' ? is_enabled : cur.isEnabled,
        sortOrder: typeof sort_order === 'number' ? sort_order : cur.sortOrder,
        updatedAt: new Date(),
      })
      .where(eq(advertisements.id, id));
    broadcastSync('advertisements', 'updated');
    res.json({ ok: true });
  })
);

adminRouter.delete(
  '/advertisements/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    await db.delete(advertisements).where(eq(advertisements.id, String(req.params.id)));
    broadcastSync('advertisements', 'deleted');
    res.json({ ok: true });
  })
);

// TARGETED NOTIFICATIONS
adminRouter.get(
  '/notifications',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const rows = await db.select().from(notifications).orderBy(desc(notifications.publishedAt));
    const recCounts = await db
      .select({ notificationId: notificationRecipients.notificationId, cnt: count() })
      .from(notificationRecipients)
      .groupBy(notificationRecipients.notificationId);
    const readCounts = await db
      .select({ notificationId: notificationRecipients.notificationId, cnt: count() })
      .from(notificationRecipients)
      .where(eq(notificationRecipients.isRead, true))
      .groupBy(notificationRecipients.notificationId);

    const recMap = new Map(recCounts.map((r) => [r.notificationId, Number(r.cnt)]));
    const readMap = new Map(readCounts.map((r) => [r.notificationId, Number(r.cnt)]));

    res.json({
      notifications: rows.map((n) => ({
        id: n.id,
        title: n.title,
        message: n.message,
        image_url: n.imageUrl,
        target_scope: n.targetScope,
        target_course_id: n.targetCourseId,
        target_semester_id: n.targetSemesterId,
        published_at: n.publishedAt.toISOString(),
        recipient_count: recMap.get(n.id) || 0,
        read_count: readMap.get(n.id) || 0,
      })),
    });
  })
);

adminRouter.post(
  '/notifications',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    const { title, message, image_url, target_scope, target_course_id, target_semester_id, student_ids } = req.body ?? {};
    if (!title || !message) {
      res.status(400).json({ error: 'Notification title and message are required.' });
      return;
    }

    const scope = ['all', 'course', 'semester', 'students'].includes(target_scope) ? target_scope : 'all';
    const notifId = generateUuid();

    let targetStudents: Array<{ id: string }> = [];
    if (scope === 'all') {
      targetStudents = await db
        .select({ id: profiles.id })
        .from(profiles)
        .leftJoin(adminRoles, eq(adminRoles.userId, profiles.id))
        .where(isNull(adminRoles.id));
    } else if (scope === 'course' && target_course_id) {
      targetStudents = await db
        .select({ id: profiles.id })
        .from(profiles)
        .where(eq(profiles.courseId, String(target_course_id)));
    } else if (scope === 'semester' && target_semester_id) {
      targetStudents = await db
        .select({ id: profiles.id })
        .from(profiles)
        .where(eq(profiles.semesterId, String(target_semester_id)));
    } else if (scope === 'students' && Array.isArray(student_ids) && student_ids.length > 0) {
      targetStudents = student_ids.map((id) => ({ id: String(id) }));
    }

    await db.transaction(async (tx) => {
      await tx.insert(notifications).values({
        id: notifId,
        title: String(title).trim(),
        message: String(message).trim(),
        imageUrl: sanitizeSafeUrl(image_url),
        targetScope: scope,
        targetCourseId: target_course_id ? String(target_course_id) : null,
        targetSemesterId: target_semester_id ? String(target_semester_id) : null,
        createdBy: req.admin!.id,
      });

      if (targetStudents.length > 0) {
        await tx
          .insert(notificationRecipients)
          .values(
            targetStudents.map((s) => ({
              id: generateUuid(),
              notificationId: notifId,
              studentId: s.id,
              isRead: false,
            }))
          )
          .onConflictDoNothing();
      }
    });

    await logAdminActivity(
      req.admin!.id,
      req.admin!.email,
      'send',
      'notification',
      notifId,
      `Sent "${title}" to ${targetStudents.length} students`
    );
    broadcastSync('notifications', 'created');
    res.status(201).json({ id: notifId, recipientCount: targetStudents.length });
  })
);

adminRouter.delete(
  '/notifications/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    await db.delete(notifications).where(eq(notifications.id, String(req.params.id)));
    broadcastSync('notifications', 'deleted');
    res.json({ ok: true });
  })
);

// COMPLETE WEBSITE CUSTOMIZATION (SITE SETTINGS)
adminRouter.get(
  '/site-settings',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const settings = await getSiteSettings();
    res.json({ settings });
  })
);

adminRouter.put(
  '/site-settings',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    const b = req.body ?? {};
    const existing = await getSiteSettings();

    const nextSocials = Array.isArray(b.social_links)
      ? b.social_links
          .map((item: { label?: string; url?: string }) => ({
            label: String(item.label || '').trim(),
            url: sanitizeSafeUrl(item.url),
          }))
          .filter((s: { label: string; url: string | null }): s is { label: string; url: string } =>
            Boolean(s.label && s.url)
          )
      : existing.social_links;

    await db
      .update(siteSettings)
      .set({
        websiteName: String(b.website_name ?? existing.website_name).trim() || 'Vishwasity',
        logoUrl: b.logo_url !== undefined ? sanitizeSafeUrl(b.logo_url) : existing.logo_url,
        faviconUrl: b.favicon_url !== undefined ? sanitizeSafeUrl(b.favicon_url) : existing.favicon_url,
        tagline: String(b.tagline ?? existing.tagline),
        heroTitle: String(b.hero_title ?? existing.hero_title),
        websiteDescription: String(b.website_description ?? existing.website_description),
        primaryColor: sanitizeHexColor(b.primary_color, String(existing.primary_color)),
        secondaryColor: sanitizeHexColor(b.secondary_color, String(existing.secondary_color)),
        accentColor: sanitizeHexColor(b.accent_color, String(existing.accent_color)),
        backgroundColor: sanitizeHexColor(b.background_color, String(existing.background_color)),
        themeMode: b.theme_mode === 'dark' ? 'dark' : b.theme_mode === 'light' ? 'light' : existing.theme_mode,
        typographyFont: String(b.typography_font ?? existing.typography_font),
        cardAppearance: ['liquid_glass', 'solid_clean', 'bordered'].includes(b.card_appearance)
          ? b.card_appearance
          : existing.card_appearance,
        borderRadius: String(b.border_radius ?? existing.border_radius),
        bannerEnabled: typeof b.banner_enabled === 'boolean' ? b.banner_enabled : existing.banner_enabled,
        bannerText: String(b.banner_text ?? existing.banner_text),
        bannerImageUrl: b.banner_image_url !== undefined ? sanitizeSafeUrl(b.banner_image_url) : existing.banner_image_url,
        homepageSections: Array.isArray(b.homepage_sections) ? b.homepage_sections : existing.homepage_sections,
        featureSearch: typeof b.feature_search === 'boolean' ? b.feature_search : existing.feature_search,
        featureNotes: typeof b.feature_notes === 'boolean' ? b.feature_notes : existing.feature_notes,
        featureImportantQuestions:
          typeof b.feature_important_questions === 'boolean'
            ? b.feature_important_questions
            : existing.feature_important_questions,
        featurePyq: typeof b.feature_pyq === 'boolean' ? b.feature_pyq : existing.feature_pyq,
        featureMockTests: typeof b.feature_mock_tests === 'boolean' ? b.feature_mock_tests : existing.feature_mock_tests,
        featureBookmarks: typeof b.feature_bookmarks === 'boolean' ? b.feature_bookmarks : existing.feature_bookmarks,
        featureAds: typeof b.feature_ads === 'boolean' ? b.feature_ads : existing.feature_ads,
        registrationOpen:
          typeof b.registration_open === 'boolean' ? b.registration_open : existing.registration_open,
        requireStudentApproval:
          typeof b.require_student_approval === 'boolean'
            ? b.require_student_approval
            : existing.require_student_approval,
        maintenanceMode: typeof b.maintenance_mode === 'boolean' ? b.maintenance_mode : existing.maintenance_mode,
        maintenanceMessage: String(b.maintenance_message ?? existing.maintenance_message),
        contactEmail: String(b.contact_email ?? existing.contact_email),
        footerText: String(b.footer_text ?? existing.footer_text),
        socialLinks: nextSocials,
        registrationFields: Array.isArray(b.registration_fields)
          ? b.registration_fields
          : existing.registration_fields,
        updatedAt: new Date(),
      })
      .where(eq(siteSettings.id, 'global'));

    await logAdminActivity(
      req.admin!.id,
      req.admin!.email,
      'update',
      'site_settings',
      'global',
      'Updated website customization & settings'
    );
    broadcastSync('site_settings', 'updated');
    const updated = await getSiteSettings();
    res.json({ settings: updated });
  })
);

// NAVIGATION MANAGEMENT
adminRouter.get(
  '/navigation-items',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const rows = await db.select().from(navigationItems).orderBy(asc(navigationItems.sortOrder));
    res.json({
      navigationItems: rows.map((n) => ({
        id: n.id,
        label: n.label,
        route_key: n.routeKey,
        sort_order: n.sortOrder,
        is_enabled: n.isEnabled,
      })),
    });
  })
);

adminRouter.post(
  '/navigation-items',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { label, route_key, sort_order, is_enabled } = req.body ?? {};
    if (!label || !route_key) {
      res.status(400).json({ error: 'Label and route key are required.' });
      return;
    }
    const id = generateUuid();
    await db.insert(navigationItems).values({
      id,
      label: String(label).trim(),
      routeKey: String(route_key).trim(),
      sortOrder: Number(sort_order || 99),
      isEnabled: is_enabled !== false,
    });
    broadcastSync('navigation_items', 'created');
    res.status(201).json({ id });
  })
);

adminRouter.patch(
  '/navigation-items/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const existing = await db.select().from(navigationItems).where(eq(navigationItems.id, id)).limit(1);
    if (!existing[0]) {
      res.status(404).json({ error: 'Navigation item not found.' });
      return;
    }
    const cur = existing[0];
    const { label, route_key, sort_order, is_enabled } = req.body ?? {};
    await db
      .update(navigationItems)
      .set({
        label: label ? String(label).trim() : cur.label,
        routeKey: route_key ? String(route_key).trim() : cur.routeKey,
        sortOrder: typeof sort_order === 'number' ? sort_order : cur.sortOrder,
        isEnabled: typeof is_enabled === 'boolean' ? is_enabled : cur.isEnabled,
      })
      .where(eq(navigationItems.id, id));
    broadcastSync('navigation_items', 'updated');
    res.json({ ok: true });
  })
);

adminRouter.delete(
  '/navigation-items/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    await db.delete(navigationItems).where(eq(navigationItems.id, String(req.params.id)));
    broadcastSync('navigation_items', 'deleted');
    res.json({ ok: true });
  })
);

// ADMIN ROLES & ACTIVITY LOGS & BACKUP
adminRouter.get(
  '/roles',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const rows = await db
      .select({
        roleRow: adminRoles,
        fullName: profiles.fullName,
        email: profiles.email,
        isActive: profiles.isActive,
      })
      .from(adminRoles)
      .innerJoin(profiles, eq(profiles.id, adminRoles.userId))
      .orderBy(asc(adminRoles.createdAt));

    res.json({
      roles: rows.map(({ roleRow, fullName, email, isActive }) => ({
        id: roleRow.id,
        user_id: roleRow.userId,
        role: roleRow.role,
        permissions: roleRow.permissions,
        full_name: fullName,
        email,
        is_active: isActive,
      })),
    });
  })
);

adminRouter.post(
  '/roles',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    if (req.admin!.role !== 'super_admin') {
      res.status(403).json({ error: 'Only Super Admins can create additional administrator accounts.' });
      return;
    }
    const { full_name, email, password, role } = req.body ?? {};
    if (!full_name || !email || !password || String(password).length < 8) {
      res.status(400).json({ error: 'Full name, email, and password (min 8 chars) are required.' });
      return;
    }
    const validRole = ['super_admin', 'academic_admin', 'content_editor', 'moderator'].includes(role)
      ? role
      : 'content_editor';
    const normalizedEmail = String(email).trim().toLowerCase();

    let userId = '';
    const existing = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.email, normalizedEmail)).limit(1);
    if (existing[0]) {
      userId = existing[0].id;
    } else {
      userId = generateUuid();
      await db.insert(profiles).values({
        id: userId,
        fullName: String(full_name).trim(),
        email: normalizedEmail,
        passwordHash: hashPassword(String(password)),
        approvalStatus: 'approved',
        isActive: true,
        emailVerified: true,
      });
    }

    await db
      .insert(adminRoles)
      .values({ id: generateUuid(), userId, role: validRole, permissions: ['all'] })
      .onConflictDoUpdate({
        target: adminRoles.userId,
        set: { role: validRole, updatedAt: new Date() },
      });

    await logAdminActivity(
      req.admin!.id,
      req.admin!.email,
      'create',
      'admin_role',
      userId,
      `Assigned ${validRole} to ${normalizedEmail}`
    );
    res.status(201).json({ ok: true });
  })
);

adminRouter.delete(
  '/roles/:id',
  requireAdmin,
  asyncHandler(async (req: AdminAuthedRequest, res) => {
    if (req.admin!.role !== 'super_admin') {
      res.status(403).json({ error: 'Only Super Admins can revoke administrator roles.' });
      return;
    }
    const id = String(req.params.id);
    const target = await db.select({ userId: adminRoles.userId }).from(adminRoles).where(eq(adminRoles.id, id)).limit(1);
    if (target[0] && target[0].userId === req.admin!.id) {
      res.status(400).json({ error: 'You cannot revoke your own active Super Admin role.' });
      return;
    }
    await db.delete(adminRoles).where(eq(adminRoles.id, id));
    res.json({ ok: true });
  })
);

adminRouter.get(
  '/system-status',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const logRows = await db
      .select()
      .from(adminActivityLogs)
      .orderBy(desc(adminActivityLogs.createdAt))
      .limit(40);

    res.json({
      logs: logRows.map((l) => ({
        id: l.id,
        admin_id: l.adminId,
        admin_email: l.adminEmail,
        action: l.action,
        entity_type: l.entityType,
        entity_id: l.entityId,
        details: l.details,
        created_at: l.createdAt.toISOString(),
      })),
    });
  })
);

adminRouter.get(
  '/backup/export',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const [
      allCourses,
      allSemesters,
      allSubjects,
      allChapters,
      allNotes,
      allIqs,
      allPapers,
      allTests,
      allMcqs,
      allAds,
      allSettings,
      allNav,
    ] = await Promise.all([
      db.select().from(courses),
      db.select().from(semesters),
      db.select().from(subjects),
      db.select().from(chapters),
      db.select().from(notes),
      db.select().from(importantQuestions),
      db.select().from(questionPapers),
      db.select().from(mockTests),
      db.select().from(mockTestQuestions),
      db.select().from(advertisements),
      db.select().from(siteSettings),
      db.select().from(navigationItems),
    ]);

    res.json({
      exportedAt: new Date().toISOString(),
      courses: allCourses,
      semesters: allSemesters,
      subjects: allSubjects,
      chapters: allChapters,
      notes: allNotes,
      important_questions: allIqs,
      question_papers: allPapers,
      mock_tests: allTests,
      mock_test_questions: allMcqs,
      advertisements: allAds,
      site_settings: allSettings,
      navigation_items: allNav,
    });
  })
);
