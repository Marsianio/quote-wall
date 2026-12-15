const API = '/api';

let currentUser = null;

const userStatusEl = document.getElementById('user-status');
const logoutBtn = document.getElementById('logout-btn');
const feedbackBanner = document.getElementById('feedback-banner');

const authSection = document.getElementById('auth-section');
const addQuoteSection = document.getElementById('add-quote-section');
const tabLogin = document.getElementById('tab-login');
const tabRegister = document.getElementById('tab-register');
const loginForm = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');
const quoteForm = document.getElementById('quote-form');
const categoryFilter = document.getElementById('category-filter');
const quotesList = document.getElementById('quotes-list');
const emptyState = document.getElementById('empty-state');

function showBanner(message, type = 'info') {
  feedbackBanner.textContent = message;
  feedbackBanner.className = `banner ${type === 'error' ? 'banner-error' : 'banner-info'}`;
}

function clearBanner() {
  feedbackBanner.textContent = '';
  feedbackBanner.className = 'banner hidden';
}

/**
 * Single fetch helper used by every request on the page (Lessons 8 & 9).
 * Handles offline errors, 502 Bad Gateway HTML responses, and API JSON errors.
 */
async function api(path, options = {}) {
  const config = {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  };

  let response;
  try {
    response = await fetch(`${API}${path}`, config);
  } catch {
    throw new Error('Cannot reach the server. Please make sure the server is running.');
  }

  if (response.status === 204) {
    return null;
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (response.status >= 500) {
      throw new Error(`Server is offline or unavailable (${response.status}).`);
    }
    throw new Error(`Unexpected response from server (${response.status}).`);
  }

  const data = await response.json();
  if (!response.ok) {
    const suffix = data.errorId ? ` (ref: ${data.errorId})` : '';
    throw new Error((data.error || `Request failed (${response.status})`) + suffix);
  }

  return data;
}

function updateAuthUI() {
  if (currentUser) {
    userStatusEl.textContent = `Logged in as ${currentUser.name} (${currentUser.email})`;
    logoutBtn.classList.remove('hidden');
    authSection.classList.add('hidden');
    addQuoteSection.classList.remove('hidden');
  } else {
    userStatusEl.textContent = 'Not logged in';
    logoutBtn.classList.add('hidden');
    authSection.classList.remove('hidden');
    addQuoteSection.classList.add('hidden');
  }
}

function setAuthTab(mode) {
  const isLogin = mode === 'login';
  tabLogin.classList.toggle('active', isLogin);
  tabRegister.classList.toggle('active', !isLogin);
  tabLogin.setAttribute('aria-selected', String(isLogin));
  tabRegister.setAttribute('aria-selected', String(!isLogin));
  loginForm.classList.toggle('hidden', !isLogin);
  registerForm.classList.toggle('hidden', isLogin);
}

/**
 * Render quotes strictly with textContent — never innerHTML with user data (Lesson 12 XSS defence).
 */
function renderQuotes(quotes) {
  quotesList.replaceChildren();

  if (!quotes || quotes.length === 0) {
    emptyState.classList.remove('hidden');
    return;
  }

  emptyState.classList.add('hidden');

  for (const quote of quotes) {
    const li = document.createElement('li');
    li.className = 'quote-card';

    const top = document.createElement('div');
    top.className = 'quote-top';

    const badge = document.createElement('span');
    badge.className = 'category-badge';
    badge.textContent = quote.category;
    top.appendChild(badge);

    if (currentUser && quote.user_id === currentUser.id) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', () => handleDeleteQuote(quote.id));
      top.appendChild(delBtn);
    }

    const blockquote = document.createElement('blockquote');
    blockquote.className = 'quote-text';
    blockquote.textContent = `“${quote.text}”`;

    const meta = document.createElement('div');
    meta.className = 'quote-meta';

    const attribution = document.createElement('span');
    attribution.className = 'quote-attribution';
    attribution.textContent = `— ${quote.author} · ${quote.source}`;

    const addedBy = document.createElement('span');
    addedBy.textContent = `Added by ${quote.added_by}`;

    meta.append(attribution, addedBy);
    li.append(top, blockquote, meta);
    quotesList.appendChild(li);
  }
}

async function loadSession() {
  try {
    const data = await api('/auth/me');
    currentUser = data.user;
    updateAuthUI();
  } catch (err) {
    showBanner(err.message, 'error');
  }
}

async function loadQuotes() {
  try {
    const selected = categoryFilter.value;
    const query = selected && selected !== 'All' ? `?category=${encodeURIComponent(selected)}` : '';
    const quotes = await api(`/quotes${query}`);
    renderQuotes(quotes);
  } catch (err) {
    showBanner(err.message, 'error');
  }
}

async function handleLogin(event) {
  event.preventDefault();
  clearBanner();
  const formData = new FormData(loginForm);
  const payload = {
    email: String(formData.get('email') || ''),
    password: String(formData.get('password') || '')
  };

  try {
    const data = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    currentUser = data.user;
    loginForm.reset();
    updateAuthUI();
    showBanner(`Welcome back, ${currentUser.name}!`, 'info');
    await loadQuotes();
  } catch (err) {
    showBanner(err.message, 'error');
  }
}

async function handleRegister(event) {
  event.preventDefault();
  clearBanner();
  const formData = new FormData(registerForm);
  const payload = {
    name: String(formData.get('name') || ''),
    email: String(formData.get('email') || ''),
    password: String(formData.get('password') || '')
  };

  try {
    const data = await api('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    currentUser = data.user;
    registerForm.reset();
    updateAuthUI();
    showBanner(`Account created. Logged in as ${currentUser.name}!`, 'info');
    await loadQuotes();
  } catch (err) {
    showBanner(err.message, 'error');
  }
}

async function handleLogout() {
  clearBanner();
  try {
    await api('/auth/logout', { method: 'POST' });
    currentUser = null;
    updateAuthUI();
    showBanner('You have logged out.', 'info');
    await loadQuotes();
  } catch (err) {
    showBanner(err.message, 'error');
  }
}

async function handleAddQuote(event) {
  event.preventDefault();
  clearBanner();
  const formData = new FormData(quoteForm);
  const payload = {
    text: String(formData.get('text') || ''),
    author: String(formData.get('author') || ''),
    source: String(formData.get('source') || ''),
    category: String(formData.get('category') || '')
  };

  try {
    await api('/quotes', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    quoteForm.reset();
    showBanner('Quote published to the wall!', 'info');
    await loadQuotes();
  } catch (err) {
    showBanner(err.message, 'error');
  }
}

async function handleDeleteQuote(id) {
  clearBanner();
  try {
    await api(`/quotes/${id}`, { method: 'DELETE' });
    showBanner('Quote deleted.', 'info');
    await loadQuotes();
  } catch (err) {
    showBanner(err.message, 'error');
  }
}

tabLogin.addEventListener('click', () => setAuthTab('login'));
tabRegister.addEventListener('click', () => setAuthTab('register'));
loginForm.addEventListener('submit', handleLogin);
registerForm.addEventListener('submit', handleRegister);
logoutBtn.addEventListener('click', handleLogout);
quoteForm.addEventListener('submit', handleAddQuote);
categoryFilter.addEventListener('change', loadQuotes);

async function init() {
  await loadSession();
  await loadQuotes();
}

init();
