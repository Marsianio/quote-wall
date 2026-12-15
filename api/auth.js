import crypto from 'node:crypto';

export const SESSION_COOKIE_NAME = 'sid';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/**
 * Hash a plain-text password using scrypt with a random 16-byte salt.
 * Stored format: "<saltHex>:<hashHex>".
 */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

/**
 * Verify a plain-text password against a stored "<salt>:<hash>" value.
 * Uses timingSafeEqual to avoid timing side-channel leaks.
 */
export function verifyPassword(password, storedHash) {
  if (typeof storedHash !== 'string' || !storedHash.includes(':')) {
    return false;
  }
  const [salt, hashHex] = storedHash.split(':');
  if (!salt || !hashHex) {
    return false;
  }
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expected);
}

/**
 * Create a new random session token in the database and return it.
 */
export function createSession(db, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(
    token,
    userId,
    expiresAt
  );
  return { token, expiresAt };
}

/**
 * Parse the raw Cookie header into a plain key/value object.
 */
function parseCookies(cookieHeader) {
  const result = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') {
    return result;
  }
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    if (key) {
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}

/**
 * Read the session token from either Authorization: Bearer <token> or the HttpOnly cookie.
 */
export function getSessionToken(req) {
  const authHeader = req.get('Authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || null;
}

/**
 * Set the HttpOnly session cookie on the response.
 */
export function setSessionCookie(res, token) {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_MS
  });
}

/**
 * Clear the session cookie on logout.
 */
export function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/'
  });
}

/**
 * Middleware: look up the current user from the session token, if present.
 */
export function attachUser(db) {
  const findSession = db.prepare(`
    SELECT u.id, u.name, u.email, s.expires_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ?
  `);
  const deleteSession = db.prepare('DELETE FROM sessions WHERE token = ?');

  return (req, res, next) => {
    const token = getSessionToken(req);
    req.user = null;
    req.sessionToken = null;

    if (!token) {
      return next();
    }

    const row = findSession.get(token);
    if (!row) {
      return next();
    }

    if (new Date(row.expires_at).getTime() <= Date.now()) {
      deleteSession.run(token);
      return next();
    }

    req.user = {
      id: row.id,
      name: row.name,
      email: row.email
    };
    req.sessionToken = token;
    next();
  };
}

/**
 * Middleware: block unauthenticated callers with 401 JSON.
 */
export function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Please log in to perform this action.' });
  }
  next();
}
