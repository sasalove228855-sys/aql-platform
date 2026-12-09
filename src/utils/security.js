const { getDb, getSettingsMap } = require('../db/database');
const { notifyDeviceBlocked } = require('./notifications');
const config = require('../config');

function logSecurityEvent({ userId = null, eventType, ipAddress = '', deviceId = '', details = '' }) {
  try {
    const db = getDb();
    db.prepare(`
      INSERT INTO security_logs (user_id, event_type, ip_address, device_id, details)
      VALUES (?, ?, ?, ?, ?)
    `).run(userId, String(eventType), String(ipAddress || ''), String(deviceId || ''), String(details || ''));
  } catch (err) {
    console.error('[SecurityLog Error]', err.message);
  }
}

/**
 * Enforces single/limited-device policy for student accounts.
 * Admin and instructor accounts can access from multiple devices.
 */
function verifyAndRegisterDevice({ user, deviceId, deviceLabel, userAgent, ipAddress }) {
  if (!user || user.role !== 'student') {
    return { allowed: true };
  }

  const cleanDeviceId = String(deviceId || '').trim();
  if (!cleanDeviceId || cleanDeviceId.length < 8) {
    return {
      allowed: false,
      error: 'تعذر التحقق من معرّف الجهاز، يرجى تحديث الصفحة والمحاولة مرة أخرى',
    };
  }

  const db = getDb();
  const settings = getSettingsMap(db);
  const maxDevices = Math.max(1, Number(settings.max_student_devices) || config.defaultMaxDevices);

  const existing = db
    .prepare('SELECT id FROM user_devices WHERE user_id = ? AND device_id = ?')
    .get(user.id, cleanDeviceId);

  if (existing) {
    db.prepare(`
      UPDATE user_devices
      SET last_seen_at = datetime('now'), ip_address = ?, user_agent = ?, device_label = ?
      WHERE id = ?
    `).run(
      String(ipAddress || ''),
      String(userAgent || '').slice(0, 240),
      String(deviceLabel || 'متصفح الويب').slice(0, 120),
      existing.id
    );
    return { allowed: true };
  }

  const currentCount = db
    .prepare('SELECT COUNT(*) AS cnt FROM user_devices WHERE user_id = ?')
    .get(user.id).cnt;

  if (currentCount >= maxDevices) {
    logSecurityEvent({
      userId: user.id,
      eventType: 'device_blocked',
      ipAddress,
      deviceId: cleanDeviceId,
      details: `محاولة دخول مرفوضة من جهاز جديد (${deviceLabel || 'غير معروف'}) — الحد الأقصى ${maxDevices} جهاز`,
    });
    notifyDeviceBlocked({ user, deviceLabel: deviceLabel || 'غير معروف', ipAddress, maxDevices });
    return {
      allowed: false,
      code: 'DEVICE_LIMIT_REACHED',
      error: `هذا الحساب مرتبط بالفعل بـ ${maxDevices === 1 ? 'جهاز واحد' : `${maxDevices} أجهزة`} لحماية المحتوى. يرجى الدخول من جهازك المسجل أو التواصل مع إدارة منصة عقل لفك ارتباط الجهاز.`,
    };
  }

  db.prepare(`
    INSERT INTO user_devices (user_id, device_id, device_label, user_agent, ip_address)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    user.id,
    cleanDeviceId,
    String(deviceLabel || 'متصفح الويب').slice(0, 120),
    String(userAgent || '').slice(0, 240),
    String(ipAddress || '')
  );

  logSecurityEvent({
    userId: user.id,
    eventType: 'device_registered',
    ipAddress,
    deviceId: cleanDeviceId,
    details: `تم ربط جهاز جديد بحساب الطالب: ${deviceLabel || 'متصفح الويب'}`,
  });

  return { allowed: true };
}

function resetUserDevices(userId, adminId, ipAddress = '') {
  const db = getDb();
  db.exec('BEGIN');
  try {
    const removed = db.prepare('DELETE FROM user_devices WHERE user_id = ?').run(userId).changes;
    db.prepare('UPDATE user_sessions SET is_revoked = 1 WHERE user_id = ?').run(userId);
    db.exec('COMMIT');

    logSecurityEvent({
      userId,
      eventType: 'devices_reset',
      ipAddress,
      details: `قام الأدمن (#${adminId}) بفك ارتباط ${removed} جهاز وإنهاء الجلسات النشطة`,
    });
    return removed;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

module.exports = { logSecurityEvent, verifyAndRegisterDevice, resetUserDevices };
