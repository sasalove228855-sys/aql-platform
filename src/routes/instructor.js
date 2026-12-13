const express = require('express');
const multer = require('multer');
const { getDb } = require('../db/database');
const { requireAuth, requireRole } = require('../middleware/auth');
const {
  videoUploadMiddleware,
  pdfUploadMiddleware,
  lessonFilesUploadMiddleware,
  deleteUploadedFileByUrl,
} = require('../utils/uploads');

const router = express.Router();

router.use(requireAuth, requireRole('instructor', 'admin'));

function decodeOriginalFilename(rawName) {
  try {
    return Buffer.from(String(rawName || ''), 'latin1').toString('utf8');
  } catch {
    return String(rawName || '');
  }
}

// Direct MP4 / WebM / Ogg video upload (up to 500MB)
router.post('/upload/video', (req, res) => {
  videoUploadMiddleware(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'حجم الفيديو يتجاوز الحد الأقصى المسموح به (500 ميجابايت)' });
      }
      return res.status(400).json({ error: err.message || 'تعذر رفع ملف الفيديو' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'يرجى اختيار ملف فيديو MP4 أو WebM للرفع' });
    }
    res.status(201).json({
      message: 'تم رفع ملف الفيديو بنجاح',
      url: `/uploads/videos/${req.file.filename}`,
      filename: req.file.filename,
      original_name: decodeOriginalFilename(req.file.originalname),
      size: req.file.size,
    });
  });
});

// Direct PDF handout upload (up to 50MB)
router.post('/upload/pdf', (req, res) => {
  pdfUploadMiddleware(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'حجم ملف الـ PDF يتجاوز الحد الأقصى المسموح به (50 ميجابايت)' });
      }
      return res.status(400).json({ error: err.message || 'تعذر رفع ملف الـ PDF' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'يرجى اختيار ملف PDF للرفع' });
    }
    const originalName = decodeOriginalFilename(req.file.originalname);
    res.status(201).json({
      message: 'تم رفع ملف الملزمة (PDF) بنجاح',
      url: `/uploads/pdfs/${req.file.filename}`,
      filename: req.file.filename,
      original_name: originalName,
      size: req.file.size,
    });
  });
});

function assertCourseOwnership(db, courseId, user) {
  const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(courseId);
  if (!course) return { error: 'المقرر غير موجود', status: 404 };
  if (user.role !== 'admin' && course.instructor_id !== user.id) {
    return { error: 'لا يمكنك تعديل مقرر لا تملكه', status: 403 };
  }
  return { course };
}

// Instructor dashboard overview + own courses
router.get('/dashboard', (req, res) => {
  const db = getDb();
  const isAdmin = req.user.role === 'admin';
  const whereClause = isAdmin ? '' : 'WHERE c.instructor_id = ?';
  const params = isAdmin ? [] : [req.user.id];

  const courses = db
    .prepare(`
      SELECT
        c.*,
        u.full_name AS instructor_name,
        (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS lessons_count,
        (SELECT COUNT(*) FROM quizzes qz WHERE qz.course_id = c.id) AS quizzes_count,
        (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id) AS students_count,
        (SELECT COALESCE(SUM(p.amount_egp), 0) FROM payments p WHERE p.course_id = c.id AND p.status = 'approved') AS revenue_egp
      FROM courses c
      JOIN users u ON u.id = c.instructor_id
      ${whereClause}
      ORDER BY c.created_at DESC, c.id DESC
    `)
    .all(...params);

  const totalStudents = courses.reduce((sum, c) => sum + c.students_count, 0);
  const totalRevenue = courses.reduce((sum, c) => sum + c.revenue_egp, 0);
  const totalLessons = courses.reduce((sum, c) => sum + c.lessons_count, 0);

  res.json({
    stats: {
      coursesCount: courses.length,
      totalStudents,
      totalRevenue,
      totalLessons,
    },
    courses,
  });
});

// Create course
router.post('/courses', (req, res) => {
  const { title, code, description, academic_year, department, semester, price_egp, cover_image, is_published } =
    req.body || {};

  if (!title || String(title).trim().length < 3) {
    return res.status(400).json({ error: 'يرجى إدخال عنوان المقرر' });
  }
  if (!description || String(description).trim().length < 10) {
    return res.status(400).json({ error: 'يرجى إدخال وصف مختصر للمقرر (١٠ أحرف على الأقل)' });
  }

  const price = Math.max(0, Number(price_egp) || 0);
  const allowedCovers = [
    '/assets/course_accounting_cover.jpg',
    '/assets/course_management_cover.jpg',
    '/assets/course_finance_cover.jpg',
    '/assets/course_marketing_cover.jpg',
  ];
  const safeCover = allowedCovers.includes(cover_image)
    ? cover_image
    : '/assets/course_accounting_cover.jpg';

  const db = getDb();
  const result = db
    .prepare(`
      INSERT INTO courses (title, code, description, instructor_id, academic_year, department, semester, price_egp, cover_image, is_published)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      String(title).trim(),
      String(code || 'BUS-100').trim().toUpperCase(),
      String(description).trim(),
      req.user.id,
      String(academic_year || 'الفرقة الأولى'),
      String(department || 'المحاسبة'),
      String(semester || 'الفصل الدراسي الأول'),
      price,
      safeCover,
      is_published === false ? 0 : 1
    );

  const course = db.prepare('SELECT * FROM courses WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json({ message: 'تم إنشاء المقرر الدراسي بنجاح', course });
});

// Update course
router.put('/courses/:id', (req, res) => {
  const courseId = Number(req.params.id);
  const db = getDb();
  const check = assertCourseOwnership(db, courseId, req.user);
  if (check.error) return res.status(check.status).json({ error: check.error });

  const c = check.course;
  const { title, code, description, academic_year, department, semester, price_egp, cover_image, is_published } =
    req.body || {};

  db.prepare(`
    UPDATE courses
    SET title = ?, code = ?, description = ?, academic_year = ?, department = ?,
        semester = ?, price_egp = ?, cover_image = ?, is_published = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    title !== undefined ? String(title).trim() : c.title,
    code !== undefined ? String(code).trim().toUpperCase() : c.code,
    description !== undefined ? String(description).trim() : c.description,
    academic_year !== undefined ? String(academic_year) : c.academic_year,
    department !== undefined ? String(department) : c.department,
    semester !== undefined ? String(semester) : c.semester,
    price_egp !== undefined ? Math.max(0, Number(price_egp) || 0) : c.price_egp,
    cover_image !== undefined ? String(cover_image) : c.cover_image,
    is_published !== undefined ? (is_published ? 1 : 0) : c.is_published,
    courseId
  );

  const updated = db.prepare('SELECT * FROM courses WHERE id = ?').get(courseId);
  res.json({ message: 'تم تحديث بيانات المقرر', course: updated });
});

// Delete course
router.delete('/courses/:id', (req, res) => {
  const courseId = Number(req.params.id);
  const db = getDb();
  const check = assertCourseOwnership(db, courseId, req.user);
  if (check.error) return res.status(check.status).json({ error: check.error });

  db.prepare('DELETE FROM courses WHERE id = ?').run(courseId);
  res.json({ message: 'تم حذف المقرر بنجاح' });
});

// Get course curriculum (lessons + quizzes + students) for management
router.get('/courses/:id/manage', (req, res) => {
  const courseId = Number(req.params.id);
  const db = getDb();
  const check = assertCourseOwnership(db, courseId, req.user);
  if (check.error) return res.status(check.status).json({ error: check.error });

  const lessons = db
    .prepare('SELECT * FROM lessons WHERE course_id = ? ORDER BY order_index ASC, id ASC')
    .all(courseId);
  const quizzes = db
    .prepare('SELECT * FROM quizzes WHERE course_id = ? ORDER BY id ASC')
    .all(courseId);
  const students = db
    .prepare(`
      SELECT
        u.id, u.full_name, u.email, u.phone, u.academic_year, u.department,
        e.enrolled_at,
        (SELECT COUNT(*) FROM lesson_progress lp
          JOIN lessons l ON l.id = lp.lesson_id
          WHERE lp.student_id = u.id AND l.course_id = ?) AS completed_lessons
      FROM enrollments e
      JOIN users u ON u.id = e.student_id
      WHERE e.course_id = ?
      ORDER BY e.enrolled_at DESC
    `)
    .all(courseId, courseId)
    .map((s) => ({
      ...s,
      progress_percent: lessons.length ? Math.round((s.completed_lessons / lessons.length) * 100) : 0,
    }));

  res.json({ course: check.course, lessons, quizzes, students });
});

// Add lesson
router.post('/courses/:id/lessons', (req, res) => {
  const courseId = Number(req.params.id);
  const db = getDb();
  const check = assertCourseOwnership(db, courseId, req.user);
  if (check.error) return res.status(check.status).json({ error: check.error });

  const { title, summary, video_url, attachment_label, attachment_url, duration_minutes, is_free_preview } =
    req.body || {};

  if (!title || String(title).trim().length < 3) {
    return res.status(400).json({ error: 'يرجى إدخال عنوان المحاضرة' });
  }

  const maxOrder = db
    .prepare('SELECT COALESCE(MAX(order_index), 0) AS mx FROM lessons WHERE course_id = ?')
    .get(courseId).mx;

  const info = db
    .prepare(`
      INSERT INTO lessons (course_id, title, summary, video_url, attachment_label, attachment_url, duration_minutes, order_index, is_free_preview)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      courseId,
      String(title).trim(),
      String(summary || '').trim(),
      String(video_url || '').trim(),
      String(attachment_label || '').trim(),
      String(attachment_url || '').trim(),
      Math.max(1, Number(duration_minutes) || 35),
      maxOrder + 1,
      is_free_preview ? 1 : 0
    );

  const lesson = db.prepare('SELECT * FROM lessons WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ message: 'تمت إضافة المحاضرة بنجاح', lesson });
});

function cleanupUnusedUpload(db, oldUrl, column) {
  if (!oldUrl || (!oldUrl.startsWith('/uploads/videos/') && !oldUrl.startsWith('/uploads/pdfs/'))) {
    return;
  }
  const refCount = db
    .prepare(`SELECT COUNT(*) AS cnt FROM lessons WHERE ${column} = ?`)
    .get(oldUrl).cnt;
  if (refCount === 0) {
    deleteUploadedFileByUrl(oldUrl);
  }
}

function parseOptionalLessonFiles(req, res, next) {
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (!ct.includes('multipart/form-data')) return next();
  return lessonFilesUploadMiddleware(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'حجم الملف يتجاوز الحد الأقصى المسموح به (500 ميجابايت)' });
      }
      return res.status(400).json({ error: err.message || 'تعذر رفع الملف المرفق' });
    }
    return next();
  });
}

// Edit lesson (supports JSON or multipart/form-data, preserves old media if omitted, deletes old file on replace/remove)
router.put('/lessons/:lessonId', parseOptionalLessonFiles, (req, res) => {
  const lessonId = Number(req.params.lessonId);
  const db = getDb();
  const lesson = db.prepare('SELECT * FROM lessons WHERE id = ?').get(lessonId);
  if (!lesson) return res.status(404).json({ error: 'المحاضرة غير موجودة' });

  const check = assertCourseOwnership(db, lesson.course_id, req.user);
  if (check.error) {
    // Remove any newly uploaded multipart files if ownership failed
    const vFile = req.files?.video?.[0];
    const pFile = req.files?.pdf?.[0];
    if (vFile) deleteUploadedFileByUrl(`/uploads/videos/${vFile.filename}`);
    if (pFile) deleteUploadedFileByUrl(`/uploads/pdfs/${pFile.filename}`);
    return res.status(check.status).json({ error: check.error });
  }

  const body = req.body || {};
  const {
    title,
    summary,
    duration_minutes,
    order_index,
    is_free_preview,
    video_url,
    attachment_label,
    attachment_url,
    remove_video,
    remove_attachment,
  } = body;

  const nextTitle = title !== undefined ? String(title).trim() : lesson.title;
  if (!nextTitle || nextTitle.length < 3) {
    return res.status(400).json({ error: 'يرجى إدخال عنوان المحاضرة (٣ أحرف على الأقل)' });
  }

  const nextSummary = summary !== undefined ? String(summary).trim() : lesson.summary;
  const nextDuration =
    duration_minutes !== undefined
      ? Math.max(1, Number(duration_minutes) || lesson.duration_minutes)
      : lesson.duration_minutes;
  const nextOrder =
    order_index !== undefined
      ? Math.max(1, Number(order_index) || lesson.order_index)
      : lesson.order_index;
  const nextPreview =
    is_free_preview !== undefined
      ? is_free_preview === true ||
        is_free_preview === 'true' ||
        is_free_preview === 1 ||
        is_free_preview === '1'
        ? 1
        : 0
      : lesson.is_free_preview;

  const isTruthyFlag = (v) => v === true || v === 'true' || v === 1 || v === '1';

  // Video URL resolution: new multipart upload > explicit remove > provided video_url > preserve existing
  const uploadedVideo = req.files?.video?.[0];
  let nextVideoUrl = lesson.video_url;
  if (uploadedVideo) {
    nextVideoUrl = `/uploads/videos/${uploadedVideo.filename}`;
  } else if (isTruthyFlag(remove_video)) {
    nextVideoUrl = '';
  } else if (video_url !== undefined) {
    nextVideoUrl = String(video_url).trim();
  }

  // PDF attachment resolution: new multipart upload > explicit remove > provided attachment_url > preserve existing
  const uploadedPdf = req.files?.pdf?.[0];
  let nextAttachUrl = lesson.attachment_url;
  let nextAttachLabel =
    attachment_label !== undefined ? String(attachment_label).trim() : lesson.attachment_label;

  if (uploadedPdf) {
    nextAttachUrl = `/uploads/pdfs/${uploadedPdf.filename}`;
    if (!nextAttachLabel) {
      nextAttachLabel = decodeOriginalFilename(uploadedPdf.originalname);
    }
  } else if (isTruthyFlag(remove_attachment)) {
    nextAttachUrl = '';
    nextAttachLabel = '';
  } else if (attachment_url !== undefined) {
    nextAttachUrl = String(attachment_url).trim();
  }

  db.prepare(`
    UPDATE lessons
    SET title = ?, summary = ?, video_url = ?, attachment_label = ?, attachment_url = ?,
        duration_minutes = ?, order_index = ?, is_free_preview = ?
    WHERE id = ?
  `).run(
    nextTitle,
    nextSummary,
    nextVideoUrl,
    nextAttachLabel,
    nextAttachUrl,
    nextDuration,
    nextOrder,
    nextPreview,
    lessonId
  );

  // Clean up replaced or removed uploaded files from disk
  if (lesson.video_url && lesson.video_url !== nextVideoUrl) {
    cleanupUnusedUpload(db, lesson.video_url, 'video_url');
  }
  if (lesson.attachment_url && lesson.attachment_url !== nextAttachUrl) {
    cleanupUnusedUpload(db, lesson.attachment_url, 'attachment_url');
  }

  const updated = db.prepare('SELECT * FROM lessons WHERE id = ?').get(lessonId);
  res.json({ message: 'تم تحديث بيانات المحاضرة بنجاح', lesson: updated });
});

// Delete lesson (also removes orphaned uploaded video/PDF files)
router.delete('/lessons/:lessonId', (req, res) => {
  const lessonId = Number(req.params.lessonId);
  const db = getDb();
  const lesson = db.prepare('SELECT * FROM lessons WHERE id = ?').get(lessonId);
  if (!lesson) return res.status(404).json({ error: 'المحاضرة غير موجودة' });

  const check = assertCourseOwnership(db, lesson.course_id, req.user);
  if (check.error) return res.status(check.status).json({ error: check.error });

  db.prepare('DELETE FROM lessons WHERE id = ?').run(lessonId);
  cleanupUnusedUpload(db, lesson.video_url, 'video_url');
  cleanupUnusedUpload(db, lesson.attachment_url, 'attachment_url');

  res.json({ message: 'تم حذف المحاضرة' });
});

// Add quiz question
router.post('/courses/:id/quizzes', (req, res) => {
  const courseId = Number(req.params.id);
  const db = getDb();
  const check = assertCourseOwnership(db, courseId, req.user);
  if (check.error) return res.status(check.status).json({ error: check.error });

  const { question, option_a, option_b, option_c, option_d, correct_option, explanation } = req.body || {};
  if (!question || !option_a || !option_b || !option_c || !option_d) {
    return res.status(400).json({ error: 'يرجى استكمال نص السؤال والاختيارات الأربعة' });
  }
  const ans = String(correct_option || '').toLowerCase();
  if (!['a', 'b', 'c', 'd'].includes(ans)) {
    return res.status(400).json({ error: 'يرجى تحديد الإجابة الصحيحة (a أو b أو c أو d)' });
  }

  const info = db
    .prepare(`
      INSERT INTO quizzes (course_id, question, option_a, option_b, option_c, option_d, correct_option, explanation)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      courseId,
      String(question).trim(),
      String(option_a).trim(),
      String(option_b).trim(),
      String(option_c).trim(),
      String(option_d).trim(),
      ans,
      String(explanation || '').trim()
    );

  const quiz = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ message: 'تمت إضافة السؤال للاختبار بنجاح', quiz });
});

// Delete quiz question
router.delete('/quizzes/:quizId', (req, res) => {
  const quizId = Number(req.params.quizId);
  const db = getDb();
  const quiz = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(quizId);
  if (!quiz) return res.status(404).json({ error: 'السؤال غير موجود' });

  const check = assertCourseOwnership(db, quiz.course_id, req.user);
  if (check.error) return res.status(check.status).json({ error: check.error });

  db.prepare('DELETE FROM quizzes WHERE id = ?').run(quizId);
  res.json({ message: 'تم حذف السؤال' });
});

module.exports = router;
