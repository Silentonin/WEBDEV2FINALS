const TOKEN_KEY = 'supplify_token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token) =>
  token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY);

// One function for every call to the server.
// api('/inventory?page=2')                                   -> GET
// api('/requests', { method: 'POST', body: { item_id: 6 } }) -> POST with JSON
export async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (getToken()) headers.Authorization = `Bearer ${getToken()}`;

  const res = await fetch(`/api${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    if (res.status === 401 && getToken()) {
      setToken(null); // token expired or invalid -> back to the login page
      window.location.assign('/login');
    }
    throw new Error(data.error || 'Request failed');
  }
  return data;
}
