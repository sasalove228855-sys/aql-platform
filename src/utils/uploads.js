const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const multer = require('multer');

const UPLOADS_DIR = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : path.join(__dirname, '..', '..', 'uploads');
const VIDEOS_DIR = path.join(UPLOADS_DIR, 'videos');
const PDFS_DIR = path.join(UPLOADS_DIR, 'pdfs');

const MAX_RECEIPT_BYTES = 5 * 1024 * 1024; // 5MB
const MAX_VIDEO_BYTES = 500 * 1024 * 1024; // 500MB
const MAX_PDF_BYTES = 50 * 1024 * 1024; // 50MB

const ALLOWED_MIME_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const ALLOWED_VIDEO_MIME = {
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/ogg': '.ogg',
};

const VIDEO_EXT_MIME = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogg': 'video/ogg',
};

function ensureUploadsDir() {
  for (const dir of [UPLOADS_DIR, VIDEOS_DIR, PDFS_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

ensureUploadsDir();

/**
 * Multer disk storage for direct MP4/WebM/Ogg lecture videos (up to 500MB)
 */
const videoStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    ensureUploadsDir();
    cb(null, VIDEOS_DIR);
  },
  filename: (_req, file, cb) => {
    const extFromMime = ALLOWED_VIDEO_MIME[String(file.mimetype || '').toLowerCase()];
    const extFromName = path.extname(file.originalname || '').toLowerCase();
    const safeExt = extFromMime || (VIDEO_EXT_MIME[extFromName] ? extFromName : '.mp4');
    cb(null, `vid_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${safeExt}`);
  },
});

const videoUploadMiddleware = multer({
  storage: videoStorage,
  limits: { fileSize: MAX_VIDEO_BYTES },
  fileFilter: (_req, file, cb) => {
    const mime = String(file.mimetype || '').toLowerCase();
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ALLOWED_VIDEO_MIME[mime] || VIDEO_EXT_MIME[ext]) {
      return cb(null, true);
    }
    return cb(new Error('صيغة الفيديو غير مدعومة. الصيغ المسموحة: MP4 أو WebM أو Ogg'));
  },
}).single('video');

/**
 * Multer disk storage for lecture PDF handouts (up to 50MB)
 */
const pdfStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    ensureUploadsDir();
    cb(null, PDFS_DIR);
  },
  filename: (_req, _file, cb) => {
    cb(null, `pdf_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.pdf`);
  },
});

const pdfUploadMiddleware = multer({
  storage: pdfStorage,
  limits: { fileSize: MAX_PDF_BYTES },
  fileFilter: (_req, file, cb) => {
    const mime = String(file.mimetype || '').toLowerCase();
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (mime === 'application/pdf' || ext === '.pdf') {
      return cb(null, true);
    }
    return cb(new Error('يرجى اختيار ملف بصيغة PDF فقط'));
  },
}).single('pdf');

/**
 * Combined multer middleware supporting optional video + pdf fields on multipart lesson update requests.
 */
const lessonFilesStorage = multer.diskStorage({
  destination: (_req, file, cb) => {
    ensureUploadsDir();
    if (file.fieldname === 'pdf') return cb(null, PDFS_DIR);
    return cb(null, VIDEOS_DIR);
  },
  filename: (_req, file, cb) => {
    if (file.fieldname === 'pdf') {
      return cb(null, `pdf_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.pdf`);
    }
    const extFromMime = ALLOWED_VIDEO_MIME[String(file.mimetype || '').toLowerCase()];
    const extFromName = path.extname(file.originalname || '').toLowerCase();
    const safeExt = extFromMime || (VIDEO_EXT_MIME[extFromName] ? extFromName : '.mp4');
    return cb(null, `vid_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${safeExt}`);
  },
});

const lessonFilesUploadMiddleware = multer({
  storage: lessonFilesStorage,
  limits: { fileSize: MAX_VIDEO_BYTES },
  fileFilter: (_req, file, cb) => {
    const mime = String(file.mimetype || '').toLowerCase();
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (file.fieldname === 'pdf') {
      if (mime === 'application/pdf' || ext === '.pdf') return cb(null, true);
      return cb(new Error('يرجى اختيار ملف بصيغة PDF فقط'));
    }
    if (file.fieldname === 'video') {
      if (ALLOWED_VIDEO_MIME[mime] || VIDEO_EXT_MIME[ext]) return cb(null, true);
      return cb(new Error('صيغة الفيديو غير مدعومة. الصيغ المسموحة: MP4 أو WebM أو Ogg'));
    }
    return cb(null, false);
  },
}).fields([
  { name: 'video', maxCount: 1 },
  { name: 'pdf', maxCount: 1 },
]);

/**
 * Safely deletes a previously uploaded video or PDF file on disk given its public /uploads/... URL.
 */
function deleteUploadedFileByUrl(publicUrl) {
  const url = String(publicUrl || '').trim();
  if (!url) return false;

  let baseDir = null;
  let relPart = '';
  if (url.startsWith('/uploads/videos/')) {
    baseDir = VIDEOS_DIR;
    relPart = url.slice('/uploads/videos/'.length);
  } else if (url.startsWith('/uploads/pdfs/')) {
    baseDir = PDFS_DIR;
    relPart = url.slice('/uploads/pdfs/'.length);
  } else {
    return false;
  }

  const safeName = path.basename(relPart);
  if (!safeName || safeName !== relPart) return false;

  const fullPath = path.join(baseDir, safeName);
  if (!fullPath.startsWith(baseDir)) return false;

  try {
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
      return true;
    }
  } catch (err) {
    console.error('[DeleteUpload Error]', err.message);
  }
  return false;
}

/**
 * HTTP Range Streaming handler for smooth video seeking (206 Partial Content).
 */
function streamVideoWithRange(req, res) {
  const safeName = path.basename(String(req.params.filename || ''));
  if (!safeName || safeName !== req.params.filename) {
    return res.status(400).json({ error: 'اسم ملف الفيديو غير صالح' });
  }

  const fullPath = path.join(VIDEOS_DIR, safeName);
  if (!fullPath.startsWith(VIDEOS_DIR) || !fs.existsSync(fullPath)) {
    return res.status(404).json({ error: 'ملف الفيديو غير موجود' });
  }

  const stat = fs.statSync(fullPath);
  const fileSize = stat.size;
  const ext = path.extname(safeName).toLowerCase();
  const contentType = VIDEO_EXT_MIME[ext] || 'video/mp4';
  const range = req.headers.range;

  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('Cache-Control', 'private, max-age=3600');

  if (range) {
    const match = range.match(/^bytes=(\d*)-(\d*)$/);
    if (!match) {
      res.setHeader('Content-Range', `bytes */${fileSize}`);
      return res.status(416).end();
    }

    const start = match[1] ? Number.parseInt(match[1], 10) : 0;
    // Default chunk up to 4MB when open-ended range is requested for crisp seeking
    const defaultEnd = Math.min(start + 4 * 1024 * 1024 - 1, fileSize - 1);
    const end = match[2] ? Math.min(Number.parseInt(match[2], 10), fileSize - 1) : defaultEnd;

    if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || start >= fileSize || start > end) {
      res.setHeader('Content-Range', `bytes */${fileSize}`);
      return res.status(416).end();
    }

    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Content-Length': chunkSize,
      'Content-Type': contentType,
    });
    const stream = fs.createReadStream(fullPath, { start, end });
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
    });
    return stream.pipe(res);
  }

  res.writeHead(200, {
    'Content-Length': fileSize,
    'Content-Type': contentType,
  });
  const stream = fs.createReadStream(fullPath);
  stream.on('error', () => {
    if (!res.headersSent) res.status(500).end();
  });
  return stream.pipe(res);
}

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

module.exports = {
  UPLOADS_DIR,
  VIDEOS_DIR,
  PDFS_DIR,
  videoUploadMiddleware,
  pdfUploadMiddleware,
  lessonFilesUploadMiddleware,
  deleteUploadedFileByUrl,
  streamVideoWithRange,
  saveBase64Receipt,
  ensureDemoReceipt,
};
