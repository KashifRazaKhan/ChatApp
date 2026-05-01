/**
 * api.js — All REST API calls to the Django backend.
 * Every function returns the parsed JSON response or throws an error.
 */

const API_BASE = '/api';

// ── Token storage ──────────────────────────────────────────────────────────

function getAccessToken()  { return localStorage.getItem('access');  }
function getRefreshToken() { return localStorage.getItem('refresh'); }

function saveTokens(access, refresh) {
  localStorage.setItem('access',  access);
  localStorage.setItem('refresh', refresh);
}

function clearTokens() {
  localStorage.removeItem('access');
  localStorage.removeItem('refresh');
}

// ── Core fetch wrapper ─────────────────────────────────────────────────────

async function apiFetch(path, options = {}, retry = true) {
  const headers = { ...(options.headers || {}) };

  // Don't set Content-Type for FormData (browser sets it with boundary)
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  const token = getAccessToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  // Try to refresh token on 401
  if (res.status === 401 && retry) {
    const refreshed = await tryRefreshToken();
    if (refreshed) return apiFetch(path, options, false);
    clearTokens();
    showAuthScreen();
    throw new Error('Session expired');
  }

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      detail = err.detail || err.non_field_errors?.[0] || JSON.stringify(err);
    } catch (_) {}
    throw new Error(detail);
  }

  // 204 No Content
  if (res.status === 204) return null;

  return res.json();
}

async function tryRefreshToken() {
  const refresh = getRefreshToken();
  if (!refresh) return false;
  try {
    const res = await fetch(`${API_BASE}/token/refresh/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh }),
    });
    if (!res.ok) return false;
    const data = await res.json();
    saveTokens(data.access, data.refresh || refresh);
    return true;
  } catch (_) {
    return false;
  }
}

// ── Auth ───────────────────────────────────────────────────────────────────

async function apiLogin(username, password) {
  const data = await apiFetch('/token/', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  saveTokens(data.access, data.refresh);
  return data;
}

async function apiSignup(username, password, email = '', first_name = '', last_name = '', avatar = null) {
  const formData = new FormData();
  formData.append('username', username);
  formData.append('password', password);
  if (email)      formData.append('email', email);
  if (first_name) formData.append('first_name', first_name);
  if (last_name)  formData.append('last_name', last_name);
  if (avatar)     formData.append('avatar', avatar);

  return apiFetch('/users/sign-up/', {
    method: 'POST',
    body: formData,
  });
}

// ── Users ──────────────────────────────────────────────────────────────────

async function apiGetUsers() {
  return apiFetch('/users/');
}

// ── Rooms ──────────────────────────────────────────────────────────────────

async function apiGetRooms() {
  return apiFetch('/chat-rooms/');
}

async function apiCreateRoom(payload) {
  return apiFetch('/chat-rooms/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

async function apiDeleteRoom(id) {
  return apiFetch(`/chat-rooms/${id}/`, { method: 'DELETE' });
}

// ── Messages ───────────────────────────────────────────────────────────────

async function apiGetMessages(roomId, page = 1) {
  return apiFetch(`/messages/?room=${roomId}&page=${page}`);
}

async function apiSoftDeleteMessage(id) {
  return apiFetch(`/messages/${id}/soft_delete/`, { method: 'DELETE' });
}

/**
 * Send a file message via REST (not WebSocket).
 * @param {number} roomId
 * @param {File}   file
 */
async function apiSendFile(roomId, file) {
  const formData = new FormData();
  formData.append('room_id', roomId);
  formData.append('file', file);

  // Detect type
  const isImage = file.type.startsWith('image/');
  formData.append('message_type', isImage ? 'image' : 'file');

  return apiFetch('/messages/send-file/', {
    method: 'POST',
    body: formData,
  });
}
