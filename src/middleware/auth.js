const crypto = require('node:crypto');
const { getDb } = require('../db/database');
const config = require('../config');

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(str) {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const normalized = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
  return Buffer.from(normalized, 'base64').toString('utf8');
}

function signToken(payload) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = base64UrlEncode(
    JSON.stringify({ ...payload, iat: now, exp: now + config.jwtTtlSeconds })
  );
  const signature = crypto
    .createHmac('sha256', config.jwtSecret)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${header}.${body}.${signature}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = crypto
    .createHmac('sha256', config.jwtSecret)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(base64UrlDecode(body));
    if (decoded.exp && decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function createSessionToken({ userId, role, deviceId = '', ipAddress = '', userAgent = '' }) {
  const db = getDb();
  const tokenId = crypto.randomBytes(18).toString('hex');
  const expiresAt = new Date(Date.now() + config.jwtTtlSeconds * 1000).toISOString();

  db.prepare(`
    INSERT INTO user_sessions (user_id, token_id, device_id, ip_address, user_agent, is_revoked, expires_at)
    VALUES (?, ?, ?, ?, ?, 0, ?)
  `).run(
    userId,
    tokenId,
    String(deviceId || ''),
    String(ipAddress || ''),
    String(userAgent || '').slice(0, 240),
    expiresAt
  );

  const token = signToken({ userId, role, jti: tokenId, deviceId: String(deviceId || '') });
  return { token, tokenId };
}

function revokeSession(tokenId) {
  if (!tokenId) return;
  const db = getDb();
  db.prepare('UPDATE user_sessions SET is_revoked = 1 WHERE token_id = ?').run(tokenId);
}

function revokeAllUserSessions(userId, exceptTokenId = null) {
  const db = getDb();
  if (exceptTokenId) {
    db.prepare('UPDATE user_sessions SET is_revoked = 1 WHERE user_id = ? AND token_id != ?').run(
      userId,
      exceptTokenId
    );
  } else {
    db.prepare('UPDATE user_sessions SET is_revoked = 1 WHERE user_id = ?').run(userId);
  }
}

function extractToken(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return null;
}

function loadUserFromRequest(req) {
  const token = extractToken(req);
  if (!token) return null;
  const payload = verifyToken(token);
  if (!payload || !payload.userId) return null;

  const db = getDb();

  // Verify session has not been revoked
  if (payload.jti) {
    const session = db
      .prepare('SELECT id, is_revoked, device_id FROM user_sessions WHERE token_id = ? AND user_id = ?')
      .get(payload.jti, payload.userId);
    if (!session || session.is_revoked) {
      return null;
    }

    // For students, ensure the device bound to this session is still authorized
    if (payload.role === 'student' && session.device_id) {
      const headerDevice = String(req.headers['x-device-id'] || '').trim();
      if (headerDevice && headerDevice !== session.device_id) {
        return null;
      }
      const bound = db
        .prepare('SELECT id FROM user_devices WHERE user_id = ? AND device_id = ?')
        .get(payload.userId, session.device_id);
      if (!bound) {
        return null;
      }
    }
  }

  const user = db
    .prepare(
      'SELECT id, full_name, email, phone, role, academic_year, department, bio, is_active, created_at FROM users WHERE id = ?'
    )
    .get(payload.userId);

  if (!user || !user.is_active) return null;

  req.sessionTokenId = payload.jti || null;
  req.deviceId = payload.deviceId || '';
  return user;
}

function optionalAuth(req, _res, next) {
  req.user = loadUserFromRequest(req);
  next();
}

function requireAuth(req, res, next) {
  const user = loadUserFromRequest(req);
  if (!user) {
    return res.status(401).json({ error: 'انتهت جلستك أو تم إنهاء الارتباط بالجهاز، يرجى تسجيل الدخول مرة أخرى' });
  }
  req.user = user;
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول أولاً' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'ليس لديك صلاحية للوصول إلى هذا القسم' });
    }
    next();
  };
}

module.exports = {
  signToken,
  verifyToken,
  createSessionToken,
  revokeSession,
  revokeAllUserSessions,
  optionalAuth,
  requireAuth,
  requireRole,
};
