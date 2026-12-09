const express = require('express');
const { getDb, getPublicSettingsMap } = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const { saveBase64Receipt } = require('../utils/uploads');
const { notifyNewPaymentSubmitted } = require('../utils/notifications');

const router = express.Router();

// Public Vodafone Cash & InstaPay receiving details
router.get('/settings', (_req, res) => {
  res.json({ settings: getPublicSettingsMap() });
});

// Logged-in student's payment history
router.get('/my', requireAuth, (req, res) => {
  const db = getDb();
  const payments = db
    .prepare(`
      SELECT
        p.*,
        c.title AS course_title,
        c.code AS course_code,
        c.academic_year AS course_year,
        c.cover_image AS course_cover
      FROM payments p
      JOIN courses c ON c.id = p.course_id
      WHERE p.student_id = ?
      ORDER BY p.created_at DESC, p.id DESC
    `)
    .all(req.user.id);

  res.json({ payments, settings: getPublicSettingsMap(db) });
});

// Student submits a new Vodafone Cash or InstaPay payment request with transfer receipt
router.post('/', requireAuth, (req, res) => {
  const { course_id, method, sender_account, reference_code, notes, receipt_data_url } = req.body || {};
  const courseId = Number(course_id);

  if (!Number.isInteger(courseId)) {
    return res.status(400).json({ error: 'يرجى تحديد المقرر المطلوب الاشتراك به' });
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
    .prepare("SELECT id FROM payments WHERE student_id = ? AND course_id = ? AND status = 'pending'")
    .get(req.user.id, courseId);
  if (pendingExists) {
    return res
      .status(409)
      .json({ error: 'لديك طلب دفع قيد المراجعة بالفعل لهذا المقرر، يرجى انتظار تأكيد الإدارة' });
  }

  let receiptUrl = '';
  try {
    receiptUrl = saveBase64Receipt(receipt_data_url);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  const info = db
    .prepare(`
      INSERT INTO payments (student_id, course_id, method, amount_egp, sender_account, reference_code, receipt_url, notes, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')
    `)
    .run(
      req.user.id,
      courseId,
      method,
      course.price_egp,
      cleanSender,
      cleanRef,
      receiptUrl,
      String(notes || '').trim()
    );

  const created = db
    .prepare(`
      SELECT p.*, c.title AS course_title, c.code AS course_code
      FROM payments p
      JOIN courses c ON c.id = p.course_id
      WHERE p.id = ?
    `)
    .get(info.lastInsertRowid);

  // Dispatch instant notifications (Telegram / WhatsApp / SMS)
  notifyNewPaymentSubmitted({ student: req.user, course, payment: created });

  res.status(201).json({
    message: 'تم إرسال طلب الدفع وإيصال التحويل بنجاح، سيتم تفعيل المقرر فور مراجعة الإدارة.',
    payment: created,
  });
});

module.exports = router;
