const POST_LOGIN_REDIRECT_KEY = 'post-login-redirect';
const POST_LOGIN_ACTION_KEY = 'post-login-action';
const POST_LOGIN_ACTION_TTL_MS = 15 * 60 * 1000;

const sanitizeInternalRedirect = (path) => {
  const normalized = String(path || '/').trim();
  return /^\/(?!\/)/.test(normalized) ? normalized : '/';
};

export const setPostLoginRedirect = (path) => {
  if (typeof window === 'undefined') return;
  sessionStorage.setItem(POST_LOGIN_REDIRECT_KEY, sanitizeInternalRedirect(path));
};

export const getPostLoginRedirect = () => {
  if (typeof window === 'undefined') return '/';
  return sanitizeInternalRedirect(sessionStorage.getItem(POST_LOGIN_REDIRECT_KEY));
};

export const clearPostLoginRedirect = () => {
  if (typeof window === 'undefined') return;
  sessionStorage.removeItem(POST_LOGIN_REDIRECT_KEY);
};

export const setPostLoginAction = (action) => {
  if (typeof window === 'undefined') return;
  if (!action || typeof action !== 'object' || !action.type) return;
  sessionStorage.setItem(
    POST_LOGIN_ACTION_KEY,
    JSON.stringify({ ...action, createdAt: Date.now() })
  );
};

export const consumePostLoginAction = () => {
  if (typeof window === 'undefined') return null;
  const raw = sessionStorage.getItem(POST_LOGIN_ACTION_KEY);
  if (!raw) return null;
  sessionStorage.removeItem(POST_LOGIN_ACTION_KEY);
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.createdAt && Date.now() - Number(parsed.createdAt) > POST_LOGIN_ACTION_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
};
