const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const UPLOADS_DIR = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : path.join(__dirname, '..', '..', 'uploads');
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024; // 5MB

const ALLOWED_MIME_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

function ensureUploadsDir() {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

ensureUploadsDir();

/**
 * Validates and saves a base64 Data URL image into uploads/ and returns the public URL path.
 */
function saveBase64Receipt(dataUrl) {
  ensureUploadsDir();
  if (!dataUrl || typeof dataUrl !== 'string') {
    throw new Error('يرجى إرفاق صورة إيصال التحويل');
  }

  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    throw new Error('صيغة الصورة غير مدعومة. الصيغ المسموحة: PNG أو JPG أو WebP');
  }

  const mime = match[1].toLowerCase();
  const ext = ALLOWED_MIME_EXT[mime];
  const base64Body = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(base64Body, 'base64');

  if (!buffer.length || buffer.length > MAX_RECEIPT_BYTES) {
    throw new Error('حجم صورة الإيصال يجب ألا يتجاوز 5 ميجابايت');
  }

  const filename = `receipt_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
  const fullPath = path.join(UPLOADS_DIR, filename);
  fs.writeFileSync(fullPath, buffer);
  return `/uploads/${filename}`;
}

/**
 * Generates a clean SVG demo receipt image for seeded sample transactions.
 */
function ensureDemoReceipt(filename, { method, amount, sender, receiver, reference, dateLabel }) {
  ensureUploadsDir();
  const fullPath = path.join(UPLOADS_DIR, filename);
  if (fs.existsSync(fullPath)) {
    return `/uploads/${filename}`;
  }

  const isVodafone = method === 'vodafone_cash';
  const accent = isVodafone ? '#D90429' : '#0A66C2';
  const title = isVodafone ? 'Vodafone Cash — إيصال تحويل' : 'InstaPay — إيصال تحويل لحظي';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="640" viewBox="0 0 520 640">
  <rect width="520" height="640" rx="20" fill="#FAF9F5"/>
  <rect x="0" y="0" width="520" height="128" rx="20" fill="${accent}"/>
  <rect x="0" y="96" width="520" height="32" fill="${accent}"/>
  <text x="260" y="58" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-size="22" font-weight="700">${title}</text>
  <text x="260" y="94" text-anchor="middle" fill="rgba(255,255,255,0.88)" font-family="sans-serif" font-size="14">تم تنفيذ العملية بنجاح — Successful Transfer</text>
  <rect x="32" y="156" width="456" height="448" rx="16" fill="#FFFFFF" stroke="#E5E7EB" stroke-width="1.5"/>
  <text x="260" y="212" text-anchor="middle" fill="#64748B" font-family="sans-serif" font-size="15">المبلغ المحوّل</text>
  <text x="260" y="256" text-anchor="middle" fill="#0F1B2D" font-family="sans-serif" font-size="38" font-weight="800">${amount} EGP</text>
  <line x1="64" y1="286" x2="456" y2="286" stroke="#EEF0F4" stroke-width="1.5"/>
  <text x="444" y="330" text-anchor="end" fill="#64748B" font-family="sans-serif" font-size="14">من حساب / محفظة</text>
  <text x="76" y="330" text-anchor="start" fill="#0F1B2D" font-family="monospace" font-size="15" font-weight="700">${sender}</text>
  <text x="444" y="378" text-anchor="end" fill="#64748B" font-family="sans-serif" font-size="14">إلى حساب منصة عقل</text>
  <text x="76" y="378" text-anchor="start" fill="#0F1B2D" font-family="monospace" font-size="15" font-weight="700">${receiver}</text>
  <text x="444" y="426" text-anchor="end" fill="#64748B" font-family="sans-serif" font-size="14">الرقم المرجعي</text>
  <text x="76" y="426" text-anchor="start" fill="${accent}" font-family="monospace" font-size="15" font-weight="700">${reference}</text>
  <text x="444" y="474" text-anchor="end" fill="#64748B" font-family="sans-serif" font-size="14">تاريخ العملية</text>
  <text x="76" y="474" text-anchor="start" fill="#0F1B2D" font-family="sans-serif" font-size="14">${dateLabel}</text>
  <rect x="64" y="514" width="392" height="56" rx="10" fill="#ECFDF3" stroke="#BBF7D0"/>
  <text x="260" y="548" text-anchor="middle" fill="#15803D" font-family="sans-serif" font-size="15" font-weight="700">إيصال تجريبي للعرض — جاهز للمراجعة</text>
</svg>`;

  fs.writeFileSync(fullPath, svg, 'utf8');
  return `/uploads/${filename}`;
}

module.exports = { UPLOADS_DIR, saveBase64Receipt, ensureDemoReceipt };
