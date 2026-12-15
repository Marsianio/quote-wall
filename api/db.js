import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.js';

export function initDatabase(dbPath = process.env.DB_PATH || './quotes.db') {
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 50),
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS quotes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      text TEXT NOT NULL CHECK (length(text) BETWEEN 3 AND 300),
      author TEXT NOT NULL CHECK (length(author) BETWEEN 2 AND 80),
      source TEXT NOT NULL CHECK (length(source) BETWEEN 2 AND 100),
      category TEXT NOT NULL CHECK (length(category) BETWEEN 2 AND 30),
      user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  // Seed two initial demo accounts and starter quotes when the database is empty.
  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (userCount === 0) {
    const insertUser = db.prepare(
      'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)'
    );
    const alice = insertUser.run('Alice', 'alice@example.com', hashPassword('AlicePass123!'));
    const bob = insertUser.run('Bob', 'bob@example.com', hashPassword('BobPass123!'));

    const insertQuote = db.prepare(
      'INSERT INTO quotes (text, author, source, category, user_id) VALUES (?, ?, ?, ?, ?)'
    );
    insertQuote.run(
      'Simplicity is prerequisite for reliability.',
      'Edsger W. Dijkstra',
      'How Do We Tell Truths That Might Hurt?',
      'Tech',
      Number(alice.lastInsertRowid)
    );
    insertQuote.run(
      'We are what we repeatedly do. Excellence, then, is not an act, but a habit.',
      'Will Durant',
      'The Story of Philosophy',
      'Motivation',
      Number(alice.lastInsertRowid)
    );
    insertQuote.run(
      'A room without books is like a body without a soul.',
      'Marcus Tullius Cicero',
      'Letters to Atticus',
      'Books',
      Number(bob.lastInsertRowid)
    );
    insertQuote.run(
      'Programs must be written for people to read, and only incidentally for machines to execute.',
      'Harold Abelson',
      'Structure and Interpretation of Computer Programs',
      'Tech',
      Number(bob.lastInsertRowid)
    );
  }

  return db;
}
