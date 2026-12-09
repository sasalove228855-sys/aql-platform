const path = require('node:path');
const express = require('express');
const { seedIfEmpty } = require('./db/seed');
const { UPLOADS_DIR } = require('./utils/uploads');

const authRoutes = require('./routes/auth');
const coursesRoutes = require('./routes/courses');
const paymentsRoutes = require('./routes/payments');
const instructorRoutes = require('./routes/instructor');
const adminRoutes = require('./routes/admin');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Initialize database and seed realistic demo data on first boot
seedIfEmpty(false);

app.use(express.json({ limit: '8mb' }));
app.use(express.urlencoded({ extended: true, limit: '8mb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

// Serve static frontend and uploaded payment receipts
app.use('/uploads', express.static(UPLOADS_DIR));
app.use(express.static(path.join(__dirname, '..', 'public')));

// API Routes
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', platform: 'منصة عقل — كلية الأعمال', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/courses', coursesRoutes);
app.use('/api/payments', paymentsRoutes);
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

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Aql Platform (منصة عقل — كلية الأعمال) running at http://localhost:${PORT}`);
});
