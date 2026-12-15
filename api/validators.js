export const ALLOWED_CATEGORIES = ['Life', 'Tech', 'Books', 'Motivation', 'Humor'];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function checkString(value, label, min, max) {
  if (typeof value !== 'string') {
    return { error: `${label} must be a text string.` };
  }
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    return { error: `${label} must be between ${min} and ${max} characters.` };
  }
  return { value: trimmed };
}

export function validateQuotePayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Request body must be a JSON object.' };
  }

  const textRes = checkString(body.text, 'Quote text', 3, 300);
  if (textRes.error) return { error: textRes.error };

  const authorRes = checkString(body.author, 'Author', 2, 80);
  if (authorRes.error) return { error: authorRes.error };

  const sourceRes = checkString(body.source, 'Source', 2, 100);
  if (sourceRes.error) return { error: sourceRes.error };

  const categoryRes = checkString(body.category, 'Category', 2, 30);
  if (categoryRes.error) return { error: categoryRes.error };

  if (!ALLOWED_CATEGORIES.includes(categoryRes.value)) {
    return {
      error: `Category must be one of: ${ALLOWED_CATEGORIES.join(', ')}.`
    };
  }

  return {
    data: {
      text: textRes.value,
      author: authorRes.value,
      source: sourceRes.value,
      category: categoryRes.value
    }
  };
}

export function validateRegisterPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Request body must be a JSON object.' };
  }

  const nameRes = checkString(body.name, 'Name', 2, 50);
  if (nameRes.error) return { error: nameRes.error };

  const emailRes = checkString(body.email, 'Email', 5, 100);
  if (emailRes.error) return { error: emailRes.error };

  const normalizedEmail = emailRes.value.toLowerCase();
  if (!EMAIL_REGEX.test(normalizedEmail)) {
    return { error: 'Please enter a valid email address.' };
  }

  const passwordRes = checkString(body.password, 'Password', 6, 100);
  if (passwordRes.error) return { error: passwordRes.error };

  return {
    data: {
      name: nameRes.value,
      email: normalizedEmail,
      password: passwordRes.value
    }
  };
}

export function validateLoginPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Request body must be a JSON object.' };
  }

  const emailRes = checkString(body.email, 'Email', 3, 100);
  if (emailRes.error) return { error: emailRes.error };

  const passwordRes = checkString(body.password, 'Password', 1, 100);
  if (passwordRes.error) return { error: passwordRes.error };

  return {
    data: {
      email: emailRes.value.toLowerCase(),
      password: passwordRes.value
    }
  };
}

export function parsePositiveId(rawId) {
  if (typeof rawId !== 'string' || !/^\d+$/.test(rawId)) {
    return null;
  }
  const num = Number(rawId);
  if (!Number.isSafeInteger(num) || num <= 0) {
    return null;
  }
  return num;
}
