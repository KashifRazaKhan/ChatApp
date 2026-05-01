/**
 * ui.js — All DOM rendering and manipulation.
 * Never makes API or socket calls — only updates the screen.
 */

// ── Auth screen ────────────────────────────────────────────────────────────

function showAuthScreen() {
  document.getElementById('auth-screen').classList.remove('hidden');
  document.getElementById('app').classList.add('hidden');
}

function showApp() {
  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('app').classList.remove('hidden');
}

function switchTab(tab) {
  const tabs = document.querySelectorAll('.auth-tab');
  tabs[0].classList.toggle('active', tab === 'login');
  tabs[1].classList.toggle('active', tab === 'signup');

  document.getElementById('login-form').style.display  = tab === 'login'  ? '' : 'none';
  document.getElementById('signup-form').style.display = tab === 'signup' ? '' : 'none';
  document.getElementById('auth-error').textContent = '';
}

function setAuthError(msg) {
  document.getElementById('auth-error').textContent = msg;
}

function setAuthLoading(btnId, loading) {
  const btn = document.getElementById(btnId);
  btn.disabled = loading;
  btn.textContent = loading ? '…' : (btnId === 'login-btn' ? 'Sign In' : 'Create Account');
}

// ── Me (current user) ──────────────────────────────────────────────────────

function renderMe(user) {
  document.getElementById('me-name').textContent = user.first_name;
  const av = document.getElementById('me-avatar');
  if (user.avatar) {
    av.outerHTML = `<img class="avatar" id="me-avatar" src="${user.avatar}" alt="${user.username}"/>`;
  } else {
    av.textContent = user.username[0].toUpperCase();
  }
}

// ── Room list ──────────────────────────────────────────────────────────────

function renderRoomList(rooms, currentUserId, activeRoomId = null) {
  const container = document.getElementById('room-list');

  if (!rooms.length) {
    container.innerHTML = '<div class="rooms-empty">No rooms yet. Create one ＋</div>';
    return;
  }

  container.innerHTML = rooms.map(room => {
    const label = room.display_name || room.name || `Room #${room.id}`;
    const isGroup = room.room_type === 'group';
    const active = room.id === activeRoomId ? 'active' : '';

    const avatarHtml = !isGroup && room.avatar
      ? `<img src="${room.avatar}" style="width:42px;height:42px;border-radius:12px;object-fit:cover;flex-shrink:0;"/>`
      : `<div class="room-avatar">${isGroup ? '👥' : '👤'}</div>`;

    return `
      <div class="room-item ${active}" data-room-id="${room.id}" onclick="selectRoom(${room.id})">
        ${avatarHtml}
        <div class="room-info">
          <div class="room-name">${escapeHtml(label)}</div>
          <div class="room-last" id="room-last-${room.id}">—</div>
        </div>
        <div class="room-badge" id="room-badge-${room.id}">0</div>
      </div>
    `;
  }).join('');
}

function setActiveRoom(roomId) {
  document.querySelectorAll('.room-item').forEach(el => {
    el.classList.toggle('active', +el.dataset.roomId === roomId);
  });
}

function updateRoomLastMessage(roomId, text) {
  const el = document.getElementById(`room-last-${roomId}`);
  if (el) el.textContent = text;
}

// ── Chat area ──────────────────────────────────────────────────────────────

function showChatMain(room) {
  document.getElementById('chat-placeholder').style.display = 'none';
  document.getElementById('chat-main').classList.add('visible');

  const label = room.display_name || room.name || `Room #${room.id}`;
  document.getElementById('chat-room-name').textContent = label;

  const avatarEl = document.getElementById('chat-room-avatar');
  if (room.room_type === 'private' && room.avatar) {
    avatarEl.outerHTML = `<img id="chat-room-avatar" src="${room.avatar}" 
      style="width:42px;height:42px;border-radius:12px;object-fit:cover;"/>`;
  } else {
    avatarEl.textContent = room.room_type === 'group' ? '👥' : '👤';
  }

  document.getElementById('chat-room-meta').textContent =
    `${room.room_type === 'group' ? 'Group' : 'Private'} · ${room.members.length} member${room.members.length !== 1 ? 's' : ''}`;

  clearMessages();
}

function clearMessages() {
  const container = document.getElementById('messages-container');
  // Keep load-more button, clear the rest
  const btn = document.getElementById('load-more-btn');
  container.innerHTML = '';
  container.appendChild(btn);
}

// ── Load more button ───────────────────────────────────────────────────────

function showLoadMoreBtn(show) {
  document.getElementById('load-more-btn').classList.toggle('visible', show);
}

// ── Messages ───────────────────────────────────────────────────────────────

/**
 * Render a page of messages (prepend = older messages at top).
 * @param {Array}  messages   - array of message objects
 * @param {number} currentUserId
 * @param {boolean} prepend   - if true, add to top (older); else append (newer)
 */
function renderMessages(messages, currentUserId, prepend = false) {
  const container = document.getElementById('messages-container');
  const fragment = document.createDocumentFragment();

  let lastDate = null;
  let lastSender = null;

  messages.forEach((msg, i) => {
    const msgDate = new Date(msg.created_at).toDateString();

    if (msgDate !== lastDate) {
      fragment.appendChild(makeDateDivider(msgDate));
      lastDate = msgDate;
      lastSender = null;
    }

    const isMine = msg.sender === window.currentUsername;
    const consecutive = lastSender === msg.sender;
    fragment.appendChild(makeMessageRow(msg, isMine, consecutive));
    lastSender = msg.sender;
  });

  if (prepend) {
    const btn = document.getElementById('load-more-btn');
    btn.after(fragment);
  } else {
    container.appendChild(fragment);
    scrollToBottom();
  }
}

function appendMessage(msg, currentUsername) {
  const container = document.getElementById('messages-container');
  const isMine = msg.sender === currentUsername;
  const row = makeMessageRow(msg, isMine, false);
  container.appendChild(row);
  scrollToBottom();
}

function makeDateDivider(dateStr) {
  const div = document.createElement('div');
  div.className = 'msg-date-divider';
  div.innerHTML = `<span>${formatDateLabel(dateStr)}</span>`;
  return div;
}

function makeMessageRow(msg, isMine, consecutive) {
  const wrapper = document.createElement('div');

  // Sender name (for group rooms, non-mine messages)
  if (!isMine && !consecutive) {
    const nameEl = document.createElement('div');
    nameEl.className = 'msg-sender-name';
    nameEl.textContent = msg.sender;
    wrapper.appendChild(nameEl);
  }

  const row = document.createElement('div');
  row.className = `msg-row ${isMine ? 'mine' : ''} ${consecutive ? 'consecutive' : ''}`;
  row.dataset.msgId = msg.id;

  // Avatar
  const av = document.createElement('div');
  av.className = 'msg-sender-avatar';
  av.textContent = (msg.sender || '?')[0].toUpperCase();
  row.appendChild(av);

  // Bubble
  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';
  bubble.appendChild(makeBubbleContent(msg));
  row.appendChild(bubble);

  wrapper.appendChild(row);

  // Meta (time + read indicator)
  const meta = document.createElement('div');
  meta.className = 'msg-meta';
  meta.style.paddingLeft = isMine ? '0' : '36px';

  const time = document.createElement('span');
  time.className = 'msg-time';
  time.textContent = formatTime(msg.created_at);
  meta.appendChild(time);

  if (isMine) {
    const readEl = document.createElement('span');
    readEl.className = 'msg-read-indicator' + (msg.is_read ? ' read' : '');
    readEl.id = `read-${msg.id}`;
    readEl.textContent = msg.is_read ? '✓✓' : '✓';
    meta.appendChild(readEl);
}

  wrapper.appendChild(meta);
  return wrapper;
}

function makeBubbleContent(msg) {
  if (msg.message_type === 'image' && msg.file) {
    const img = document.createElement('img');
    img.className = 'msg-image';
    img.src = msg.file;
    img.alt = 'image';
    img.onclick = () => openLightbox(msg.file);
    return img;
  }

  if (msg.message_type === 'file' && msg.file) {
    const a = document.createElement('a');
    a.className = 'msg-file';
    a.href = msg.file;
    a.target = '_blank';
    a.rel = 'noopener';
    a.innerHTML = `<span class="msg-file-icon">📄</span><span class="msg-file-name">${escapeHtml(filenameFromUrl(msg.file))}</span>`;
    return a;
  }

  const span = document.createElement('span');
  span.textContent = msg.content || '';
  return span;
}

function markMessageRead(messageId) {
  const el = document.getElementById(`read-${messageId}`);
  if (el) {
    el.textContent = '✓✓';
    el.classList.add('read');
  }
}

// ── WS dot ─────────────────────────────────────────────────────────────────

function setWsDot(state) {
  const dot = document.getElementById('ws-dot');
  if (!dot) return;
  dot.className = 'ws-dot';
  if (state === 'connected')    dot.classList.add('connected');
  if (state === 'connecting')   dot.classList.add('connecting');
  dot.title = state;
}

// ── Toast ──────────────────────────────────────────────────────────────────

let toastTimer = null;

function showToast(msg, type = '') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = `show ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, 3000);
}

// ── New Room Modal ─────────────────────────────────────────────────────────

let selectedRoomType = 'private';

function openNewRoomModal() {
  selectedRoomType = 'private';
  document.getElementById('type-private').classList.add('selected');
  document.getElementById('type-group').classList.remove('selected');
  document.getElementById('room-name-group').style.display = 'none';
  document.getElementById('new-room-name').value = '';
  document.getElementById('new-room-modal').classList.remove('hidden');
  loadUsersIntoModal();
}

function closeNewRoomModal() {
  document.getElementById('new-room-modal').classList.add('hidden');
}

function selectRoomType(type) {
  selectedRoomType = type;
  document.getElementById('type-private').classList.toggle('selected', type === 'private');
  document.getElementById('type-group').classList.toggle('selected', type === 'group');
  document.getElementById('room-name-group').style.display = type === 'group' ? '' : 'none';
  loadUsersIntoModal(); // reload with correct input type
}

async function loadUsersIntoModal() {
  const box = document.getElementById('user-checkboxes');
  box.innerHTML = '<div style="color:var(--text-muted);font-size:13px;padding:8px;">Loading…</div>';
  try {
    const users = await apiGetUsers();
    const others = users.filter(u => u.username !== window.currentUsername);
    if (!others.length) {
      box.innerHTML = '<div style="color:var(--text-muted);font-size:13px;padding:8px;">No other users found.</div>';
      return;
    }
    const inputType = selectedRoomType === 'group' ? 'checkbox' : 'radio';
    box.innerHTML = others.map(u => `
      <label class="user-check-item">
        <input type="${inputType}" name="room-member" value="${u.id}"/>
        <span class="user-check-label">${escapeHtml(u.username)}</span>
      </label>
    `).join('');
  } catch (e) {
    box.innerHTML = '<div style="color:var(--text-muted);font-size:13px;padding:8px;">Failed to load users.</div>';
  }
}

// ── File input ─────────────────────────────────────────────────────────────

let selectedFile = null;

function handleFileSelect(event) {
  const file = event.target.files[0];
  if (!file) return;
  selectedFile = file;
  document.getElementById('file-preview-name').textContent = file.name;
  document.getElementById('file-preview').classList.remove('hidden');
}

function clearFileSelection() {
  selectedFile = null;
  document.getElementById('file-input').value = '';
  document.getElementById('file-preview').classList.add('hidden');
}

// ── Input helpers ──────────────────────────────────────────────────────────

function autoResize(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 120) + 'px';
}

function clearInput() {
  const el = document.getElementById('msg-input');
  el.value = '';
  el.style.height = 'auto';
}

function getInputValue() {
  return document.getElementById('msg-input').value.trim();
}

// ── Lightbox ───────────────────────────────────────────────────────────────

function openLightbox(src) {
  document.getElementById('lightbox-img').src = src;
  document.getElementById('lightbox').classList.remove('hidden');
}

function closeLightbox() {
  document.getElementById('lightbox').classList.add('hidden');
}

// ── Scroll ─────────────────────────────────────────────────────────────────

function scrollToBottom() {
  const c = document.getElementById('messages-container');
  c.scrollTop = c.scrollHeight;
}

function getScrollTop() {
  return document.getElementById('messages-container').scrollTop;
}

function restoreScrollPosition(prevHeight) {
  const c = document.getElementById('messages-container');
  c.scrollTop = c.scrollHeight - prevHeight;
}

function getScrollHeight() {
  return document.getElementById('messages-container').scrollHeight;
}

// ── Utilities ──────────────────────────────────────────────────────────────

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDateLabel(dateStr) {
  const d = new Date(dateStr);
  const today = new Date();
  const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
}

function filenameFromUrl(url) {
  return url.split('/').pop().split('?')[0] || 'file';
}
