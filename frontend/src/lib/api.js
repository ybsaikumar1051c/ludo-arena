// REST client for accounts, friends and history.
import { apiUrl } from "./backend.js";

const TOKEN = "ludo.token";

export const auth = {
  get token() { return localStorage.getItem(TOKEN); },
  set token(t) { t ? localStorage.setItem(TOKEN, t) : localStorage.removeItem(TOKEN); },
};

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

export async function api(path, { method = "GET", body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (auth.token) headers.Authorization = `Bearer ${auth.token}`;
  let res;
  try {
    res = await fetch(apiUrl(path), { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch {
    // Free hosting sleeps when idle and takes up to a minute to wake up
    throw new ApiError("Can't reach the game server. It may be waking up, so try again in a moment.", 0);
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    let msg = data?.detail;
    if (Array.isArray(msg)) msg = "Please fill in both fields";
    throw new ApiError(msg || `Request failed (${res.status})`, res.status);
  }
  return data;
}
