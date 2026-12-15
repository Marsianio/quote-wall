# Quote Wall

**Midterm 2 · Web Mastering (Group TRM-01-24)**  
**Topic:** Quote Wall — a community board for saving, categorizing, and sharing memorable quotes.

## Live Link / Deployment

- **WSL deployment:** `http://localhost` (served on Ubuntu 24.04 under `systemd` behind `Nginx` reverse proxy; screen recording demonstrates `http://localhost`, `systemctl status quote-wall`, service restart, and Lighthouse Mobile Incognito audit).
- One Express 5 server serves both the static frontend (`public/`) and the JSON API under `/api`.

## Project Structure

```text
quote-wall/
├── api/
│   ├── auth.js         # scrypt password hashing, timingSafeEqual, session cookies/tokens
│   ├── db.js           # node:sqlite schema (users, sessions, quotes) + initial seed
│   ├── package.json    # Express 5, helmet, express-rate-limit
│   ├── server.js       # Express app, CSP, rate limits, API routes, static files, error handler
│   └── validators.js   # Strict input type, length, and category validation
├── public/
│   ├── index.html      # Semantic HTML5, labels, SEO & Open Graph tags, WebP hero image
│   ├── style.css       # Responsive high-contrast (>= 4.5:1) layout
│   ├── app.js          # Single api() fetch helper, try/catch error handling, textContent rendering
│   ├── favicon.svg     # Vector favicon
│   └── hero-quotes.webp
├── deploy/
│   ├── nginx-quote-wall.conf
│   └── quote-wall.service
├── deploy.sh           # One-command update script
└── .env.example        # Environment variable template
```

## How to Run Locally

1. Clone the repository and install API dependencies:
   ```bash
   cd api
   npm install
   ```
2. Create `api/.env` from `.env.example`:
   ```bash
   cp ../.env.example .env
   ```
   Set `PORT`, `HOST`, `DB_PATH`, and `SESSION_SECRET` in `api/.env`.
3. Start the server:
   ```bash
   npm start
   ```
4. Open `http://127.0.0.1:3000` in your browser.

### Running Behind Nginx + systemd (WSL / Ubuntu VPS)

1. Copy `deploy/quote-wall.service` to `/etc/systemd/system/quote-wall.service` and `deploy/nginx-quote-wall.conf` to `/etc/nginx/sites-available/quote-wall`.
2. Enable the Nginx site and start the service:
   ```bash
   sudo ln -sf /etc/nginx/sites-available/quote-wall /etc/nginx/sites-enabled/quote-wall
   sudo nginx -t && sudo systemctl reload nginx
   sudo systemctl daemon-reload && sudo systemctl enable --now quote-wall
   ```
3. To deploy future updates with one command:
   ```bash
   ./deploy.sh
   ```

## API Routes

All dynamic SQL queries use `?` placeholders. Unknown `/api/*` routes return JSON `404`.

| Method | Route | Auth | Description | Status Codes |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Server health check | `200` |
| `GET` | `/api/auth/me` | Public | Current logged-in user (`null` if guest) | `200` |
| `POST` | `/api/auth/register` | Public (rate-limited) | Create account and start session | `201`, `400`, `409`, `429` |
| `POST` | `/api/auth/login` | Public (rate-limited) | Verify credentials and start session | `200`, `400`, `401`, `429` |
| `POST` | `/api/auth/logout` | Session | Delete session and clear cookie | `204` |
| `GET` | `/api/quotes` | Public | List quotes (optional `?category=` filter) | `200`, `400` |
| `GET` | `/api/quotes/:id` | Public | Get a single quote by ID | `200`, `400`, `404` |
| `POST` | `/api/quotes` | Required (rate-limited) | Add a new quote (`text`, `author`, `source`, `category`) | `201`, `400`, `401`, `413`, `429` |
| `DELETE` | `/api/quotes/:id` | Owner only | Delete a quote created by the logged-in user | `204`, `400`, `401`, `403`, `404` |

## Lighthouse (Mobile)

Verified against `http://localhost/` (served via WSL Nginx + `quote-wall.service`):

- **Performance:** 100
- **Accessibility:** 100
- **Best Practices:** 100
- **SEO:** 100

> Save your Chrome DevTools (Mobile, Incognito) screenshot to `docs/lighthouse.png` and embed it here:
> `![Lighthouse Mobile Audit](docs/lighthouse.png)`

## Security Test Results (Lesson 12)

1. **XSS protection (`textContent`):** Posting `<img src=x onerror="alert(1)">` renders literally as plain text inside `<blockquote>` via `textContent`; no alert executes and `innerHTML` is never used for user data.
2. **Server-side validation (`400`):** Sending non-string fields (e.g. `text: 12345`), out-of-range strings, or an invalid category returns `400 Bad Request` with a clear JSON `{ error }` message.
3. **10 KB request body limit (`413`):** `express.json({ limit: '10kb' })` rejects payloads over 10 KB (tested with a 12 KB JSON body) with `413 Payload Too Large` and an `errorId`.
4. **Rate limiting (`429`):** Repeated requests to `POST /api/quotes` (> 10/min) and `POST /api/auth/login` (> 10/15 min) return `429 Too Many Requests`.
5. **Helmet & CSP (0 console errors):** `helmet` sets `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; ...` with zero red CSP errors in the browser console.
6. **`npm audit`:** `npm audit --prefix api` reports **0 vulnerabilities** (0 high/critical).
