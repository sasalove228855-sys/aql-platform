const express = require('express');
const { getDb, getPublicSettingsMap: getSettingsMap } = require('../db/database');
const { optionalAuth, requireAuth } = require('../middleware/auth');

const router = express.Router();

// Public course catalog with Faculty of Business filters
router.get('/', optionalAuth, (req, res) => {
  const { year, department, q } = req.query;
  const db = getDb();

  const clauses = ['c.is_published = 1'];
  const params = [];

  if (year && year !== 'الكل') {
    clauses.push('c.academic_year = ?');
    params.push(String(year));
  }
  if (department && department !== 'الكل') {
    clauses.push('c.department = ?');
    params.push(String(department));
  }
  if (q && String(q).trim()) {
    const like = `%${String(q).trim()}%`;
    clauses.push('(c.title LIKE ? OR c.code LIKE ? OR c.description LIKE ? OR u.full_name LIKE ?)');
    params.push(like, like, like, like);
  }

  const sql = `
    SELECT
      c.*,
      u.full_name AS instructor_name,
      u.bio AS instructor_bio,
      (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS lessons_count,
      (SELECT COALESCE(SUM(l.duration_minutes), 0) FROM lessons l WHERE l.course_id = c.id) AS total_minutes,
      (SELECT COUNT(*) FROM quizzes qz WHERE qz.course_id = c.id) AS quizzes_count,
      (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id) AS students_count
    FROM courses c
    JOIN users u ON u.id = c.instructor_id
    WHERE ${clauses.join(' AND ')}
    ORDER BY
      CASE c.academic_year
        WHEN 'معادلة كلية الأعمال' THEN 0
        WHEN 'الفرقة الأولى' THEN 1
        WHEN 'الفرقة الثانية' THEN 2
        WHEN 'الفرقة الثالثة' THEN 3
        WHEN 'الفرقة الرابعة' THEN 4
        WHEN 'الشهادات المهنية' THEN 5
        ELSE 6
      END,
      c.id ASC
  `;

  const courses = db.prepare(sql).all(...params);

  let enrolledSet = new Set();
  let pendingMap = new Map();

  if (req.user) {
    const enrollRows = db.prepare('SELECT course_id FROM enrollments WHERE student_id = ?').all(req.user.id);
    enrolledSet = new Set(enrollRows.map((r) => r.course_id));

    const payRows = db
      .prepare("SELECT course_id, status, method, id FROM payments WHERE student_id = ? ORDER BY id DESC")
      .all(req.user.id);
    for (const p of payRows) {
      if (!pendingMap.has(p.course_id)) {
        pendingMap.set(p.course_id, p);
      }
    }
  }

  const enriched = courses.map((c) => {
    const isOwnerOrAdmin = req.user && (req.user.role === 'admin' || req.user.id === c.instructor_id);
    const enrolled = enrolledSet.has(c.id) || Boolean(isOwnerOrAdmin);
    const latestPayment = pendingMap.get(c.id) || null;
    return {
      ...c,
      is_enrolled: enrolled,
      latest_payment: latestPayment,
    };
  });

  // Aggregate platform stats for public hero
  const stats = {
    coursesCount: db.prepare('SELECT COUNT(*) AS c FROM courses WHERE is_published = 1').get().c,
    studentsCount: db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'student'").get().c,
    instructorsCount: db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'instructor'").get().c,
    lessonsCount: db.prepare('SELECT COUNT(*) AS c FROM lessons').get().c,
  };

  res.json({ courses: enriched, stats, settings: getSettingsMap(db) });
});

// Student's enrolled courses with completion progress
router.get('/student/enrolled', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT
        c.*,
        e.enrolled_at,
        u.full_name AS instructor_name,
        (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS lessons_count,
        (SELECT COUNT(*) FROM lesson_progress lp
          JOIN lessons l ON l.id = lp.lesson_id
          WHERE lp.student_id = ? AND l.course_id = c.id) AS completed_lessons,
        (SELECT COUNT(*) FROM quizzes qz WHERE qz.course_id = c.id) AS quizzes_count,
        (SELECT score || '/' || total_questions FROM quiz_attempts qa
          WHERE qa.student_id = ? AND qa.course_id = c.id
          ORDER BY qa.id DESC LIMIT 1) AS last_quiz_score
      FROM enrollments e
      JOIN courses c ON c.id = e.course_id
      JOIN users u ON u.id = c.instructor_id
      WHERE e.student_id = ?
      ORDER BY e.enrolled_at DESC
    `)
    .all(req.user.id, req.user.id, req.user.id);

  const courses = rows.map((r) => ({
    ...r,
    progress_percent: r.lessons_count > 0 ? Math.round((r.completed_lessons / r.lessons_count) * 100) : 0,
  }));

  res.json({ courses });
});

// Single course detail with lessons, progress, and access control
router.get('/:id', optionalAuth, (req, res) => {
  const courseId = Number(req.params.id);
  if (!Number.isInteger(courseId)) {
    return res.status(400).json({ error: 'معرّف المقرر غير صالح' });
  }

  const db = getDb();
  const course = db
    .prepare(`
      SELECT
        c.*,
        u.full_name AS instructor_name,
        u.bio AS instructor_bio,
        u.department AS instructor_department,
        (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id) AS students_count
      FROM courses c
      JOIN users u ON u.id = c.instructor_id
      WHERE c.id = ?
    `)
    .get(courseId);

  if (!course) {
    return res.status(404).json({ error: 'المقرر غير موجود' });
  }

  const isPrivileged =
    req.user && (req.user.role === 'admin' || req.user.id === course.instructor_id);
  const enrollment = req.user
    ? db
        .prepare('SELECT id, enrolled_at FROM enrollments WHERE student_id = ? AND course_id = ?')
        .get(req.user.id, courseId)
    : null;
  const hasFullAccess = Boolean(isPrivileged || enrollment);

  if (!course.is_published && !isPrivileged) {
    return res.status(404).json({ error: 'هذا المقرر غير متاح حالياً' });
  }

  const rawLessons = db
    .prepare('SELECT * FROM lessons WHERE course_id = ? ORDER BY order_index ASC, id ASC')
    .all(courseId);

  const completedSet = new Set();
  if (req.user) {
    const progRows = db
      .prepare(`
        SELECT lp.lesson_id FROM lesson_progress lp
        JOIN lessons l ON l.id = lp.lesson_id
        WHERE lp.student_id = ? AND l.course_id = ?
      `)
      .all(req.user.id, courseId);
    for (const r of progRows) completedSet.add(r.lesson_id);
  }

  const lessons = rawLessons.map((l) => {
    const canView = hasFullAccess || Boolean(l.is_free_preview);
    return {
      id: l.id,
      course_id: l.course_id,
      title: l.title,
      duration_minutes: l.duration_minutes,
      order_index: l.order_index,
      is_free_preview: Boolean(l.is_free_preview),
      is_locked: !canView,
      is_completed: completedSet.has(l.id),
      summary: canView ? l.summary : 'اشترك في المقرر عبر فودافون كاش أو إنستا باي لفتح المحاضرة كاملة وملخصها الدراسي.',
      video_url: canView ? l.video_url : '',
      attachment_label: canView ? l.attachment_label : '',
      attachment_url: canView ? l.attachment_url : '',
    };
  });

  const quizzesCount = db.prepare('SELECT COUNT(*) AS cnt FROM quizzes WHERE course_id = ?').get(courseId).cnt;
  const latestPayment = req.user
    ? db
        .prepare('SELECT * FROM payments WHERE student_id = ? AND course_id = ? ORDER BY id DESC LIMIT 1')
        .get(req.user.id, courseId)
    : null;

  const latestQuizAttempt = req.user
    ? db
        .prepare('SELECT * FROM quiz_attempts WHERE student_id = ? AND course_id = ? ORDER BY id DESC LIMIT 1')
        .get(req.user.id, courseId)
    : null;

  const progressPercent =
    lessons.length > 0 ? Math.round((completedSet.size / lessons.length) * 100) : 0;

  res.json({
    course: {
      ...course,
      is_enrolled: hasFullAccess,
      enrolled_at: enrollment ? enrollment.enrolled_at : null,
      quizzes_count: quizzesCount,
      progress_percent: progressPercent,
      completed_lessons: completedSet.size,
      latest_payment: latestPayment,
      latest_quiz_attempt: latestQuizAttempt,
    },
    lessons,
    payment_settings: getSettingsMap(db),
  });
});

// Toggle lesson completion for enrolled student
router.post('/:courseId/lessons/:lessonId/toggle-progress', requireAuth, (req, res) => {
  const courseId = Number(req.params.courseId);
  const lessonId = Number(req.params.lessonId);
  const db = getDb();

  const enrolled = db
    .prepare('SELECT id FROM enrollments WHERE student_id = ? AND course_id = ?')
    .get(req.user.id, courseId);
  const course = db.prepare('SELECT instructor_id FROM courses WHERE id = ?').get(courseId);

  if (!enrolled && req.user.role !== 'admin' && (!course || course.instructor_id !== req.user.id)) {
    return res.status(403).json({ error: 'يجب الاشتراك في المقرر لتسجيل التقدم الدراسي' });
  }

  const lesson = db.prepare('SELECT id FROM lessons WHERE id = ? AND course_id = ?').get(lessonId, courseId);
  if (!lesson) {
    return res.status(404).json({ error: 'المحاضرة غير موجودة' });
  }

  const existing = db
    .prepare('SELECT id FROM lesson_progress WHERE student_id = ? AND lesson_id = ?')
    .get(req.user.id, lessonId);

  let completed = false;
  if (existing) {
    db.prepare('DELETE FROM lesson_progress WHERE id = ?').run(existing.id);
    completed = false;
  } else {
    db.prepare('INSERT INTO lesson_progress (student_id, lesson_id) VALUES (?, ?)').run(req.user.id, lessonId);
    completed = true;
  }

  res.json({ lesson_id: lessonId, completed });
});

// Fetch course quiz
router.get('/:id/quiz', requireAuth, (req, res) => {
  const courseId = Number(req.params.id);
  const db = getDb();
  const course = db.prepare('SELECT id, title, instructor_id FROM courses WHERE id = ?').get(courseId);
  if (!course) return res.status(404).json({ error: 'المقرر غير موجود' });

  const isPrivileged = req.user.role === 'admin' || req.user.id === course.instructor_id;
  const enrolled = db
    .prepare('SELECT id FROM enrollments WHERE student_id = ? AND course_id = ?')
    .get(req.user.id, courseId);

  if (!isPrivileged && !enrolled) {
    return res.status(403).json({ error: 'الاختبار متاح فقط للطلاب المشتركين في المقرر' });
  }

  const rows = db.prepare('SELECT * FROM quizzes WHERE course_id = ? ORDER BY id ASC').all(courseId);
  const questions = rows.map((q) => ({
    id: q.id,
    question: q.question,
    option_a: q.option_a,
    option_b: q.option_b,
    option_c: q.option_c,
    option_d: q.option_d,
    ...(isPrivileged ? { correct_option: q.correct_option, explanation: q.explanation } : {}),
  }));

  res.json({ course_id: courseId, course_title: course.title, questions });
});

// Submit quiz answers & grade
router.post('/:id/quiz/submit', requireAuth, (req, res) => {
  const courseId = Number(req.params.id);
  const answers = (req.body && req.body.answers) || {};
  const db = getDb();

  const course = db.prepare('SELECT id, instructor_id FROM courses WHERE id = ?').get(courseId);
  if (!course) return res.status(404).json({ error: 'المقرر غير موجود' });

  const isPrivileged = req.user.role === 'admin' || req.user.id === course.instructor_id;
  const enrolled = db
    .prepare('SELECT id FROM enrollments WHERE student_id = ? AND course_id = ?')
    .get(req.user.id, courseId);

  if (!isPrivileged && !enrolled) {
    return res.status(403).json({ error: 'الاختبار متاح للطلاب المشتركين فقط' });
  }

  const rows = db.prepare('SELECT * FROM quizzes WHERE course_id = ? ORDER BY id ASC').all(courseId);
  if (!rows.length) {
    return res.status(400).json({ error: 'لا توجد أسئلة مضافة لهذا المقرر بعد' });
  }

  let score = 0;
  const results = rows.map((q) => {
    const selected = String(answers[q.id] || '').toLowerCase();
    const isCorrect = selected === q.correct_option;
    if (isCorrect) score += 1;
    return {
      question_id: q.id,
      selected_option: selected,
      correct_option: q.correct_option,
      is_correct: isCorrect,
      explanation: q.explanation,
    };
  });

  db.prepare(
    'INSERT INTO quiz_attempts (student_id, course_id, score, total_questions) VALUES (?, ?, ?, ?)'
  ).run(req.user.id, courseId, score, rows.length);

  res.json({
    score,
    total_questions: rows.length,
    percent: Math.round((score / rows.length) * 100),
    results,
  });
});

module.exports = router;
