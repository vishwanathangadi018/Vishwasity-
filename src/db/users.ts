import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  advertisements,
  chapters,
  courses,
  importantQuestions,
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
  subjects,
  users,
} from './schema.ts';
import { generateUuid, hashPassword } from '../server/auth.ts';
import type { Profile, SiteSettings } from '../types/vishwasity.ts';

export async function getOrCreateUser(uid: string, email: string) {
  try {
    const result = await db
      .insert(users)
      .values({ uid, email })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export function formatSiteSettings(row: typeof siteSettings.$inferSelect): SiteSettings {
  return {
    id: row.id,
    website_name: row.websiteName,
    logo_url: row.logoUrl,
    favicon_url: row.faviconUrl,
    tagline: row.tagline,
    hero_title: row.heroTitle,
    website_description: row.websiteDescription,
    primary_color: row.primaryColor,
    secondary_color: row.secondaryColor,
    accent_color: row.accentColor,
    background_color: row.backgroundColor,
    theme_mode: row.themeMode === 'dark' ? 'dark' : 'light',
    typography_font: row.typographyFont,
    card_appearance:
      row.cardAppearance === 'solid_clean' || row.cardAppearance === 'bordered'
        ? row.cardAppearance
        : 'liquid_glass',
    border_radius: row.borderRadius,
    banner_enabled: Boolean(row.bannerEnabled),
    banner_text: row.bannerText,
    banner_image_url: row.bannerImageUrl,
    homepage_sections: Array.isArray(row.homepageSections)
      ? row.homepageSections
      : ['hero', 'quick_access', 'courses', 'recent', 'advertisements'],
    feature_search: Boolean(row.featureSearch),
    feature_notes: Boolean(row.featureNotes),
    feature_important_questions: Boolean(row.featureImportantQuestions),
    feature_pyq: Boolean(row.featurePyq),
    feature_mock_tests: Boolean(row.featureMockTests),
    feature_bookmarks: Boolean(row.featureBookmarks),
    feature_ads: Boolean(row.featureAds),
    registration_open: Boolean(row.registrationOpen),
    require_student_approval: Boolean(row.requireStudentApproval),
    maintenance_mode: Boolean(row.maintenanceMode),
    maintenance_message: row.maintenanceMessage,
    contact_email: row.contactEmail,
    footer_text: row.footerText,
    social_links: Array.isArray(row.socialLinks) ? row.socialLinks : [],
    registration_fields: Array.isArray(row.registrationFields) ? row.registrationFields : [],
    updated_at: row.updatedAt.toISOString(),
  };
}

export function formatProfileRow(
  row: typeof profiles.$inferSelect,
  courseName?: string | null,
  semesterName?: string | null
): Profile {
  return {
    id: row.id,
    full_name: row.fullName,
    email: row.email,
    phone: row.phone || '',
    roll_number: row.rollNumber || '',
    course_id: row.courseId || null,
    semester_id: row.semesterId || null,
    avatar_url: row.avatarUrl || null,
    approval_status:
      row.approvalStatus === 'approved' || row.approvalStatus === 'rejected'
        ? row.approvalStatus
        : 'pending',
    is_active: Boolean(row.isActive),
    email_verified: Boolean(row.emailVerified),
    custom_fields: row.customFields || {},
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
    course_name: courseName || undefined,
    semester_name: semesterName || undefined,
  };
}

let seedDone = false;
let seedInFlight: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (seedDone) return;
  if (seedInFlight) return seedInFlight;

  seedInFlight = (async () => {
    try {
      const existingSettings = await db
        .select({ id: siteSettings.id })
        .from(siteSettings)
        .where(eq(siteSettings.id, 'global'))
        .limit(1);

      const isInitialSetup = existingSettings.length === 0;
      if (isInitialSetup) {
        await db
          .insert(siteSettings)
          .values({
            id: 'global',
            websiteName: 'Vishwasity',
            bannerImageUrl: '/src/assets/images/vishwasity_hero_campus_1796389141810.jpg',
            socialLinks: [
              { label: 'Academic Helpdesk', url: 'https://vishwasity.edu/help' },
              { label: 'Library Portal', url: 'https://vishwasity.edu/library' },
            ],
          })
          .onConflictDoNothing();
      }

      const navCountRows = await db.select({ cnt: count() }).from(navigationItems);
      if (Number(navCountRows[0]?.cnt || 0) === 0) {
        await db.insert(navigationItems).values([
          { id: generateUuid(), label: 'Dashboard', routeKey: 'dashboard', sortOrder: 1, isEnabled: true },
          { id: generateUuid(), label: 'Subjects', routeKey: 'subjects', sortOrder: 2, isEnabled: true },
          { id: generateUuid(), label: 'Mock Tests', routeKey: 'mock-tests', sortOrder: 3, isEnabled: true },
          { id: generateUuid(), label: 'Bookmarks', routeKey: 'bookmarks', sortOrder: 4, isEnabled: true },
          { id: generateUuid(), label: 'Profile', routeKey: 'profile', sortOrder: 5, isEnabled: true },
        ]);
      }

      const courseCountRows = await db.select({ cnt: count() }).from(courses);
      if (isInitialSetup && Number(courseCountRows[0]?.cnt || 0) === 0) {
        const csCourseId = generateUuid();
        const meCourseId = generateUuid();

        await db.insert(courses).values([
          {
            id: csCourseId,
            name: 'B.Tech Computer Science & Engineering',
            code: 'BT-CSE',
            description:
              'Core algorithms, operating systems, distributed computing, and modern software architecture across eight structured semesters.',
            imageUrl: '/src/assets/images/vishwasity_course_cs_1796389141078.jpg',
            isActive: true,
            sortOrder: 1,
          },
          {
            id: meCourseId,
            name: 'B.Tech Mechanical Engineering',
            code: 'BT-ME',
            description:
              'Thermodynamics, fluid mechanics, machine design, and precision manufacturing systems with complete semester resources.',
            imageUrl: '/src/assets/images/vishwasity_course_engineering_1796389142133.jpg',
            isActive: true,
            sortOrder: 2,
          },
        ]);

        const csSemIds: string[] = [];
        const meSemIds: string[] = [];
        const semInserts: Array<typeof semesters.$inferInsert> = [];
        for (let i = 1; i <= 6; i++) {
          const csId = generateUuid();
          const meId = generateUuid();
          csSemIds.push(csId);
          meSemIds.push(meId);
          semInserts.push(
            { id: csId, courseId: csCourseId, name: `Semester ${i}`, semesterNumber: i, isActive: true },
            { id: meId, courseId: meCourseId, name: `Semester ${i}`, semesterNumber: i, isActive: true }
          );
        }
        await db.insert(semesters).values(semInserts);

        const dsaId = generateUuid();
        const osId = generateUuid();
        const dbmsId = generateUuid();
        const thermoId = generateUuid();

        await db.insert(subjects).values([
          {
            id: dsaId,
            courseId: csCourseId,
            semesterId: csSemIds[2],
            name: 'Data Structures & Algorithms',
            code: 'CS301',
            description: 'Asymptotic analysis, trees, graphs, balanced search structures, and dynamic programming.',
            credits: 4,
            isActive: true,
            sortOrder: 1,
          },
          {
            id: osId,
            courseId: csCourseId,
            semesterId: csSemIds[2],
            name: 'Operating Systems',
            code: 'CS302',
            description: 'Process scheduling, concurrency, deadlocks, virtual memory, and file system internals.',
            credits: 4,
            isActive: true,
            sortOrder: 2,
          },
          {
            id: dbmsId,
            courseId: csCourseId,
            semesterId: csSemIds[3],
            name: 'Database Management Systems',
            code: 'CS401',
            description: 'Relational algebra, normalization, B+ trees, ACID transactions, and query optimization.',
            credits: 4,
            isActive: true,
            sortOrder: 1,
          },
          {
            id: thermoId,
            courseId: meCourseId,
            semesterId: meSemIds[2],
            name: 'Engineering Thermodynamics',
            code: 'ME301',
            description: 'Laws of thermodynamics, entropy, ideal cycles, and steam power systems.',
            credits: 4,
            isActive: true,
            sortOrder: 1,
          },
        ]);

        const ch1Id = generateUuid();
        const ch2Id = generateUuid();
        const ch3Id = generateUuid();
        const osCh1Id = generateUuid();

        await db.insert(chapters).values([
          {
            id: ch1Id,
            subjectId: dsaId,
            title: 'Unit 1: Asymptotic Complexity & Arrays',
            unitNumber: 1,
            description: 'Big-O, Omega, Theta notations, recurrence relations, and Master Theorem.',
            sortOrder: 1,
            isVisible: true,
          },
          {
            id: ch2Id,
            subjectId: dsaId,
            title: 'Unit 2: Trees, AVL & Heaps',
            unitNumber: 2,
            description: 'Binary search trees, AVL rotations, priority queues, and heap sort.',
            sortOrder: 2,
            isVisible: true,
          },
          {
            id: ch3Id,
            subjectId: dsaId,
            title: 'Unit 3: Graph Algorithms & Shortest Paths',
            unitNumber: 3,
            description: 'BFS, DFS, Dijkstra, Bellman-Ford, and minimum spanning trees.',
            sortOrder: 3,
            isVisible: true,
          },
          {
            id: osCh1Id,
            subjectId: osId,
            title: 'Unit 1: Processes, Threads & CPU Scheduling',
            unitNumber: 1,
            description: 'PCB lifecycle, context switching, FCFS, SJF, and Round Robin scheduling.',
            sortOrder: 1,
            isVisible: true,
          },
        ]);

        await db.insert(notes).values([
          {
            id: generateUuid(),
            courseId: csCourseId,
            semesterId: csSemIds[2],
            subjectId: dsaId,
            chapterId: ch1Id,
            title: 'Recurrence Relations & Master Theorem Complete Guide',
            description: 'Concise derivations and solved recurrence examples for exam preparation.',
            contentMarkdown:
              '# Recurrence Relations & Master Theorem\n\n## 1. Asymptotic Bounds\n- **Big-O (Upper Bound)**: $f(n) = O(g(n))$ if there exist constants $c > 0, n_0 \\ge 0$ such that $0 \\le f(n) \\le c \\cdot g(n)$ for all $n \\ge n_0$.\n- **Omega (Lower Bound)**: Captures best-case growth rate.\n- **Theta (Tight Bound)**: Both upper and lower bounds coincide.\n\n## 2. Master Theorem Form\nFor recurrences of the form:\n`T(n) = aT(n/b) + f(n)` where `a >= 1, b > 1`:\n1. Compare `f(n)` with `n^(log_b a)`.\n2. **Case 1**: If `f(n)` grows polynomially slower, `T(n) = Theta(n^(log_b a))`. Example: Binary tree traversal.\n3. **Case 2**: If both grow at the same rate, multiply by `log n`. Example: Merge Sort `T(n) = 2T(n/2) + n => Theta(n log n)`.\n4. **Case 3**: If `f(n)` dominates and satisfies the regularity condition, `T(n) = Theta(f(n))`.',
            isPublished: true,
          },
          {
            id: generateUuid(),
            courseId: csCourseId,
            semesterId: csSemIds[2],
            subjectId: dsaId,
            chapterId: ch2Id,
            title: 'AVL Tree Rotations & Balance Factors',
            description: 'Step-by-step visual logic for LL, RR, LR, and RL height balancing.',
            contentMarkdown:
              '# AVL Tree Rotations\n\nAn AVL tree maintains the height-balance invariant: for every node, `|height(left) - height(right)| <= 1`.\n\n## Four Rebalancing Cases\n1. **Left-Left (LL)**: Single Right Rotation.\n2. **Right-Right (RR)**: Single Left Rotation.\n3. **Left-Right (LR)**: Left Rotation on left child, then Right Rotation on root.\n4. **Right-Left (RL)**: Right Rotation on right child, then Left Rotation on root.\n\nAll lookup, insertion, and deletion operations stay strictly `O(log n)` in the worst case.',
            isPublished: true,
          },
          {
            id: generateUuid(),
            courseId: csCourseId,
            semesterId: csSemIds[2],
            subjectId: osId,
            chapterId: osCh1Id,
            title: 'CPU Scheduling Algorithms & Turnaround Formulas',
            description: 'Waiting time, turnaround time, and preemptive vs non-preemptive trade-offs.',
            contentMarkdown:
              '# CPU Scheduling Fundamentals\n\n- **Turnaround Time (TAT)** = Completion Time - Arrival Time\n- **Waiting Time (WT)** = Turnaround Time - Burst Time\n\n## Key Policies\n- **SJF (Shortest Job First)**: Minimizes average waiting time for a given batch.\n- **Round Robin**: Uses a fixed time quantum `q` to guarantee fair response time in interactive systems.',
            isPublished: true,
          },
        ]);

        await db.insert(importantQuestions).values([
          {
            id: generateUuid(),
            courseId: csCourseId,
            semesterId: csSemIds[2],
            subjectId: dsaId,
            chapterId: ch1Id,
            sectionLabel: 'Section A (2M)',
            questionNumber: 1,
            questionText: 'Define time complexity and explain why constants are dropped in Big-O notation.',
            answerText:
              'Time complexity measures how the number of elementary operations scales with input size n. Leading constants are dropped because Big-O characterizes asymptotic growth behavior as n approaches infinity, independent of specific hardware clock speeds.',
            marks: 2,
            isPublished: true,
          },
          {
            id: generateUuid(),
            courseId: csCourseId,
            semesterId: csSemIds[2],
            subjectId: dsaId,
            chapterId: ch2Id,
            sectionLabel: 'Section B (5M)',
            questionNumber: 2,
            questionText: 'Compare a Binary Search Tree with an AVL Tree during skewed insertions.',
            answerText:
              'Inserting sorted keys into a standard BST degenerates it into a linked list of height O(n), causing O(n) search times. An AVL tree triggers O(1) rotations upon balance factor violation (|BF| > 1), guaranteeing O(log n) height and lookup.',
            marks: 5,
            isPublished: true,
          },
          {
            id: generateUuid(),
            courseId: csCourseId,
            semesterId: csSemIds[2],
            subjectId: dsaId,
            chapterId: ch3Id,
            sectionLabel: 'Section C (10M)',
            questionNumber: 3,
            questionText: 'Trace Dijkstra’s shortest path algorithm and explain why it fails on negative edge weights.',
            answerText:
              'Dijkstra greedily finalizes the unvisited vertex with minimum tentative distance using a min-priority queue, running in O((V + E) log V). It assumes adding an edge never decreases path length; negative edges violate this greedy invariant because a later negative edge could shorten an already finalized vertex. Use Bellman-Ford O(VE) for graphs with negative edges.',
            marks: 10,
            isPublished: true,
          },
        ]);

        await db.insert(questionPapers).values({
          id: generateUuid(),
          courseId: csCourseId,
          semesterId: csSemIds[2],
          subjectId: dsaId,
          title: 'CS301 End-Semester Examination Paper (2025)',
          examYear: 2025,
          examSession: 'Winter Regular',
          structuredData: [
            {
              section: 'Part A — Short Conceptual (2 Marks each)',
              questions: [
                '1. State the Master Theorem recurrence conditions.',
                '2. Differentiate between BFS and DFS space complexity.',
              ],
            },
            {
              section: 'Part B — Analytical Problems (10 Marks each)',
              questions: [
                '3. Construct an AVL tree by inserting keys: 30, 20, 40, 10, 25, 35, 50, 5.',
                '4. Derive Kruskal’s MST algorithm using Union-Find with path compression.',
              ],
            },
          ],
          isPublished: true,
        });

        const mockTestId = generateUuid();
        await db.insert(mockTests).values({
          id: mockTestId,
          courseId: csCourseId,
          semesterId: csSemIds[2],
          subjectId: dsaId,
          chapterId: ch1Id,
          title: 'DSA Unit 1 & 2 Assessment Test',
          description: 'Timed conceptual & complexity evaluation covering asymptotics, AVL balancing, and heap operations.',
          durationMinutes: 15,
          totalMarks: 8,
          passingPercentage: 50,
          isPublished: true,
        });

        await db.insert(mockTestQuestions).values([
          {
            id: generateUuid(),
            mockTestId,
            questionText: 'What is the worst-case time complexity of searching for a key in a balanced AVL tree with n nodes?',
            options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
            correctOption: 1,
            explanation: 'Because an AVL tree keeps height strictly bounded by 1.44 log2(n), search always completes in O(log n).',
            marks: 2,
            sortOrder: 1,
          },
          {
            id: generateUuid(),
            mockTestId,
            questionText: 'Using the Master Theorem, what is the tight bound for T(n) = 2T(n/2) + n?',
            options: ['Theta(n)', 'Theta(log n)', 'Theta(n log n)', 'Theta(n^2)'],
            correctOption: 2,
            explanation: 'Here a = 2, b = 2, so n^(log_2 2) = n, matching f(n) = n (Case 2), yielding Theta(n log n).',
            marks: 2,
            sortOrder: 2,
          },
          {
            id: generateUuid(),
            mockTestId,
            questionText: 'Which traversal of a Binary Search Tree outputs elements in non-decreasing sorted order?',
            options: ['Preorder', 'Inorder', 'Postorder', 'Level-order'],
            correctOption: 1,
            explanation: 'Inorder traversal visits Left -> Root -> Right, matching the BST ordering invariant.',
            marks: 2,
            sortOrder: 3,
          },
          {
            id: generateUuid(),
            mockTestId,
            questionText: 'What is the time complexity of building a binary heap from an unsorted array of n elements using bottom-up heapify?',
            options: ['O(n)', 'O(n log n)', 'O(log n)', 'O(n^2)'],
            correctOption: 0,
            explanation: 'Bottom-up Floyd heap construction converges as a geometric series bounded by O(n).',
            marks: 2,
            sortOrder: 4,
          },
        ]);

        await db.insert(advertisements).values({
          id: generateUuid(),
          title: 'National Academic Merit Scholarship 2026',
          description: 'Applications open for undergraduate engineering and computer science merit grants.',
          imageUrl: '/src/assets/images/vishwasity_ad_scholarship_1796389144028.jpg',
          targetUrl: 'https://vishwasity.edu/scholarships',
          placement: 'dashboard_banner',
          isEnabled: true,
          sortOrder: 1,
        });

        const demoStudentId = generateUuid();
        await db.insert(profiles).values({
          id: demoStudentId,
          fullName: 'Aarav Sharma (Demo Student)',
          email: 'student@vishwasity.edu',
          passwordHash: hashPassword('Student@2026'),
          phone: '+91 98765 43210',
          rollNumber: 'VSH-2026-CS042',
          courseId: csCourseId,
          semesterId: csSemIds[2],
          approvalStatus: 'approved',
          isActive: true,
          emailVerified: true,
        });

        const welcomeNotifId = generateUuid();
        await db.insert(notifications).values({
          id: welcomeNotifId,
          title: 'Semester 3 Study Resources Published',
          message:
            'Updated unit notes, 2M/5M/10M important questions, and the timed DSA Mock Test are now open for B.Tech CSE Semester 3.',
          targetScope: 'course',
          targetCourseId: csCourseId,
        });
        await db.insert(notificationRecipients).values({
          id: generateUuid(),
          notificationId: welcomeNotifId,
          studentId: demoStudentId,
          isRead: false,
        });
      }

      seedDone = true;
    } catch (error) {
      seedInFlight = null;
      console.error('Database initialization failed:', error);
      throw new Error('Database initialization failed. Please try again later.', { cause: error });
    }
  })();

  return seedInFlight;
}

export async function getSiteSettings(): Promise<SiteSettings> {
  await ensureSeeded();
  try {
    const rows = await db.select().from(siteSettings).where(eq(siteSettings.id, 'global')).limit(1);
    if (!rows[0]) {
      throw new Error('Site settings record missing');
    }
    return formatSiteSettings(rows[0]);
  } catch (error) {
    console.error('Failed to fetch site settings:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getProfileWithRelations(profileId: string) {
  try {
    const rows = await db
      .select({
        profile: profiles,
        courseName: courses.name,
        semesterName: semesters.name,
      })
      .from(profiles)
      .leftJoin(courses, eq(courses.id, profiles.courseId))
      .leftJoin(semesters, eq(semesters.id, profiles.semesterId))
      .where(eq(profiles.id, profileId))
      .limit(1);
    if (!rows[0]) return null;
    return formatProfileRow(rows[0].profile, rows[0].courseName, rows[0].semesterName);
  } catch (error) {
    console.error('Database query failed in getProfileWithRelations:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
