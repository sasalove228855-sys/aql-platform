const { getDb, getSettingsMap } = require('../db/database');

const REQUEST_TIMEOUT_MS = 10_000;

/**
 * Normalizes Egyptian and international phone numbers to E.164 format (+2010XXXXXXXX).
 */
function normalizeEgyptPhone(raw) {
  const digits = String(raw || '').replace(/[^\d+]/g, '');
  if (!digits) return '';
  if (digits.startsWith('+')) return digits;
  if (digits.startsWith('00')) return `+${digits.slice(2)}`;
  if (digits.startsWith('20') && digits.length >= 12) return `+${digits}`;
  if (digits.startsWith('01') && digits.length === 11) return `+2${digits}`;
  if (digits.startsWith('1') && digits.length === 10) return `+20${digits}`;
  return `+${digits}`;
}

function getEffectiveConfig() {
  const s = getSettingsMap();
  const envOr = (envKey, dbKey, fallback = '') =>
    (s[dbKey] && String(s[dbKey]).trim()) || (process.env[envKey] && String(process.env[envKey]).trim()) || fallback;

  return {
    telegramEnabled:
      s.notify_telegram_enabled === 'true' ||
      String(process.env.NOTIFY_TELEGRAM_ENABLED || '').toLowerCase() === 'true',
    telegramBotToken: envOr('TELEGRAM_BOT_TOKEN', 'telegram_bot_token'),
    telegramChatId: envOr('TELEGRAM_CHAT_ID', 'telegram_chat_id'),

    whatsappEnabled:
      s.notify_whatsapp_enabled === 'true' ||
      String(process.env.NOTIFY_WHATSAPP_ENABLED || '').toLowerCase() === 'true',
    whatsappProvider: envOr('WHATSAPP_PROVIDER', 'whatsapp_provider', 'meta_cloud'),
    whatsappPhoneNumberId: envOr('WHATSAPP_PHONE_NUMBER_ID', 'whatsapp_phone_number_id'),
    whatsappApiUrl: envOr('WHATSAPP_API_URL', 'whatsapp_api_url'),
    whatsappAccessToken: envOr('WHATSAPP_ACCESS_TOKEN', 'whatsapp_access_token'),
    whatsappAdminPhone: envOr('WHATSAPP_ADMIN_PHONE', 'whatsapp_admin_phone', s.support_whatsapp || ''),

    smsEnabled:
      s.notify_sms_enabled === 'true' ||
      String(process.env.NOTIFY_SMS_ENABLED || '').toLowerCase() === 'true',
    smsProvider: envOr('SMS_PROVIDER', 'sms_provider', 'twilio'),
    smsAccountSid: envOr('SMS_ACCOUNT_SID', 'sms_account_sid'),
    smsAuthToken: envOr('SMS_AUTH_TOKEN', 'sms_auth_token'),
    smsSenderId: envOr('SMS_SENDER_ID', 'sms_sender_id', 'AqlPlatform'),
    smsCustomUrl: envOr('SMS_CUSTOM_URL', 'sms_custom_url'),
    smsAdminPhone: envOr('SMS_ADMIN_PHONE', 'sms_admin_phone'),
  };
}

function recordNotificationLog({ channel, recipient, eventType, message, status, providerResponse }) {
  try {
    const db = getDb();
    db.prepare(`
      INSERT INTO notification_logs (channel, recipient, event_type, message, status, provider_response)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      channel,
      String(recipient || ''),
      String(eventType || 'system'),
      String(message || '').slice(0, 1200),
      status,
      String(providerResponse || '').slice(0, 500)
    );
  } catch (err) {
    console.error('[NotificationLog Error]', err.message);
  }
}

async function fetchWithTimeout(url, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 1. Telegram Bot API sender (supports text messages)
 */
async function sendTelegram({ message, eventType, force = false }) {
  const cfg = getEffectiveConfig();
  if (!cfg.telegramEnabled && !force) {
    return { channel: 'telegram', status: 'skipped', reason: 'قناة تيليجرام غير مفعّلة' };
  }
  if (!cfg.telegramBotToken || !cfg.telegramChatId) {
    const reason = 'يرجى إدخال Bot Token و Chat ID لتيليجرام';
    recordNotificationLog({
      channel: 'telegram',
      recipient: cfg.telegramChatId || 'admin',
      eventType,
      message,
      status: 'failed',
      providerResponse: reason,
    });
    return { channel: 'telegram', status: 'failed', error: reason };
  }

  try {
    const url = `https://api.telegram.org/bot${encodeURIComponent(cfg.telegramBotToken)}/sendMessage`;
    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: cfg.telegramChatId,
        text: message,
        disable_web_page_preview: true,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      const errMsg = data.description || `HTTP ${res.status}`;
      recordNotificationLog({
        channel: 'telegram',
        recipient: cfg.telegramChatId,
        eventType,
        message,
        status: 'failed',
        providerResponse: errMsg,
      });
      return { channel: 'telegram', status: 'failed', error: errMsg };
    }

    recordNotificationLog({
      channel: 'telegram',
      recipient: cfg.telegramChatId,
      eventType,
      message,
      status: 'sent',
      providerResponse: `message_id: ${data.result?.message_id || 'ok'}`,
    });
    return { channel: 'telegram', status: 'sent', messageId: data.result?.message_id };
  } catch (err) {
    recordNotificationLog({
      channel: 'telegram',
      recipient: cfg.telegramChatId,
      eventType,
      message,
      status: 'failed',
      providerResponse: err.message,
    });
    return { channel: 'telegram', status: 'failed', error: err.message };
  }
}

/**
 * 2. WhatsApp sender (Meta WhatsApp Cloud API OR Generic HTTP Webhook for UltraMsg / Evolution / WaSender)
 */
async function sendWhatsApp({ to, message, eventType, force = false }) {
  const cfg = getEffectiveConfig();
  if (!cfg.whatsappEnabled && !force) {
    return { channel: 'whatsapp', status: 'skipped', reason: 'قناة واتساب غير مفعّلة' };
  }

  const normalizedTo = normalizeEgyptPhone(to || cfg.whatsappAdminPhone);
  if (!normalizedTo) {
    const reason = 'لا يوجد رقم واتساب مستلم صالح';
    recordNotificationLog({
      channel: 'whatsapp',
      recipient: '',
      eventType,
      message,
      status: 'failed',
      providerResponse: reason,
    });
    return { channel: 'whatsapp', status: 'failed', error: reason };
  }

  try {
    if (cfg.whatsappProvider === 'webhook') {
      if (!cfg.whatsappApiUrl) {
        throw new Error('يرجى إدخال رابط Webhook API الخاص ببوابة واتساب');
      }
      const headers = { 'Content-Type': 'application/json' };
      if (cfg.whatsappAccessToken) {
        headers.Authorization = `Bearer ${cfg.whatsappAccessToken}`;
      }
      const res = await fetchWithTimeout(cfg.whatsappApiUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          to: normalizedTo,
          phone: normalizedTo.replace(/^\+/, ''),
          message,
          body: message,
          event: eventType,
          token: cfg.whatsappAccessToken || undefined,
        }),
      });
      const text = await res.text().catch(() => '');
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${text.slice(0, 180)}`);
      }
      recordNotificationLog({
        channel: 'whatsapp',
        recipient: normalizedTo,
        eventType,
        message,
        status: 'sent',
        providerResponse: `Webhook OK (${res.status})`,
      });
      return { channel: 'whatsapp', status: 'sent' };
    }

    // Default: Official Meta WhatsApp Cloud API
    if (!cfg.whatsappPhoneNumberId || !cfg.whatsappAccessToken) {
      throw new Error('يرجى إدخال Phone Number ID و Access Token لحساب Meta WhatsApp Cloud API');
    }

    const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(cfg.whatsappPhoneNumberId)}/messages`;
    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.whatsappAccessToken}`,
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: normalizedTo.replace(/^\+/, ''),
        type: 'text',
        text: { preview_url: false, body: message },
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error?.message || `HTTP ${res.status}`);
    }

    recordNotificationLog({
      channel: 'whatsapp',
      recipient: normalizedTo,
      eventType,
      message,
      status: 'sent',
      providerResponse: `wamid: ${data.messages?.[0]?.id || 'ok'}`,
    });
    return { channel: 'whatsapp', status: 'sent' };
  } catch (err) {
    recordNotificationLog({
      channel: 'whatsapp',
      recipient: normalizedTo,
      eventType,
      message,
      status: 'failed',
      providerResponse: err.message,
    });
    return { channel: 'whatsapp', status: 'failed', error: err.message };
  }
}

/**
 * 3. SMS sender (Twilio REST API OR Custom Egyptian HTTP SMS Gateway like SMSMisr / WhySMS / VictoryLink)
 */
async function sendSMS({ to, message, eventType, force = false }) {
  const cfg = getEffectiveConfig();
  if (!cfg.smsEnabled && !force) {
    return { channel: 'sms', status: 'skipped', reason: 'قناة الرسائل النصية SMS غير مفعّلة' };
  }

  const normalizedTo = normalizeEgyptPhone(to || cfg.smsAdminPhone);
  if (!normalizedTo) {
    const reason = 'لا يوجد رقم هاتف مستلم صالح للرسالة النصية';
    recordNotificationLog({
      channel: 'sms',
      recipient: '',
      eventType,
      message,
      status: 'failed',
      providerResponse: reason,
    });
    return { channel: 'sms', status: 'failed', error: reason };
  }

  try {
    if (cfg.smsProvider === 'custom_http') {
      if (!cfg.smsCustomUrl) {
        throw new Error('يرجى إدخال رابط API الخاص بمزود الرسائل النصية SMS');
      }
      const headers = { 'Content-Type': 'application/json' };
      if (cfg.smsAuthToken) {
        headers.Authorization = `Bearer ${cfg.smsAuthToken}`;
      }
      const res = await fetchWithTimeout(cfg.smsCustomUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          to: normalizedTo,
          mobile: normalizedTo.replace(/^\+/, ''),
          sender: cfg.smsSenderId || 'AqlPlatform',
          message,
          username: cfg.smsAccountSid || undefined,
          api_key: cfg.smsAuthToken || undefined,
        }),
      });
      const text = await res.text().catch(() => '');
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${text.slice(0, 180)}`);
      }
      recordNotificationLog({
        channel: 'sms',
        recipient: normalizedTo,
        eventType,
        message,
        status: 'sent',
        providerResponse: `Gateway OK (${res.status})`,
      });
      return { channel: 'sms', status: 'sent' };
    }

    // Default: Twilio SMS REST API
    if (!cfg.smsAccountSid || !cfg.smsAuthToken || !cfg.smsSenderId) {
      throw new Error('يرجى إدخال Account SID و Auth Token ورقم/اسم المرسل (From) لحساب Twilio');
    }

    const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(cfg.smsAccountSid)}/Messages.json`;
    const authHeader = Buffer.from(`${cfg.smsAccountSid}:${cfg.smsAuthToken}`).toString('base64');
    const body = new URLSearchParams({
      To: normalizedTo,
      From: cfg.smsSenderId,
      Body: message,
    });

    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || `HTTP ${res.status}`);
    }

    recordNotificationLog({
      channel: 'sms',
      recipient: normalizedTo,
      eventType,
      message,
      status: 'sent',
      providerResponse: `sid: ${data.sid || 'ok'}`,
    });
    return { channel: 'sms', status: 'sent', sid: data.sid };
  } catch (err) {
    recordNotificationLog({
      channel: 'sms',
      recipient: normalizedTo,
      eventType,
      message,
      status: 'failed',
      providerResponse: err.message,
    });
    return { channel: 'sms', status: 'failed', error: err.message };
  }
}

/**
 * High-level domain event dispatchers (fire-and-forget so API latency stays instant)
 */
function dispatchAsync(fn) {
  Promise.resolve()
    .then(fn)
    .catch((err) => console.error('[Notification Dispatch Error]', err.message));
}

function notifyNewPaymentSubmitted({ student, course, payment }) {
  const methodLabel = payment.method === 'vodafone_cash' ? 'فودافون كاش' : 'إنستا باي (InstaPay)';
  const adminMsg = [
    `🔔 طلب دفع جديد — منصة عقل`,
    `الطالب: ${student.full_name} (${student.phone || 'بدون هاتف'})`,
    `المقرر: ${course.title}`,
    `المبلغ: ${payment.amount_egp} ج.م`,
    `الوسيلة: ${methodLabel}`,
    `من حساب: ${payment.sender_account}`,
    `الرقم المرجعي: ${payment.reference_code}`,
    `يرجى مراجعة الإيصال من لوحة الأدمن لتفعيل المقرر.`,
  ].join('\n');

  const studentMsg = `أهلاً ${student.full_name}، تم استلام إيصال الدفع (${methodLabel}) لمقرر "${course.title}" بمبلغ ${payment.amount_egp} ج.م (المرجع: ${payment.reference_code}). جاري مراجعة الإيصال وتفعيل المقرر خلال دقائق — منصة عقل.`;

  dispatchAsync(async () => {
    const cfg = getEffectiveConfig();
    await Promise.all([
      sendTelegram({ message: adminMsg, eventType: 'payment_submitted' }),
      cfg.whatsappAdminPhone
        ? sendWhatsApp({ to: cfg.whatsappAdminPhone, message: adminMsg, eventType: 'payment_submitted_admin' })
        : null,
      student.phone
        ? sendWhatsApp({ to: student.phone, message: studentMsg, eventType: 'payment_submitted_student' })
        : null,
      cfg.smsAdminPhone
        ? sendSMS({ to: cfg.smsAdminPhone, message: adminMsg, eventType: 'payment_submitted_admin' })
        : null,
      student.phone
        ? sendSMS({ to: student.phone, message: studentMsg, eventType: 'payment_submitted_student' })
        : null,
    ]);
  });
}

function notifyPaymentReviewed({ student, course, payment, action, adminNote }) {
  const approved = action === 'approve';
  const studentMsg = approved
    ? `مبروك يا ${student.full_name}! 🎉 تم اعتماد دفعك وتفعيل مقرر "${course.title}" بنجاح على منصة عقل. يمكنك الآن الدخول والبدء في المذاكرة والاختبارات.`
    : `أهلاً ${student.full_name}، تعذر اعتماد إيصال الدفع لمقرر "${course.title}". السبب: ${adminNote}. يرجى إعادة رفع إيصال واضح من بوابة الطالب — منصة عقل.`;

  const adminSummary = approved
    ? `✅ تم تفعيل مقرر "${course.title}" للطالب ${student.full_name} (${payment.amount_egp} ج.م — #${payment.id})`
    : `❌ تم رفض طلب الدفع #${payment.id} للطالب ${student.full_name} — السبب: ${adminNote}`;

  dispatchAsync(async () => {
    await Promise.all([
      sendTelegram({ message: adminSummary, eventType: approved ? 'payment_approved' : 'payment_rejected' }),
      student.phone
        ? sendWhatsApp({
            to: student.phone,
            message: studentMsg,
            eventType: approved ? 'payment_approved' : 'payment_rejected',
          })
        : null,
      student.phone
        ? sendSMS({
            to: student.phone,
            message: studentMsg,
            eventType: approved ? 'payment_approved' : 'payment_rejected',
          })
        : null,
    ]);
  });
}

function notifyDeviceBlocked({ user, deviceLabel, ipAddress, maxDevices }) {
  const msg = [
    `⚠️ تنبيه أمني — محاولة مشاركة حساب`,
    `الطالب: ${user.full_name} (${user.email})`,
    `الهاتف: ${user.phone || 'غير مسجل'}`,
    `الجهاز المحظور: ${deviceLabel}`,
    `IP: ${ipAddress}`,
    `الحد المسموح: ${maxDevices} جهاز — تم منع الدخول تلقائياً.`,
  ].join('\n');

  dispatchAsync(async () => {
    await sendTelegram({ message: msg, eventType: 'device_blocked' });
  });
}

function notifyStudentRegistered({ user }) {
  const adminMsg = `🎓 طالب جديد انضم إلى منصة عقل:\nالاسم: ${user.full_name}\nالفرقة: ${user.academic_year} — ${user.department}\nالهاتف: ${user.phone}`;
  const studentMsg = `أهلاً بك يا ${user.full_name} في منصة عقل لكلية الأعمال! تم إنشاء حسابك بنجاح ويمكنك تصفح مقررات ${user.academic_year} الآن.`;

  dispatchAsync(async () => {
    await Promise.all([
      sendTelegram({ message: adminMsg, eventType: 'student_registered' }),
      user.phone ? sendWhatsApp({ to: user.phone, message: studentMsg, eventType: 'student_welcome' }) : null,
      user.phone ? sendSMS({ to: user.phone, message: studentMsg, eventType: 'student_welcome' }) : null,
    ]);
  });
}

function maskSecret(val) {
  const s = String(val || '');
  if (!s) return '';
  if (s.length <= 6) return '••••••';
  return `${'•'.repeat(Math.min(12, s.length - 4))}${s.slice(-4)}`;
}

module.exports = {
  normalizeEgyptPhone,
  getEffectiveConfig,
  sendTelegram,
  sendWhatsApp,
  sendSMS,
  notifyNewPaymentSubmitted,
  notifyPaymentReviewed,
  notifyDeviceBlocked,
  notifyStudentRegistered,
  maskSecret,
};
