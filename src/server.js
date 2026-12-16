const path = require('node:path');
const express = require('express');
const config = require('./config');
const {
  seedIfEmpty,
  ensureEquivalenceCourses,
  ensureProfessionalCourses,
  ensureDefaultBundles,
} = require('./db/seed');
const { UPLOADS_DIR, streamVideoWithRange } = require('./utils/uploads');
const { createRateLimiter } = require('./middleware/rateLimit');

const authRoutes = require('./routes/auth');
const coursesRoutes = require('./routes/courses');
const paymentsRoutes = require('./routes/payments');
const instructorRoutes = require('./routes/instructor');
const adminRoutes = require('./routes/admin');

const app = express();

app.disable('x-powered-by');
if (config.trustProxy) {
  app.set('trust proxy', 1);
}

// Initialize database, optionally seed starter data, and always ensure Equivalence, Professional & Default Bundles exist
if (config.seedDemoData) {
  seedIfEmpty(false);
} else {
  const { getDb } = require('./db/database');
  const db = getDb();
  ensureEquivalenceCourses(db);
  ensureProfessionalCourses(db);
  ensureDefaultBundles(db);
}

app.use(express.json({ limit: '8mb' }));
app.use(express.urlencoded({ extended: true, limit: '8mb' }));

// Production HTTP security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (config.isProduction && (req.secure || req.headers['x-forwarded-proto'] === 'https')) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

// Rate limiters for brute-force & spam protection
const apiLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 180,
  message: 'عدد الطلبات مرتفع جداً، يرجى الانتظار دقيقة ثم المحاولة مجدداً',
});

const authLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  max: 10,
  message: 'تم تجاوز عدد محاولات تسجيل الدخول المسموحة (١٠ محاولات)، يرجى الانتظار ١٥ دقيقة لحماية حسابك',
});

const paymentSubmitLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  max: 15,
  message: 'تم إرسال عدة طلبات دفع متتالية، يرجى الانتظار قليلاً قبل إعادة المحاولة',
});

const codeRedeemLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  max: 12,
  message: 'تم تجاوز عدد محاولات إدخال كود التفعيل المسموحة، يرجى الانتظار ١٥ دقيقة ثم المحاولة مرة أخرى',
});

// Smooth HTTP Range Streaming (206 Partial Content) for uploaded MP4/WebM lecture videos
app.get('/uploads/videos/:filename', streamVideoWithRange);

// Serve static frontend, uploaded receipts, and PDF handouts
app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    maxAge: '7d',
    setHeaders: (res, filePath) => {
      if (filePath.toLowerCase().endsWith('.pdf')) {
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', 'inline');
      }
    },
  })
);
app.use(
  '/assets',
  express.static(path.join(__dirname, '..', 'public', 'assets'), {
    maxAge: '7d',
  })
);
app.use(
  express.static(path.join(__dirname, '..', 'public'), {
    etag: true,
    setHeaders: (res, filePath) => {
      if (/\.(html|js|css)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  })
);

// Health endpoint for uptime monitoring (Railway / PM2 / Docker)
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    platform: 'منصة عقل — كلية الأعمال',
    env: config.nodeEnv,
    demo_mode: config.demoMode,
    timestamp: new Date().toISOString(),
  });
});

// Mount API routes with layered rate limiting
app.use('/api', apiLimiter);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth', authRoutes);
app.use('/api/courses', coursesRoutes);
app.use('/api/payments/redeem-code', codeRedeemLimiter);
app.use('/api/payments', (req, res, next) => {
  if (req.method === 'POST' && req.path !== '/redeem-code') {
    return paymentSubmitLimiter(req, res, next);
  }
  return next();
}, paymentsRoutes);
app.use('/api/instructor', instructorRoutes);
app.use('/api/admin', adminRoutes);

// API 404 fallback
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'نقطة الاتصال المطلوبة غير موجودة' });
});

// SPA fallback for client-side routes
app.get('/{*splat}', (_req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// Global error handler
app.use((err, _req, res, _next) => {
  console.error('[Aql Platform Error]', err);
  res.status(500).json({ error: 'حدث خطأ داخلي في الخادم، يرجى المحاولة مرة أخرى' });
});

app.listen(config.port, '0.0.0.0', () => {
  console.log(
    `Aql Platform (منصة عقل) running on port ${config.port} [env=${config.nodeEnv}, demo_mode=${config.demoMode}, db=${config.dbPath}, uploads=${UPLOADS_DIR}]`
  );
});
