const crypto = require('node:crypto');
const express = require('express');
const { getDb, getSettingsMap, getPublicSettingsMap } = require('../db/database');
const { requireAuth, requireRole, revokeAllUserSessions } = require('../middleware/auth');
const { getClientIp } = require('../middleware/rateLimit');
const { hashPassword } = require('../utils/password');
const { logSecurityEvent, resetUserDevices } = require('../utils/security');
const {
  notifyPaymentReviewed,
  sendTelegram,
  sendWhatsApp,
  sendSMS,
  maskSecret,
} = require('../utils/notifications');

const router = express.Router();

router.use(requireAuth, requireRole('admin'));

// Executive Admin Dashboard Analytics
router.get('/dashboard', (_req, res) => {
  const db = getDb();

  const totalRevenue = db
    .prepare("SELECT COALESCE(SUM(amount_egp), 0) AS total FROM payments WHERE status = 'approved'")
    .get().total;
  const vodafoneRevenue = db
    .prepare(
      "SELECT COALESCE(SUM(amount_egp), 0) AS total FROM payments WHERE status = 'approved' AND method = 'vodafone_cash'"
    )
    .get().total;
  const instapayRevenue = db
    .prepare(
      "SELECT COALESCE(SUM(amount_egp), 0) AS total FROM payments WHERE status = 'approved' AND method = 'instapay'"
    )
    .get().total;

  const pendingPayments = db
    .prepare("SELECT COUNT(*) AS cnt FROM payments WHERE status = 'pending'")
    .get().cnt;
  const approvedPayments = db
    .prepare("SELECT COUNT(*) AS cnt FROM payments WHERE status = 'approved'")
    .get().cnt;
  const rejectedPayments = db
    .prepare("SELECT COUNT(*) AS cnt FROM payments WHERE status = 'rejected'")
    .get().cnt;

  const studentsCount = db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'student'").get().cnt;
  const instructorsCount = db
    .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'instructor'")
    .get().cnt;
  const coursesCount = db.prepare('SELECT COUNT(*) AS cnt FROM courses').get().cnt;
  const enrollmentsCount = db.prepare('SELECT COUNT(*) AS cnt FROM enrollments').get().cnt;
  const blockedDevicesCount = db
    .prepare("SELECT COUNT(*) AS cnt FROM security_logs WHERE event_type = 'device_blocked'")
    .get().cnt;
  const bundlesCount = db.prepare('SELECT COUNT(*) AS cnt FROM bundles').get().cnt;
  const unusedCodesCount = db
    .prepare("SELECT COUNT(*) AS cnt FROM activation_codes WHERE status = 'unused'")
    .get().cnt;
  const usedCodesCount = db
    .prepare("SELECT COUNT(*) AS cnt FROM activation_codes WHERE status = 'used'")
    .get().cnt;

  res.json({
    stats: {
      totalRevenue,
      vodafoneRevenue,
      instapayRevenue,
      pendingPayments,
      approvedPayments,
      rejectedPayments,
      studentsCount,
      instructorsCount,
      coursesCount,
      enrollmentsCount,
      blockedDevicesCount,
      bundlesCount,
      unusedCodesCount,
      usedCodesCount,
    },
    settings: getPublicSettingsMap(db),
  });
});

// List all Vodafone Cash & InstaPay payments with filters (including Bundle payments)
router.get('/payments', (req, res) => {
  const { status, method, q } = req.query;
  const db = getDb();

  const clauses = ['1=1'];
  const params = [];

  if (status && status !== 'all') {
    clauses.push('p.status = ?');
    params.push(String(status));
  }
  if (method && method !== 'all') {
    clauses.push('p.method = ?');
    params.push(String(method));
  }
  if (q && String(q).trim()) {
    const like = `%${String(q).trim()}%`;
    clauses.push(
      '(u.full_name LIKE ? OR u.email LIKE ? OR p.sender_account LIKE ? OR p.reference_code LIKE ? OR c.title LIKE ? OR b.title LIKE ?)'
    );
    params.push(like, like, like, like, like, like);
  }

  const payments = db
    .prepare(`
      SELECT
        p.*,
        u.full_name AS student_name,
        u.email AS student_email,
        u.phone AS student_phone,
        u.academic_year AS student_year,
        u.department AS student_department,
        c.title AS course_title,
        c.code AS course_code,
        b.title AS bundle_title,
        (SELECT COUNT(*) FROM bundle_courses bc WHERE bc.bundle_id = p.bundle_id) AS bundle_courses_count,
        inst.full_name AS instructor_name,
        rev.full_name AS reviewer_name
      FROM payments p
      JOIN users u ON u.id = p.student_id
      LEFT JOIN courses c ON c.id = p.course_id
      LEFT JOIN bundles b ON b.id = p.bundle_id
      LEFT JOIN users inst ON inst.id = c.instructor_id
      LEFT JOIN users rev ON rev.id = p.reviewed_by
      WHERE ${clauses.join(' AND ')}
      ORDER BY CASE p.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, p.created_at DESC, p.id DESC
    `)
    .all(...params);

  res.json({ payments });
});

// Approve or Reject a Vodafone Cash / InstaPay payment request (activates all courses if bundle_id is set)
router.post('/payments/:id/review', (req, res) => {
  const paymentId = Number(req.params.id);
  const { action, admin_note } = req.body || {};

  if (!['approve', 'reject'].includes(action)) {
    return res.status(400).json({ error: 'الإجراء المطلوب غير صالح' });
  }

  const db = getDb();
  const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(paymentId);
  if (!payment) {
    return res.status(404).json({ error: 'طلب الدفع غير موجود' });
  }

  const nextStatus = action === 'approve' ? 'approved' : 'rejected';
  const note =
    String(admin_note || '').trim() ||
    (action === 'approve'
      ? payment.bundle_id
        ? 'تمت مطابقة الإيصال وتفعيل جميع مقررات الباقة بنجاح.'
        : 'تمت مطابقة الإيصال وتفعيل اشتراك الطالب بنجاح.'
      : 'لم يتم التحقق من صحة التحويل، يرجى مراجعة البيانات وإعادة المحاولة.');

  let activatedCount = 1;
  db.exec('BEGIN');
  try {
    db.prepare(`
      UPDATE payments
      SET status = ?, admin_note = ?, reviewed_by = ?, reviewed_at = datetime('now')
      WHERE id = ?
    `).run(nextStatus, note, req.user.id, paymentId);

    if (action === 'approve') {
      const enrollStmt = db.prepare(`
        INSERT OR IGNORE INTO enrollments (student_id, course_id, payment_id)
        VALUES (?, ?, ?)
      `);
      if (payment.bundle_id) {
        const bCourses = db
          .prepare('SELECT course_id FROM bundle_courses WHERE bundle_id = ?')
          .all(payment.bundle_id);
        if (bCourses.length) {
          activatedCount = bCourses.length;
          for (const row of bCourses) {
            enrollStmt.run(payment.student_id, row.course_id, paymentId);
          }
        } else if (payment.course_id) {
          enrollStmt.run(payment.student_id, payment.course_id, paymentId);
        }
      } else if (payment.course_id) {
        enrollStmt.run(payment.student_id, payment.course_id, paymentId);
      }
    } else {
      db.prepare('DELETE FROM enrollments WHERE payment_id = ?').run(paymentId);
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  logSecurityEvent({
    userId: req.user.id,
    eventType: action === 'approve' ? 'payment_approved' : 'payment_rejected',
    ipAddress: getClientIp(req),
    details: `${action === 'approve' ? 'قبول' : 'رفض'} طلب الدفع #${paymentId} (${payment.bundle_id ? `باقة #${payment.bundle_id}` : `مقرر #${payment.course_id}`} — ${payment.method} — ${payment.amount_egp} ج.م)`,
  });

  const student = db.prepare('SELECT id, full_name, email, phone FROM users WHERE id = ?').get(payment.student_id);
  const bundle = payment.bundle_id
    ? db.prepare('SELECT id, title FROM bundles WHERE id = ?').get(payment.bundle_id)
    : null;
  const course = payment.course_id
    ? db.prepare('SELECT id, title, code FROM courses WHERE id = ?').get(payment.course_id)
    : null;
  const targetTitle = bundle ? bundle.title : course ? course.title : 'اشتراك منصة عقل';
  if (student) {
    notifyPaymentReviewed({
      student,
      course: { title: targetTitle },
      payment,
      action,
      adminNote: note,
    });
  }

  const updated = db.prepare('SELECT * FROM payments WHERE id = ?').get(paymentId);
  res.json({
    message:
      action === 'approve'
        ? payment.bundle_id
          ? `تم قبول الدفع وتفعيل جميع مقررات الباقة (${activatedCount} مقررات) للطالب تلقائياً`
          : 'تم قبول الدفع وتفعيل المقرر للطالب تلقائياً'
        : 'تم رفض طلب الدفع وإرسال الملاحظة للطالب',
    payment: updated,
  });
});

// Users management (with bound devices visibility)
router.get('/users', (req, res) => {
  const { role } = req.query;
  const db = getDb();
  const where = role && role !== 'all' ? 'WHERE u.role = ?' : '';
  const params = role && role !== 'all' ? [String(role)] : [];

  const users = db
    .prepare(`
      SELECT
        u.id, u.full_name, u.email, u.phone, u.role, u.academic_year, u.department, u.bio, u.is_active, u.created_at,
        (SELECT COUNT(*) FROM enrollments e WHERE e.student_id = u.id) AS enrollments_count,
        (SELECT COUNT(*) FROM courses c WHERE c.instructor_id = u.id) AS courses_count,
        (SELECT COUNT(*) FROM user_devices ud WHERE ud.user_id = u.id) AS devices_count,
        (SELECT GROUP_CONCAT(ud.device_label, '، ') FROM user_devices ud WHERE ud.user_id = u.id) AS device_labels
      FROM users u
      ${where}
      ORDER BY CASE u.role WHEN 'admin' THEN 0 WHEN 'instructor' THEN 1 ELSE 2 END, u.created_at DESC
    `)
    .all(...params);

  res.json({ users });
});

// Reset bound devices & revoke sessions for a user (e.g. student changed phone)
router.post('/users/:id/reset-devices', (req, res) => {
  const userId = Number(req.params.id);
  const db = getDb();
  const target = db.prepare('SELECT id, full_name FROM users WHERE id = ?').get(userId);
  if (!target) return res.status(404).json({ error: 'المستخدم غير موجود' });

  const removed = resetUserDevices(userId, req.user.id, getClientIp(req));
  res.json({
    message: `تم فك ارتباط الأجهزة (${removed}) وإنهاء الجلسات النشطة للطالب ${target.full_name}`,
    removed,
  });
});

// Admin creates a new user
router.post('/users', (req, res) => {
  const { full_name, email, phone, password, role, academic_year, department, bio } = req.body || {};

  if (!full_name || String(full_name).trim().length < 3) {
    return res.status(400).json({ error: 'يرجى إدخال الاسم الكامل' });
  }
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return res.status(400).json({ error: 'البريد الإلكتروني غير صالح' });
  }
  if (!password || String(password).length < 8) {
    return res.status(400).json({ error: 'كلمة المرور يجب أن تكون ٨ أحرف على الأقل' });
  }
  if (!['admin', 'instructor', 'student'].includes(role)) {
    return res.status(400).json({ error: 'الدور الوظيفي غير صالح' });
  }

  const db = getDb();
  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (exists) {
    return res.status(409).json({ error: 'البريد الإلكتروني مسجل مسبقاً' });
  }

  const info = db
    .prepare(`
      INSERT INTO users (full_name, email, phone, password_hash, role, academic_year, department, bio, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
    `)
    .run(
      String(full_name).trim(),
      normalizedEmail,
      String(phone || '').trim(),
      hashPassword(password),
      role,
      String(academic_year || ''),
      String(department || ''),
      String(bio || '').trim()
    );

  const created = db
    .prepare(
      'SELECT id, full_name, email, phone, role, academic_year, department, bio, is_active, created_at FROM users WHERE id = ?'
    )
    .get(info.lastInsertRowid);

  logSecurityEvent({
    userId: req.user.id,
    eventType: 'user_created',
    ipAddress: getClientIp(req),
    details: `إنشاء حساب جديد (${role}): ${created.full_name}`,
  });

  res.status(201).json({ message: 'تم إنشاء الحساب بنجاح', user: created });
});

// Toggle user active status or update role
router.patch('/users/:id', (req, res) => {
  const userId = Number(req.params.id);
  const { is_active, role } = req.body || {};
  const db = getDb();

  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!target) return res.status(404).json({ error: 'المستخدم غير موجود' });

  if (userId === req.user.id && is_active === false) {
    return res.status(400).json({ error: 'لا يمكنك إيقاف حسابك الشخصي كمدير للنظام' });
  }

  const nextActive = is_active !== undefined ? (is_active ? 1 : 0) : target.is_active;
  const nextRole = ['admin', 'instructor', 'student'].includes(role) ? role : target.role;

  db.prepare('UPDATE users SET is_active = ?, role = ? WHERE id = ?').run(nextActive, nextRole, userId);

  if (!nextActive) {
    revokeAllUserSessions(userId);
  }

  logSecurityEvent({
    userId: req.user.id,
    eventType: nextActive ? 'user_activated' : 'user_suspended',
    ipAddress: getClientIp(req),
    details: `${nextActive ? 'تفعيل' : 'إيقاف'} حساب: ${target.full_name}`,
  });

  res.json({ message: 'تم تحديث حالة المستخدم بنجاح' });
});

// Security Audit Log & Protection Summary
router.get('/security-logs', (_req, res) => {
  const db = getDb();
  const logs = db
    .prepare(`
      SELECT
        sl.*,
        u.full_name AS user_name,
        u.email AS user_email,
        u.role AS user_role
      FROM security_logs sl
      LEFT JOIN users u ON u.id = sl.user_id
      ORDER BY sl.id DESC
      LIMIT 100
    `)
    .all();

  const summary = {
    activeSessions: db
      .prepare("SELECT COUNT(*) AS cnt FROM user_sessions WHERE is_revoked = 0 AND expires_at > datetime('now')")
      .get().cnt,
    boundDevices: db.prepare('SELECT COUNT(*) AS cnt FROM user_devices').get().cnt,
    blockedAttempts: db
      .prepare("SELECT COUNT(*) AS cnt FROM security_logs WHERE event_type = 'device_blocked'")
      .get().cnt,
    failedLogins: db
      .prepare("SELECT COUNT(*) AS cnt FROM security_logs WHERE event_type = 'login_failed'")
      .get().cnt,
  };

  res.json({ logs, summary });
});

// All courses oversight
router.get('/courses', (_req, res) => {
  const db = getDb();
  const courses = db
    .prepare(`
      SELECT
        c.*,
        u.full_name AS instructor_name,
        (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS lessons_count,
        (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id) AS students_count,
        (SELECT COALESCE(SUM(p.amount_egp), 0) FROM payments p WHERE p.course_id = c.id AND p.status = 'approved') AS revenue_egp
      FROM courses c
      JOIN users u ON u.id = c.instructor_id
      ORDER BY c.created_at DESC, c.id DESC
    `)
    .all();

  res.json({ courses });
});

router.patch('/courses/:id/publish', (req, res) => {
  const courseId = Number(req.params.id);
  const db = getDb();
  const course = db.prepare('SELECT id, is_published FROM courses WHERE id = ?').get(courseId);
  if (!course) return res.status(404).json({ error: 'المقرر غير موجود' });

  const next = course.is_published ? 0 : 1;
  db.prepare("UPDATE courses SET is_published = ?, updated_at = datetime('now') WHERE id = ?").run(
    next,
    courseId
  );
  res.json({ message: next ? 'تم نشر المقرر في المنصة' : 'تم إخفاء المقرر مؤقتاً', is_published: Boolean(next) });
});

// Manual enrollment grant by admin
router.post('/enrollments', (req, res) => {
  const { student_id, course_id } = req.body || {};
  const db = getDb();
  const student = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'student'").get(Number(student_id));
  const course = db.prepare('SELECT id FROM courses WHERE id = ?').get(Number(course_id));
  if (!student || !course) {
    return res.status(404).json({ error: 'تأكد من اختيار طالب ومقرر صحيحين' });
  }

  db.prepare('INSERT OR IGNORE INTO enrollments (student_id, course_id) VALUES (?, ?)').run(
    student.id,
    course.id
  );
  res.status(201).json({ message: 'تم تفعيل اشتراك الطالب في المقرر يدوياً بنجاح' });
});

// Payment & Security Settings
router.get('/settings', (_req, res) => {
  res.json({ settings: getPublicSettingsMap() });
});

router.put('/settings', (req, res) => {
  const allowedKeys = [
    'vodafone_cash_number',
    'vodafone_cash_name',
    'instapay_ipa',
    'instapay_name',
    'support_whatsapp',
    'platform_announcement',
    'max_student_devices',
    'watermark_enabled',
  ];

  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO platform_settings (key, value, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `);

  for (const key of allowedKeys) {
    if (req.body && req.body[key] !== undefined) {
      let val = String(req.body[key]).trim();
      if (key === 'max_student_devices') {
        val = String(Math.min(5, Math.max(1, Number(val) || 1)));
      }
      if (key === 'watermark_enabled') {
        val = val === 'false' || val === '0' ? 'false' : 'true';
      }
      stmt.run(key, val);
    }
  }

  logSecurityEvent({
    userId: req.user.id,
    eventType: 'settings_updated',
    ipAddress: getClientIp(req),
    details: 'تم تحديث إعدادات الدفع والحماية بالمنصة',
  });

  res.json({
    message: 'تم حفظ إعدادات الدفع والحماية بنجاح',
    settings: getPublicSettingsMap(db),
  });
});

// Notification Center: Telegram + WhatsApp + SMS config (masked secrets) & delivery logs
router.get('/notifications', (_req, res) => {
  const db = getDb();
  const s = getSettingsMap(db);

  const configView = {
    notify_telegram_enabled: s.notify_telegram_enabled === 'true',
    telegram_bot_token_masked: maskSecret(s.telegram_bot_token),
    has_telegram_token: Boolean(s.telegram_bot_token),
    telegram_chat_id: s.telegram_chat_id || '',

    notify_whatsapp_enabled: s.notify_whatsapp_enabled === 'true',
    whatsapp_provider: s.whatsapp_provider || 'meta_cloud',
    whatsapp_phone_number_id: s.whatsapp_phone_number_id || '',
    whatsapp_api_url: s.whatsapp_api_url || '',
    whatsapp_access_token_masked: maskSecret(s.whatsapp_access_token),
    has_whatsapp_token: Boolean(s.whatsapp_access_token),
    whatsapp_admin_phone: s.whatsapp_admin_phone || s.support_whatsapp || '',

    notify_sms_enabled: s.notify_sms_enabled === 'true',
    sms_provider: s.sms_provider || 'twilio',
    sms_account_sid: s.sms_account_sid || '',
    sms_auth_token_masked: maskSecret(s.sms_auth_token),
    has_sms_token: Boolean(s.sms_auth_token),
    sms_sender_id: s.sms_sender_id || 'AqlPlatform',
    sms_custom_url: s.sms_custom_url || '',
    sms_admin_phone: s.sms_admin_phone || '',
  };

  const logs = db
    .prepare('SELECT * FROM notification_logs ORDER BY id DESC LIMIT 80')
    .all();

  const summary = {
    sentCount: db.prepare("SELECT COUNT(*) AS cnt FROM notification_logs WHERE status = 'sent'").get().cnt,
    failedCount: db.prepare("SELECT COUNT(*) AS cnt FROM notification_logs WHERE status = 'failed'").get().cnt,
    telegramSent: db
      .prepare("SELECT COUNT(*) AS cnt FROM notification_logs WHERE channel = 'telegram' AND status = 'sent'")
      .get().cnt,
    whatsappSent: db
      .prepare("SELECT COUNT(*) AS cnt FROM notification_logs WHERE channel = 'whatsapp' AND status = 'sent'")
      .get().cnt,
    smsSent: db
      .prepare("SELECT COUNT(*) AS cnt FROM notification_logs WHERE channel = 'sms' AND status = 'sent'")
      .get().cnt,
  };

  res.json({ config: configView, logs, summary });
});

router.put('/notifications/settings', (req, res) => {
  const body = req.body || {};
  const db = getDb();

  const plainKeys = [
    'telegram_chat_id',
    'whatsapp_provider',
    'whatsapp_phone_number_id',
    'whatsapp_api_url',
    'whatsapp_admin_phone',
    'sms_provider',
    'sms_account_sid',
    'sms_sender_id',
    'sms_custom_url',
    'sms_admin_phone',
  ];

  const boolKeys = [
    'notify_telegram_enabled',
    'notify_whatsapp_enabled',
    'notify_sms_enabled',
  ];

  const secretKeys = [
    'telegram_bot_token',
    'whatsapp_access_token',
    'sms_auth_token',
  ];

  const upsert = db.prepare(`
    INSERT INTO platform_settings (key, value, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `);

  for (const key of plainKeys) {
    if (body[key] !== undefined) {
      upsert.run(key, String(body[key]).trim());
    }
  }

  for (const key of boolKeys) {
    if (body[key] !== undefined) {
      const truthy = body[key] === true || body[key] === 'true' || body[key] === '1';
      upsert.run(key, truthy ? 'true' : 'false');
    }
  }

  // Only overwrite secret tokens when a non-empty new value is explicitly provided
  for (const key of secretKeys) {
    if (body[key] !== undefined && String(body[key]).trim() !== '') {
      upsert.run(key, String(body[key]).trim());
    }
  }

  logSecurityEvent({
    userId: req.user.id,
    eventType: 'settings_updated',
    ipAddress: getClientIp(req),
    details: 'تم تحديث إعدادات الإشعارات الفورية (تيليجرام / واتساب / SMS)',
  });

  res.json({ message: 'تم حفظ إعدادات قنوات الإشعارات بنجاح' });
});

router.post('/notifications/test', async (req, res) => {
  const { channel, recipient } = req.body || {};
  if (!['telegram', 'whatsapp', 'sms'].includes(channel)) {
    return res.status(400).json({ error: 'يرجى تحديد قناة صحيحة (telegram أو whatsapp أو sms)' });
  }

  const testMessage = `رسالة اختبار فورية من منصة عقل (كلية الأعمال) ✅ — القناة تعمل بنجاح (${new Date().toLocaleString('ar-EG')}).`;

  let result;
  if (channel === 'telegram') {
    result = await sendTelegram({ message: testMessage, eventType: 'admin_test', force: true });
  } else if (channel === 'whatsapp') {
    result = await sendWhatsApp({ to: recipient, message: testMessage, eventType: 'admin_test', force: true });
  } else {
    result = await sendSMS({ to: recipient, message: testMessage, eventType: 'admin_test', force: true });
  }

  if (result.status === 'sent') {
    return res.json({ message: 'تم إرسال الرسالة التجريبية بنجاح!', result });
  }

  return res.status(400).json({
    error: `تعذر إرسال رسالة الاختبار: ${result.error || result.reason || 'خطأ غير معروف'}`,
    result,
  });
});

// ==========================================================
// Course Bundles Management (الباقات والعروض المخفّضة)
// ==========================================================
function hydrateBundle(db, bundleRow) {
  const courses = db
    .prepare(`
      SELECT c.id, c.title, c.code, c.academic_year, c.department, c.price_egp, c.is_published
      FROM bundle_courses bc
      JOIN courses c ON c.id = bc.course_id
      WHERE bc.bundle_id = ?
      ORDER BY c.id ASC
    `)
    .all(bundleRow.id);

  const sumOriginal = courses.reduce((acc, c) => acc + (Number(c.price_egp) || 0), 0);
  const origPrice = Math.max(Number(bundleRow.original_price) || 0, sumOriginal, Number(bundleRow.price) || 0);
  const discPrice = Math.max(0, Number(bundleRow.price) || 0);
  const savingsEgp = Math.max(0, origPrice - discPrice);
  const savingsPercent = origPrice > 0 ? Math.round((savingsEgp / origPrice) * 100) : 0;

  return {
    ...bundleRow,
    is_active: Boolean(bundleRow.is_active),
    original_price: origPrice,
    price: discPrice,
    savings_egp: savingsEgp,
    savings_percent: savingsPercent,
    courses,
    course_ids: courses.map((c) => c.id),
  };
}

router.get('/bundles', (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM bundles ORDER BY id DESC').all();
  res.json({ bundles: rows.map((b) => hydrateBundle(db, b)) });
});

router.post('/bundles', (req, res) => {
  const { title, description, category, price, original_price, is_active, course_ids } = req.body || {};

  if (!title || String(title).trim().length < 3) {
    return res.status(400).json({ error: 'يرجى إدخال اسم الباقة (٣ أحرف على الأقل)' });
  }
  const cleanIds = Array.isArray(course_ids)
    ? [...new Set(course_ids.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))]
    : [];
  if (!cleanIds.length) {
    return res.status(400).json({ error: 'يرجى اختيار مقرر واحد على الأقل داخل الباقة' });
  }

  const db = getDb();
  const placeholders = cleanIds.map(() => '?').join(',');
  const matchedCourses = db
    .prepare(`SELECT id, price_egp FROM courses WHERE id IN (${placeholders})`)
    .all(...cleanIds);
  if (matchedCourses.length !== cleanIds.length) {
    return res.status(400).json({ error: 'أحد المقررات المختارة غير موجود' });
  }

  const sumPrices = matchedCourses.reduce((acc, c) => acc + (Number(c.price_egp) || 0), 0);
  const discPrice = Math.max(0, Number(price) || 0);
  const origPrice = Math.max(discPrice, Number(original_price) || sumPrices);
  const activeFlag = is_active === false || is_active === 'false' || is_active === 0 ? 0 : 1;

  let bundleId;
  db.exec('BEGIN');
  try {
    const info = db
      .prepare(`
        INSERT INTO bundles (title, description, category, price, original_price, is_active)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(
        String(title).trim(),
        String(description || '').trim(),
        String(category || 'معادلة كلية الأعمال').trim(),
        discPrice,
        origPrice,
        activeFlag
      );
    bundleId = info.lastInsertRowid;

    const linkStmt = db.prepare('INSERT OR IGNORE INTO bundle_courses (bundle_id, course_id) VALUES (?, ?)');
    for (const cid of cleanIds) {
      linkStmt.run(bundleId, cid);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  logSecurityEvent({
    userId: req.user.id,
    eventType: 'bundle_created',
    ipAddress: getClientIp(req),
    details: `إنشاء باقة جديدة: ${String(title).trim()} (${cleanIds.length} مقررات — ${discPrice} ج.م)`,
  });

  const created = db.prepare('SELECT * FROM bundles WHERE id = ?').get(bundleId);
  res.status(201).json({
    message: 'تم إنشاء الباقة المخفّضة بنجاح',
    bundle: hydrateBundle(db, created),
  });
});

router.put('/bundles/:id', (req, res) => {
  const bundleId = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM bundles WHERE id = ?').get(bundleId);
  if (!existing) {
    return res.status(404).json({ error: 'الباقة غير موجودة' });
  }

  const { title, description, category, price, original_price, is_active, course_ids } = req.body || {};

  const nextTitle = title !== undefined ? String(title).trim() : existing.title;
  if (nextTitle.length < 3) {
    return res.status(400).json({ error: 'يرجى إدخال اسم الباقة (٣ أحرف على الأقل)' });
  }

  let cleanIds = null;
  let sumPrices = 0;
  if (Array.isArray(course_ids)) {
    cleanIds = [...new Set(course_ids.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))];
    if (!cleanIds.length) {
      return res.status(400).json({ error: 'يجب أن تحتوي الباقة على مقرر واحد على الأقل' });
    }
    const placeholders = cleanIds.map(() => '?').join(',');
    const matched = db
      .prepare(`SELECT id, price_egp FROM courses WHERE id IN (${placeholders})`)
      .all(...cleanIds);
    if (matched.length !== cleanIds.length) {
      return res.status(400).json({ error: 'أحد المقررات المختارة غير موجود' });
    }
    sumPrices = matched.reduce((acc, c) => acc + (Number(c.price_egp) || 0), 0);
  }

  const nextDesc = description !== undefined ? String(description).trim() : existing.description;
  const nextCat = category !== undefined ? String(category).trim() : existing.category;
  const nextPrice = price !== undefined ? Math.max(0, Number(price) || 0) : existing.price;
  const nextOrig =
    original_price !== undefined
      ? Math.max(nextPrice, Number(original_price) || sumPrices || existing.original_price)
      : Math.max(nextPrice, sumPrices || existing.original_price);
  const nextActive =
    is_active !== undefined
      ? is_active === true || is_active === 'true' || is_active === 1 || is_active === '1'
        ? 1
        : 0
      : existing.is_active;

  db.exec('BEGIN');
  try {
    db.prepare(`
      UPDATE bundles
      SET title = ?, description = ?, category = ?, price = ?, original_price = ?, is_active = ?
      WHERE id = ?
    `).run(nextTitle, nextDesc, nextCat, nextPrice, nextOrig, nextActive, bundleId);

    if (cleanIds) {
      db.prepare('DELETE FROM bundle_courses WHERE bundle_id = ?').run(bundleId);
      const linkStmt = db.prepare('INSERT OR IGNORE INTO bundle_courses (bundle_id, course_id) VALUES (?, ?)');
      for (const cid of cleanIds) {
        linkStmt.run(bundleId, cid);
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const updated = db.prepare('SELECT * FROM bundles WHERE id = ?').get(bundleId);
  res.json({
    message: 'تم تحديث الباقة بنجاح',
    bundle: hydrateBundle(db, updated),
  });
});

router.delete('/bundles/:id', (req, res) => {
  const bundleId = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT id, title FROM bundles WHERE id = ?').get(bundleId);
  if (!existing) {
    return res.status(404).json({ error: 'الباقة غير موجودة' });
  }

  db.prepare('DELETE FROM bundles WHERE id = ?').run(bundleId);
  logSecurityEvent({
    userId: req.user.id,
    eventType: 'bundle_deleted',
    ipAddress: getClientIp(req),
    details: `حذف الباقة: ${existing.title}`,
  });

  res.json({ message: 'تم حذف الباقة بنجاح' });
});

// ==========================================================
// Fast Activation Codes Management (أكواد التفعيل السريعة)
// ==========================================================
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Excludes 0, O, 1, I, L

function generateReadableCode() {
  let p1 = '';
  let p2 = '';
  for (let i = 0; i < 4; i += 1) {
    p1 += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
    p2 += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
  }
  return `AQL-${p1}-${p2}`;
}

router.get('/activation-codes', (req, res) => {
  const { status, q } = req.query;
  const db = getDb();

  const clauses = ['1=1'];
  const params = [];

  if (status && status !== 'all') {
    clauses.push('ac.status = ?');
    params.push(String(status));
  }
  if (q && String(q).trim()) {
    const like = `%${String(q).trim()}%`;
    clauses.push(
      '(ac.code LIKE ? OR ac.batch_label LIKE ? OR c.title LIKE ? OR b.title LIKE ? OR u.full_name LIKE ? OR u.phone LIKE ?)'
    );
    params.push(like, like, like, like, like, like);
  }

  const codes = db
    .prepare(`
      SELECT
        ac.*,
        c.title AS course_title,
        c.code AS course_code,
        b.title AS bundle_title,
        u.full_name AS used_by_name,
        u.email AS used_by_email,
        u.phone AS used_by_phone
      FROM activation_codes ac
      LEFT JOIN courses c ON c.id = ac.course_id
      LEFT JOIN bundles b ON b.id = ac.bundle_id
      LEFT JOIN users u ON u.id = ac.used_by
      WHERE ${clauses.join(' AND ')}
      ORDER BY ac.id DESC
      LIMIT 500
    `)
    .all(...params);

  const summary = {
    totalCount: db.prepare('SELECT COUNT(*) AS cnt FROM activation_codes').get().cnt,
    unusedCount: db.prepare("SELECT COUNT(*) AS cnt FROM activation_codes WHERE status = 'unused'").get().cnt,
    usedCount: db.prepare("SELECT COUNT(*) AS cnt FROM activation_codes WHERE status = 'used'").get().cnt,
    cancelledCount: db
      .prepare("SELECT COUNT(*) AS cnt FROM activation_codes WHERE status = 'cancelled'")
      .get().cnt,
  };

  res.json({ codes, summary });
});

router.post('/activation-codes/generate', (req, res) => {
  const { target_type, course_id, bundle_id, quantity, batch_label, expires_at } = req.body || {};
  const count = Number(quantity);

  if (!Number.isInteger(count) || count < 1 || count > 200) {
    return res.status(400).json({ error: 'عدد الأكواد في الدفعة الواحدة يجب أن يكون بين 1 و 200 كود' });
  }

  const db = getDb();
  let targetCourseId = null;
  let targetBundleId = null;
  let targetLabel = '';

  if (target_type === 'bundle' || (bundle_id && !course_id)) {
    const b = db.prepare('SELECT id, title FROM bundles WHERE id = ?').get(Number(bundle_id));
    if (!b) return res.status(404).json({ error: 'يرجى اختيار باقة صحيحة لربط الأكواد بها' });
    targetBundleId = b.id;
    targetLabel = `باقة: ${b.title}`;
  } else {
    const c = db.prepare('SELECT id, title FROM courses WHERE id = ?').get(Number(course_id));
    if (!c) return res.status(404).json({ error: 'يرجى اختيار مقرر دراسي صحيح لربط الأكواد به' });
    targetCourseId = c.id;
    targetLabel = `مقرر: ${c.title}`;
  }

  const cleanBatch = String(batch_label || '').trim() || 'دفعة عامة';
  const cleanExpires = expires_at && String(expires_at).trim() ? String(expires_at).trim() : null;

  const checkStmt = db.prepare('SELECT id FROM activation_codes WHERE code = ?');
  const insertStmt = db.prepare(`
    INSERT INTO activation_codes (code, course_id, bundle_id, batch_label, created_by, expires_at, status)
    VALUES (?, ?, ?, ?, ?, ?, 'unused')
  `);

  const generatedCodes = [];
  db.exec('BEGIN');
  try {
    let attempts = 0;
    while (generatedCodes.length < count) {
      attempts += 1;
      if (attempts > count * 10) {
        throw new Error('تعذر توليد أكواد فريدة كافية، يرجى المحاولة مرة أخرى');
      }
      const candidate = generateReadableCode();
      if (checkStmt.get(candidate) || generatedCodes.includes(candidate)) continue;
      insertStmt.run(
        candidate,
        targetCourseId,
        targetBundleId,
        cleanBatch,
        req.user.id,
        cleanExpires
      );
      generatedCodes.push(candidate);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  logSecurityEvent({
    userId: req.user.id,
    eventType: 'codes_generated',
    ipAddress: getClientIp(req),
    details: `توليد ${generatedCodes.length} كود تفعيل (${cleanBatch}) — ${targetLabel}`,
  });

  res.status(201).json({
    message: `تم توليد ${generatedCodes.length} كود تفعيل بنجاح (${cleanBatch})`,
    codes: generatedCodes,
  });
});

router.patch('/activation-codes/:id/cancel', (req, res) => {
  const codeId = Number(req.params.id);
  const db = getDb();
  const row = db.prepare('SELECT * FROM activation_codes WHERE id = ?').get(codeId);
  if (!row) {
    return res.status(404).json({ error: 'الكود غير موجود' });
  }
  if (row.status === 'used') {
    return res.status(400).json({ error: 'لا يمكن إلغاء كود تم استخدامه بالفعل' });
  }

  db.prepare("UPDATE activation_codes SET status = 'cancelled' WHERE id = ?").run(codeId);

  logSecurityEvent({
    userId: req.user.id,
    eventType: 'code_cancelled',
    ipAddress: getClientIp(req),
    details: `إلغاء كود التفعيل: ${row.code}`,
  });

  res.json({ message: `تم إلغاء الكود ${row.code} بنجاح` });
});

module.exports = router;
