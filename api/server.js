import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';

import { initDatabase } from './db.js';
import {
  attachUser,
  clearSessionCookie,
  createSession,
  hashPassword,
  requireAuth,
  setSessionCookie,
  verifyPassword
} from './auth.js';
import {
  ALLOWED_CATEGORIES,
  parsePositiveId,
  validateLoginPayload,
  validateQuotePayload,
  validateRegisterPayload
} from './validators.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';

const app = express();
const db = initDatabase(process.env.DB_PATH || path.join(__dirname, 'quotes.db'));

// Trust the Nginx reverse proxy so rate-limit uses the client's real IP.
app.set('trust proxy', 1);

// Lesson 12: Security headers and strict Content Security Policy (no inline scripts/styles).
app.use(
  helmet({
    hsts: process.env.ENABLE_HSTS === 'true',
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"]
      }
    }
  })
);

// Lesson 12: Limit JSON request bodies to 10 KB.
app.use(express.json({ limit: '10kb' }));

// Lesson 7: Attach req.user if a valid session cookie or Bearer token is present.
app.use(attachUser(db));

// Lesson 12: Rate limiters for authentication and adding quotes.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many login or registration attempts. Please wait 15 minutes.' }
});

const addQuoteLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'You are adding quotes too quickly. Please wait a minute.' }
});

// Prepared SQL statements (every dynamic value uses ? placeholders).
const selectAllQuotes = db.prepare(`
  SELECT q.id, q.text, q.author, q.source, q.category, q.user_id, q.created_at, u.name AS added_by
  FROM quotes q
  JOIN users u ON u.id = q.user_id
  ORDER BY q.id DESC
`);

const selectQuotesByCategory = db.prepare(`
  SELECT q.id, q.text, q.author, q.source, q.category, q.user_id, q.created_at, u.name AS added_by
  FROM quotes q
  JOIN users u ON u.id = q.user_id
  WHERE q.category = ?
  ORDER BY q.id DESC
`);

const selectQuoteById = db.prepare(`
  SELECT q.id, q.text, q.author, q.source, q.category, q.user_id, q.created_at, u.name AS added_by
  FROM quotes q
  JOIN users u ON u.id = q.user_id
  WHERE q.id = ?
`);

const insertQuote = db.prepare(`
  INSERT INTO quotes (text, author, source, category, user_id)
  VALUES (?, ?, ?, ?, ?)
`);

const deleteQuoteById = db.prepare('DELETE FROM quotes WHERE id = ?');

// Health check
app.get('/api/health', (req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

// --- Auth routes (Lesson 7) ---

app.get('/api/auth/me', (req, res) => {
  res.json({ user: req.user });
});

app.post('/api/auth/register', authLimiter, (req, res) => {
  const checked = validateRegisterPayload(req.body);
  if (checked.error) {
    return res.status(400).json({ error: checked.error });
  }

  const { name, email, password } = checked.data;
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const passwordHash = hashPassword(password);
  const result = db
    .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
    .run(name, email, passwordHash);

  const user = {
    id: Number(result.lastInsertRowid),
    name,
    email
  };

  const session = createSession(db, user.id);
  setSessionCookie(res, session.token);

  res.status(201).json({ user });
});

app.post('/api/auth/login', authLimiter, (req, res) => {
  const checked = validateLoginPayload(req.body);
  if (checked.error) {
    return res.status(400).json({ error: checked.error });
  }

  const { email, password } = checked.data;
  const row = db
    .prepare('SELECT id, name, email, password_hash FROM users WHERE email = ?')
    .get(email);

  if (!row || !verifyPassword(password, row.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const session = createSession(db, row.id);
  setSessionCookie(res, session.token);

  res.json({
    user: {
      id: row.id,
      name: row.name,
      email: row.email
    }
  });
});

app.post('/api/auth/logout', (req, res) => {
  if (req.sessionToken) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(req.sessionToken);
  }
  clearSessionCookie(res);
  res.sendStatus(204);
});

// --- Quote routes (Lesson 6 & 7) ---

app.get('/api/quotes', (req, res) => {
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  if (category && category !== 'All') {
    if (!ALLOWED_CATEGORIES.includes(category)) {
      return res.status(400).json({ error: 'Invalid category filter.' });
    }
    return res.json(selectQuotesByCategory.all(category));
  }
  res.json(selectAllQuotes.all());
});

app.get('/api/quotes/:id', (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'Quote ID must be a positive integer.' });
  }
  const quote = selectQuoteById.get(id);
  if (!quote) {
    return res.status(404).json({ error: 'Quote not found.' });
  }
  res.json(quote);
});

app.post('/api/quotes', requireAuth, addQuoteLimiter, (req, res) => {
  const checked = validateQuotePayload(req.body);
  if (checked.error) {
    return res.status(400).json({ error: checked.error });
  }

  const { text, author, source, category } = checked.data;
  const result = insertQuote.run(text, author, source, category, req.user.id);
  const created = selectQuoteById.get(Number(result.lastInsertRowid));
  res.status(201).json(created);
});

app.delete('/api/quotes/:id', requireAuth, (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'Quote ID must be a positive integer.' });
  }

  const quote = selectQuoteById.get(id);
  if (!quote) {
    return res.status(404).json({ error: 'Quote not found.' });
  }

  if (quote.user_id !== req.user.id) {
    return res.status(403).json({ error: 'You are only allowed to delete your own quotes.' });
  }

  deleteQuoteById.run(id);
  res.sendStatus(204);
});

// Lesson 6: Unknown /api routes return JSON 404.
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

// Lesson 10: Static frontend files must come AFTER /api routes.
app.use(express.static(path.join(__dirname, '..', 'public')));

// Lesson 9: Central JSON error handler with a unique errorId in logs.
app.use((err, req, res, next) => {
  const errorId = crypto.randomUUID().slice(0, 8);

  if (err.type === 'entity.too.large') {
    return res.status(413).json({
      error: 'Request payload is too large (max 10 KB).',
      errorId
    });
  }

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: 'Malformed JSON in request body.',
      errorId
    });
  }

  console.error(`[errorId=${errorId}]`, err);
  res.status(500).json({
    error: 'Something went wrong on the server.',
    errorId
  });
});

app.listen(PORT, HOST, () => {
  console.log(`Quote Wall server listening at http://${HOST}:${PORT}`);
});
