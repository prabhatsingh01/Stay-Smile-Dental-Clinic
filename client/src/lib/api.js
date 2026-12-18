export class ApiError extends Error {
  constructor(message, status, fields = {}, data = null) {
    super(message);
    this.status = status;
    this.fields = fields || {};
    this.data = data;
  }
}

async function request(method, url, body, { isForm = false } = {}) {
  let res;
  try {
    res = await fetch(`/api${url}`, {
      method,
      credentials: 'include',
      headers: body && !isForm ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
    });
  } catch {
    throw new ApiError('Could not reach the server. Please check your connection and try again.', 0);
  }
  const type = res.headers.get('content-type') || '';
  const data = type.includes('application/json') ? await res.json() : null;
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith('/auth/login') && !url.startsWith('/public')) {
      window.dispatchEvent(new CustomEvent('auth:expired'));
    }
    throw new ApiError(data?.error || `Request failed (${res.status})`, res.status, data?.fields, data?.data);
  }
  return data;
}

export const api = {
  get: (url) => request('GET', url),
  post: (url, body) => request('POST', url, body),
  put: (url, body) => request('PUT', url, body),
  patch: (url, body) => request('PATCH', url, body),
  del: (url) => request('DELETE', url),
  upload: (url, formData) => request('POST', url, formData, { isForm: true }),
};

/** Builds a query string, skipping empty values. */
export const qs = (params) => {
  const s = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false)).toString();
  return s ? `?${s}` : '';
};

/** URL for a file endpoint (PDF / XLSX) that the browser opens or downloads with the session cookie. */
export const fileUrl = (url) => `/api${url}`;
