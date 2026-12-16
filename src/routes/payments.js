const express = require('express');
const { getDb, getPublicSettingsMap } = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const { getClientIp } = require('../middleware/rateLimit');
const { saveBase64Receipt } = require('../utils/uploads');
const { logSecurityEvent } = require('../utils/security');
const { notifyNewPaymentSubmitted } = require('../utils/notifications');

const router = express.Router();

// Public Vodafone Cash & InstaPay receiving details
router.get('/settings', (_req, res) => {
  res.json({ settings: getPublicSettingsMap() });
});

// Logged-in student's payment history (supports single courses and bundles)
router.get('/my', requireAuth, (req, res) => {
  const db = getDb();
  const payments = db
    .prepare(`
      SELECT
        p.*,
        c.title AS course_title,
        c.code AS course_code,
        c.academic_year AS course_year,
        c.cover_image AS course_cover,
        b.title AS bundle_title,
        b.category AS bundle_category
      FROM payments p
      LEFT JOIN courses c ON c.id = p.course_id
      LEFT JOIN bundles b ON b.id = p.bundle_id
      WHERE p.student_id = ?
      ORDER BY p.created_at DESC, p.id DESC
    `)
    .all(req.user.id);

  res.json({ payments, settings: getPublicSettingsMap(db) });
});

// Student submits a new Vodafone Cash or InstaPay payment request (for a Course OR a Bundle)
router.post('/', requireAuth, (req, res) => {
  const { course_id, bundle_id, method, sender_account, reference_code, notes, receipt_data_url } =
    req.body || {};

  const hasBundle = bundle_id !== undefined && bundle_id !== null && bundle_id !== '';
  const bundleId = hasBundle ? Number(bundle_id) : null;
  const courseId = !hasBundle ? Number(course_id) : null;

  if (!hasBundle && !Number.isInteger(courseId)) {
    return res.status(400).json({ error: 'يرجى تحديد المقرر أو الباقة المطلوب الاشتراك بها' });
  }
  if (hasBundle && !Number.isInteger(bundleId)) {
    return res.status(400).json({ error: 'معرّف الباقة غير صالح' });
  }
  if (!['vodafone_cash', 'instapay'].includes(method)) {
    return res.status(400).json({ error: 'طريقة الدفع يجب أن تكون فودافون كاش أو إنستا باي' });
  }

  const cleanSender = String(sender_account || '').trim();
  if (!cleanSender || cleanSender.length < 5) {
    return res.status(400).json({
      error:
        method === 'vodafone_cash'
          ? 'يرجى إدخال رقم محفظة فودافون كاش المحوّل منها'
          : 'يرجى إدخال عنوان إنستا باي (IPA) أو رقم الهاتف المحوّل منه',
    });
  }

  const cleanRef = String(reference_code || '').trim();
  if (!cleanRef || cleanRef.length < 4) {
    return res.status(400).json({ error: 'يرجى إدخال الرقم المرجعي للعملية (Transaction ID)' });
  }

  const db = getDb();
  let targetCourseId = courseId;
  let targetBundleId = null;
  let amountEgp = 0;
  let itemTitle = '';

  if (hasBundle) {
    const bundle = db
      .prepare('SELECT id, title, price, is_active FROM bundles WHERE id = ?')
      .get(bundleId);
    if (!bundle || !bundle.is_active) {
      return res.status(404).json({ error: 'هذه الباقة غير متاحة للاشتراك حالياً' });
    }

    const bundleCourses = db
      .prepare(`
        SELECT c.id, c.title
        FROM bundle_courses bc
        JOIN courses c ON c.id = bc.course_id
        WHERE bc.bundle_id = ?
        ORDER BY c.id ASC
      `)
      .all(bundleId);

    if (!bundleCourses.length) {
      return res.status(400).json({ error: 'هذه الباقة لا تحتوي على مقررات حالياً' });
    }

    const enrolledRows = db
      .prepare('SELECT course_id FROM enrollments WHERE student_id = ?')
      .all(req.user.id);
    const enrolledSet = new Set(enrolledRows.map((r) => r.course_id));
    const allEnrolled = bundleCourses.every((c) => enrolledSet.has(c.id));
    if (allEnrolled) {
      return res.status(409).json({ error: 'أنت مشترك بالفعل في جميع مقررات هذه الباقة' });
    }

    const pendingBundle = db
      .prepare("SELECT id FROM payments WHERE student_id = ? AND bundle_id = ? AND status = 'pending'")
      .get(req.user.id, bundleId);
    if (pendingBundle) {
      return res
        .status(409)
        .json({ error: 'لديك طلب دفع قيد المراجعة بالفعل لهذه الباقة، يرجى انتظار تأكيد الإدارة' });
    }

    targetCourseId = bundleCourses[0].id;
    targetBundleId = bundle.id;
    amountEgp = bundle.price;
    itemTitle = bundle.title;
  } else {
    const course = db
      .prepare('SELECT id, title, price_egp, is_published FROM courses WHERE id = ?')
      .get(courseId);
    if (!course || !course.is_published) {
      return res.status(404).json({ error: 'المقرر غير متاح للاشتراك حالياً' });
    }

    const alreadyEnrolled = db
      .prepare('SELECT id FROM enrollments WHERE student_id = ? AND course_id = ?')
      .get(req.user.id, courseId);
    if (alreadyEnrolled) {
      return res.status(409).json({ error: 'أنت مشترك بالفعل في هذا المقرر' });
    }

    const pendingExists = db
      .prepare(
        "SELECT id FROM payments WHERE student_id = ? AND course_id = ? AND bundle_id IS NULL AND status = 'pending'"
      )
      .get(req.user.id, courseId);
    if (pendingExists) {
      return res
        .status(409)
        .json({ error: 'لديك طلب دفع قيد المراجعة بالفعل لهذا المقرر، يرجى انتظار تأكيد الإدارة' });
    }

    targetCourseId = course.id;
    amountEgp = course.price_egp;
    itemTitle = course.title;
  }

  let receiptUrl = '';
  try {
    receiptUrl = saveBase64Receipt(receipt_data_url);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  const info = db
    .prepare(`
      INSERT INTO payments (student_id, course_id, bundle_id, method, amount_egp, sender_account, reference_code, receipt_url, notes, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
    `)
    .run(
      req.user.id,
      targetCourseId,
      targetBundleId,
      method,
      amountEgp,
      cleanSender,
      cleanRef,
      receiptUrl,
      String(notes || '').trim()
    );

  const created = db
    .prepare(`
      SELECT p.*, c.title AS course_title, c.code AS course_code, b.title AS bundle_title
      FROM payments p
      LEFT JOIN courses c ON c.id = p.course_id
      LEFT JOIN bundles b ON b.id = p.bundle_id
      WHERE p.id = ?
    `)
    .get(info.lastInsertRowid);

  // Dispatch instant notifications (Telegram / WhatsApp / SMS)
  notifyNewPaymentSubmitted({
    student: req.user,
    course: { title: itemTitle },
    payment: created,
  });

  res.status(201).json({
    message: hasBundle
      ? 'تم إرسال إيصال الباقة بنجاح، سيتم تفعيل جميع مقررات الباقة فور مراجعة الإدارة.'
      : 'تم إرسال طلب الدفع وإيصال التحويل بنجاح، سيتم تفعيل المقرر فور مراجعة الإدارة.',
    payment: created,
  });
});

function isCodeExpired(expiresAt) {
  if (!expiresAt || !String(expiresAt).trim()) return false;
  const raw = String(expiresAt).trim();
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T23:59:59Z` : raw;
  const ts = Date.parse(normalized);
  if (Number.isNaN(ts)) return false;
  return ts < Date.now();
}

// Fast Activation Code Redemption (protected by codeRedeemLimiter in server.js)
router.post('/redeem-code', requireAuth, (req, res) => {
  const rawCode = String(req.body?.code || '')
    .trim()
    .toUpperCase();

  if (!rawCode || rawCode.length < 6) {
    return res.status(400).json({ error: 'يرجى إدخال كود التفعيل بشكل صحيح (مثال: AQL-XXXX-XXXX)' });
  }

  const db = getDb();
  let outcome = null;

  db.exec('BEGIN IMMEDIATE');
  try {
    const codeRow = db
      .prepare('SELECT * FROM activation_codes WHERE code = ?')
      .get(rawCode);

    if (!codeRow) {
      db.exec('ROLLBACK');
      return res.status(404).json({ error: 'كود التفعيل غير صحيح، يرجى التأكد من الحروف والأرقام' });
    }
    if (codeRow.status === 'used') {
      db.exec('ROLLBACK');
      return res.status(409).json({ error: 'هذا الكود تم استخدامه مسبقاً ولا يمكن استخدامه مرة أخرى' });
    }
    if (codeRow.status === 'cancelled') {
      db.exec('ROLLBACK');
      return res.status(400).json({ error: 'هذا الكود ملغي من قِبل الإدارة وغير صالح للاستخدام' });
    }
    if (isCodeExpired(codeRow.expires_at)) {
      db.exec('ROLLBACK');
      return res.status(400).json({ error: 'انتهت صلاحية كود التفعيل هذا' });
    }

    let targetCourseIds = [];
    let targetTitle = '';
    let activatedType = 'course';

    if (codeRow.bundle_id) {
      const bundle = db.prepare('SELECT id, title FROM bundles WHERE id = ?').get(codeRow.bundle_id);
      if (!bundle) {
        db.exec('ROLLBACK');
        return res.status(404).json({ error: 'الباقة المرتبطة بهذا الكود لم تعد موجودة' });
      }
      const bCourses = db
        .prepare('SELECT course_id FROM bundle_courses WHERE bundle_id = ?')
        .all(bundle.id);
      if (!bCourses.length) {
        db.exec('ROLLBACK');
        return res.status(400).json({ error: 'الباقة المرتبطة بالكود لا تحتوي على مقررات حالياً' });
      }
      targetCourseIds = bCourses.map((r) => r.course_id);
      targetTitle = bundle.title;
      activatedType = 'bundle';
    } else if (codeRow.course_id) {
      const course = db.prepare('SELECT id, title FROM courses WHERE id = ?').get(codeRow.course_id);
      if (!course) {
        db.exec('ROLLBACK');
        return res.status(404).json({ error: 'المقرر المرتبط بهذا الكود لم يعد موجوداً' });
      }
      targetCourseIds = [course.id];
      targetTitle = course.title;
      activatedType = 'course';
    } else {
      db.exec('ROLLBACK');
      return res.status(400).json({ error: 'هذا الكود غير مرتبط بمقرر أو باقة صالحة' });
    }

    const existingRows = db
      .prepare('SELECT course_id FROM enrollments WHERE student_id = ?')
      .all(req.user.id);
    const existingSet = new Set(existingRows.map((r) => r.course_id));
    const alreadyHasAll = targetCourseIds.every((cid) => existingSet.has(cid));
    if (alreadyHasAll) {
      db.exec('ROLLBACK');
      return res.status(409).json({
        error:
          activatedType === 'bundle'
            ? 'أنت مشترك بالفعل في جميع مقررات هذه الباقة — لم يتم استهلاك الكود'
            : 'أنت مشترك بالفعل في هذا المقرر — لم يتم استهلاك الكود',
      });
    }

    const upd = db
      .prepare(`
        UPDATE activation_codes
        SET status = 'used', used_by = ?, used_at = datetime('now')
        WHERE id = ? AND status = 'unused'
      `)
      .run(req.user.id, codeRow.id);

    if (upd.changes !== 1) {
      db.exec('ROLLBACK');
      return res.status(409).json({ error: 'تعذر تفعيل الكود لأنه استُخدم للتو' });
    }

    const enrollStmt = db.prepare(`
      INSERT OR IGNORE INTO enrollments (student_id, course_id)
      VALUES (?, ?)
    `);
    for (const cid of targetCourseIds) {
      enrollStmt.run(req.user.id, cid);
    }

    db.exec('COMMIT');

    outcome = {
      activated_type: activatedType,
      title: targetTitle,
      course_ids: targetCourseIds,
      enrolled_courses_count: targetCourseIds.length,
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {}
    throw err;
  }

  logSecurityEvent({
    userId: req.user.id,
    eventType: 'code_redeemed',
    ipAddress: getClientIp(req),
    details: `تفعيل كود (${rawCode}) — ${outcome.title}`,
  });

  res.json({
    message:
      outcome.activated_type === 'bundle'
        ? `تم تفعيل «${outcome.title}» (${outcome.enrolled_courses_count} مقررات) في حسابك فوراً!`
        : `تم تفعيل مقرر «${outcome.title}» في حسابك فوراً!`,
    ...outcome,
  });
});

module.exports = router;
