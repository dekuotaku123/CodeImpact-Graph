// Same-origin in production (FastAPI serves the built frontend); proxied by Vite in dev.
export const API = import.meta.env.VITE_API_URL ?? '';

export async function apiFetch(path, { method = 'GET', body, token } = {}) {
  let res;
  try {
    res = await fetch(`${API}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(new Error('Server not reachable.'), { status: 0 });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = Array.isArray(data.detail) ? 'Invalid input.' : data.detail;
    throw Object.assign(new Error(detail || `Request failed (${res.status})`), { status: res.status });
  }
  return data;
}
