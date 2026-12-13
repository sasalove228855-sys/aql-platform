const express = require('express');
const { getDb, getPublicSettingsMap: getSettingsMap } = require('../db/database');
const { hashPassword, verifyPassword } = require('../utils/password');
const {
  createSessionToken,
  revokeSession,
  revokeAllUserSessions,
  requireAuth,
} = require('../middleware/auth');
const { getClientIp } = require('../middleware/rateLimit');
const { logSecurityEvent, verifyAndRegisterDevice } = require('../utils/security');
const { notifyStudentRegistered } = require('../utils/notifications');
const config = require('../config');

const router = express.Router();

const ACADEMIC_YEARS = [
  'معادلة كلية الأعمال',
  'الفرقة الأولى',
  'الفرقة الثانية',
  'الفرقة الثالثة',
  'الفرقة الرابعة',
  'الشهادات المهنية',
];
const DEPARTMENTS = [
  'معادلة كلية الأعمال',
  'الشعبة العامة',
  'المحاسبة',
  'إدارة الأعمال',
  'الاقتصاد',
  'التمويل والاستثمار',
  'التسويق',
  'نظم المعلومات الإدارية',
  'شعبة اللغة الإنجليزية',
  'الشهادات المهنية وسوق العمل',
];

function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    full_name: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    academic_year: row.academic_year,
    department: row.department,
    bio: row.bio,
    is_active: Boolean(row.is_active),
    created_at: row.created_at,
  };
}

function getDeviceMeta(req) {
  const body = req.body || {};
  return {
    deviceId: String(body.device_id || req.headers['x-device-id'] || '').trim(),
    deviceLabel: String(body.device_label || req.headers['x-device-label'] || 'متصفح الويب').trim(),
    userAgent: String(req.headers['user-agent'] || ''),
    ipAddress: getClientIp(req),
  };
}

// Public runtime config (exposes whether demo mode is enabled & security policy)
router.get('/config', (_req, res) => {
  const settings = getSettingsMap();
  res.json({
    demo_mode: config.demoMode,
    max_student_devices: Math.max(1, Number(settings.max_student_devices) || config.defaultMaxDevices),
    watermark_enabled: settings.watermark_enabled !== 'false',
    settings,
  });
});

router.post('/register', (req, res) => {
  const { full_name, email, phone, password, academic_year, department } = req.body || {};

  if (!full_name || String(full_name).trim().length < 3) {
    return res.status(400).json({ error: 'يرجى إدخال الاسم الكامل (٣ أحرف على الأقل)' });
  }
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح' });
  }
  const normalizedPhone = String(phone || '').trim();
  if (!normalizedPhone || normalizedPhone.length < 10) {
    return res.status(400).json({ error: 'يرجى إدخال رقم هاتف مصري صحيح' });
  }
  if (!password || String(password).length < 8) {
    return res.status(400).json({ error: 'كلمة المرور يجب أن تكون ٨ أحرف على الأقل لحماية حسابك' });
  }

  const db = getDb();
  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (exists) {
    return res.status(409).json({ error: 'هذا البريد الإلكتروني مسجل بالفعل في المنصة' });
  }

  const safeYear = ACADEMIC_YEARS.includes(academic_year) ? academic_year : 'الفرقة الأولى';
  const safeDept = DEPARTMENTS.includes(department) ? department : 'الشعبة العامة';

  const result = db
    .prepare(`
      INSERT INTO users (full_name, email, phone, password_hash, role, academic_year, department, is_active)
      VALUES (?, ?, ?, ?, 'student', ?, ?, 1)
    `)
    .run(String(full_name).trim(), normalizedEmail, normalizedPhone, hashPassword(password), safeYear, safeDept);

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);
  const deviceMeta = getDeviceMeta(req);

  // Bind the student's first device on registration
  if (deviceMeta.deviceId && deviceMeta.deviceId.length >= 8) {
    verifyAndRegisterDevice({ user, ...deviceMeta });
  }

  const { token } = createSessionToken({
    userId: user.id,
    role: user.role,
    deviceId: deviceMeta.deviceId,
    ipAddress: deviceMeta.ipAddress,
    userAgent: deviceMeta.userAgent,
  });

  logSecurityEvent({
    userId: user.id,
    eventType: 'register_success',
    ipAddress: deviceMeta.ipAddress,
    deviceId: deviceMeta.deviceId,
    details: `تسجيل طالب جديد: ${user.full_name} (${safeYear} — ${safeDept})`,
  });

  notifyStudentRegistered({ user });

  res.status(201).json({
    message: 'تم إنشاء حساب الطالب وربطه بجهازك بنجاح',
    token,
    user: sanitizeUser(user),
  });
});

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const deviceMeta = getDeviceMeta(req);

  if (!normalizedEmail || !password) {
    return res.status(400).json({ error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور' });
  }

  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail);
  if (!user || !verifyPassword(password, user.password_hash)) {
    logSecurityEvent({
      userId: user ? user.id : null,
      eventType: 'login_failed',
      ipAddress: deviceMeta.ipAddress,
      deviceId: deviceMeta.deviceId,
      details: `محاولة دخول فاشلة للبريد: ${normalizedEmail}`,
    });
    return res.status(401).json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' });
  }

  if (!user.is_active) {
    logSecurityEvent({
      userId: user.id,
      eventType: 'login_suspended',
      ipAddress: deviceMeta.ipAddress,
      deviceId: deviceMeta.deviceId,
      details: 'محاولة دخول لحساب موقوف',
    });
    return res.status(403).json({ error: 'هذا الحساب موقوف حالياً، يرجى التواصل مع إدارة المنصة' });
  }

  // Enforce student device binding policy
  const deviceCheck = verifyAndRegisterDevice({ user, ...deviceMeta });
  if (!deviceCheck.allowed) {
    return res.status(403).json({
      error: deviceCheck.error,
      code: deviceCheck.code || 'DEVICE_RESTRICTED',
    });
  }

  // Enforce Single Active Session for students: revoke any previous open sessions immediately
  if (user.role === 'student') {
    const activeBefore = db
      .prepare("SELECT COUNT(*) AS cnt FROM user_sessions WHERE user_id = ? AND is_revoked = 0 AND expires_at > datetime('now')")
      .get(user.id).cnt;
    if (activeBefore > 0) {
      revokeAllUserSessions(user.id);
      logSecurityEvent({
        userId: user.id,
        eventType: 'single_session_enforced',
        ipAddress: deviceMeta.ipAddress,
        deviceId: deviceMeta.deviceId,
        details: `تم إنهاء ${activeBefore} جلسة سابقة نشطة لضمان جلسة واحدة فقط للطالب في نفس الوقت`,
      });
    }
  }

  const { token } = createSessionToken({
    userId: user.id,
    role: user.role,
    deviceId: deviceMeta.deviceId,
    ipAddress: deviceMeta.ipAddress,
    userAgent: deviceMeta.userAgent,
  });

  logSecurityEvent({
    userId: user.id,
    eventType: 'login_success',
    ipAddress: deviceMeta.ipAddress,
    deviceId: deviceMeta.deviceId,
    details: `دخول ناجح (${user.role}) من ${deviceMeta.deviceLabel}`,
  });

  const usingDefaultAdminPass = user.role === 'admin' && verifyPassword('Admin@123', user.password_hash);

  res.json({
    message: 'تم تسجيل الدخول بنجاح',
    token,
    user: {
      ...sanitizeUser(user),
      using_default_password: usingDefaultAdminPass,
    },
  });
});

router.post('/logout', requireAuth, (req, res) => {
  revokeSession(req.sessionTokenId);
  logSecurityEvent({
    userId: req.user.id,
    eventType: 'logout',
    ipAddress: getClientIp(req),
    deviceId: req.deviceId,
    details: 'تسجيل خروج المستخدم وإنهاء الجلسة',
  });
  res.json({ message: 'تم تسجيل الخروج وإنهاء الجلسة بأمان' });
});

router.get('/me', requireAuth, (req, res) => {
  const db = getDb();
  const raw = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  const usingDefaultAdminPass =
    req.user.role === 'admin' && raw && verifyPassword('Admin@123', raw.password_hash);

  const devices = db
    .prepare('SELECT id, device_label, ip_address, last_seen_at, created_at FROM user_devices WHERE user_id = ?')
    .all(req.user.id);

  res.json({
    user: {
      ...sanitizeUser(req.user),
      using_default_password: Boolean(usingDefaultAdminPass),
    },
    devices,
    demo_mode: config.demoMode,
    settings: getSettingsMap(db),
  });
});

router.post('/change-password', requireAuth, (req, res) => {
  const { current_password, new_password } = req.body || {};
  if (!current_password || !new_password) {
    return res.status(400).json({ error: 'يرجى إدخال كلمة المرور الحالية وكلمة المرور الجديدة' });
  }
  if (String(new_password).length < 8) {
    return res.status(400).json({ error: 'كلمة المرور الجديدة يجب أن تكون ٨ أحرف على الأقل' });
  }

  const db = getDb();
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!row || !verifyPassword(current_password, row.password_hash)) {
    return res.status(401).json({ error: 'كلمة المرور الحالية غير صحيحة' });
  }

  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
    hashPassword(new_password),
    req.user.id
  );

  // Revoke all other sessions for security
  revokeAllUserSessions(req.user.id, req.sessionTokenId);

  logSecurityEvent({
    userId: req.user.id,
    eventType: 'password_changed',
    ipAddress: getClientIp(req),
    deviceId: req.deviceId,
    details: 'تم تغيير كلمة المرور وإنهاء كافة الجلسات الأخرى',
  });

  res.json({ message: 'تم تغيير كلمة المرور بنجاح وتأمين حسابك' });
});

router.patch('/profile', requireAuth, (req, res) => {
  const { full_name, phone, academic_year, department, bio } = req.body || {};
  const db = getDb();

  const nextName = full_name ? String(full_name).trim() : req.user.full_name;
  const nextPhone = phone !== undefined ? String(phone).trim() : req.user.phone;
  const nextYear = academic_year !== undefined ? String(academic_year).trim() : req.user.academic_year;
  const nextDept = department !== undefined ? String(department).trim() : req.user.department;
  const nextBio = bio !== undefined ? String(bio).trim() : req.user.bio;

  if (nextName.length < 3) {
    return res.status(400).json({ error: 'الاسم الكامل قصير جداً' });
  }

  db.prepare(`
    UPDATE users SET full_name = ?, phone = ?, academic_year = ?, department = ?, bio = ?
    WHERE id = ?
  `).run(nextName, nextPhone, nextYear, nextDept, nextBio, req.user.id);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ message: 'تم تحديث البيانات الشخصية', user: sanitizeUser(updated) });
});

module.exports = router;
