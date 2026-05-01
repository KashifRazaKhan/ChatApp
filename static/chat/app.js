/**
 * app.js — Main application logic.
 * Ties together api.js, socket.js, and ui.js.
 */

// ── Global state ───────────────────────────────────────────────────────────

window.currentUsername = null;   // set after login
window.currentUserId   = null;
window.currentRoomId   = null;

let allRooms    = [];
let currentPage = 1;
let hasNextPage = false;

// ── Boot ───────────────────────────────────────────────────────────────────

(function init() {
  // Register socket event handlers
  setSocketHandlers({
    onChatMessage: handleIncomingMessage,
    onMessagesRead: handleMessagesRead,
  });

  // If tokens exist, try to go straight to app
  if (getAccessToken()) {
    tryAutoLogin();
  } else {
    showAuthScreen();
  }
})();

async function tryAutoLogin() {
  try {
    const users = await apiGetUsers();  // will 401 if token expired
    // Token is valid — get our own user info
    // We use the fact that /api/users/ requires auth; if it passes we're in
    await bootApp();
  } catch (_) {
    showAuthScreen();
  }
}

async function bootApp() {
  try {
    const users = await apiGetUsers();
    // Match by stored username if available
    const stored = localStorage.getItem('username');
    const me = users.find(u => u.username === stored) || users[0];

    if (!me) throw new Error('Could not identify current user');

    window.currentUsername = me.username;
    window.currentUserId   = me.id;
    localStorage.setItem('username', me.username);

    renderMe(me);
    showApp();
    await loadRooms();
  } catch (e) {
    showAuthScreen();
    showToast(e.message, 'error');
  }
}

// ── Auth ───────────────────────────────────────────────────────────────────

async function handleLogin() {
  const username = document.getElementById('login-username').value.trim();
  const password  = document.getElementById('login-password').value;
  if (!username || !password) { setAuthError('Please fill in all fields.'); return; }

  setAuthLoading('login-btn', true);
  setAuthError('');

  try {
    await apiLogin(username, password);
    localStorage.setItem('username', username);
    window.currentUsername = username;
    await bootApp();
  } catch (e) {
    setAuthError(e.message);
    setAuthLoading('login-btn', false);
  }
}

async function handleSignup() {
  const username   = document.getElementById('signup-username').value.trim();
  const password   = document.getElementById('signup-password').value;
  const first_name = document.getElementById('signup-firstname').value.trim();
  const last_name  = document.getElementById('signup-lastname').value.trim();
  const email      = document.getElementById('signup-email').value.trim();
  const avatar     = document.getElementById('signup-avatar').files[0] || null;

  if (!username || !password) { setAuthError('Username and password required.'); return; }

  setAuthLoading('signup-btn', true);
  setAuthError('');

  try {
    await apiSignup(username, password, email, first_name, last_name, avatar);
    await apiLogin(username, password);
    localStorage.setItem('username', username);
    window.currentUsername = username;
    await bootApp();
  } catch (e) {
    setAuthError(e.message);
    setAuthLoading('signup-btn', false);
  }
}

function logout() {
  disconnectSocket();
  clearTokens();
  localStorage.removeItem('username');
  window.currentUsername = null;
  window.currentUserId   = null;
  window.currentRoomId   = null;
  allRooms = [];
  showChatPlaceholder();
  showAuthScreen();
}

// ── Rooms ──────────────────────────────────────────────────────────────────

async function loadRooms() {
  try {
    allRooms = await apiGetRooms();
    renderRoomList(allRooms, window.currentUserId, window.currentRoomId);
  } catch (e) {
    showToast('Failed to load rooms', 'error');
  }
}

async function selectRoom(roomId) {
  if (window.currentRoomId === roomId) return;

  window.currentRoomId = roomId;
  currentPage = 1;
  hasNextPage = false;

  const room = allRooms.find(r => r.id === roomId);
  if (!room) return;

  setActiveRoom(roomId);
  showChatMain(room);
  connectSocket(roomId);

  await fetchAndRenderMessages(roomId, 1, false);
}

// ── Messages ───────────────────────────────────────────────────────────────

async function fetchAndRenderMessages(roomId, page, prepend) {
  try {
    showLoadMoreBtn(false);
    const data = await apiGetMessages(roomId, page);
    console.log("Got messages:", data);

    // results come newest-last from the server; for prepend (older pages) we
    // want them in chronological order too
    const messages = data || [];
    console.log("Calling renderMessages with:", messages);

    renderMessages(messages, window.currentUsername, prepend);
    hasNextPage = !!data.next;
    showLoadMoreBtn(hasNextPage);
  } catch (e) {
    showToast('Failed to load messages', 'error');
  }
}

async function loadMoreMessages() {
  if (!hasNextPage || !window.currentRoomId) return;

  const prevHeight = getScrollHeight();
  currentPage++;

  await fetchAndRenderMessages(window.currentRoomId, currentPage, true);
  restoreScrollPosition(prevHeight);
}

// ── Send ───────────────────────────────────────────────────────────────────

async function sendMessage() {
  // File takes priority over text
  if (selectedFile) {
    await sendFileMessage();
    return;
  }

  const content = getInputValue();
  if (!content || !window.currentRoomId) return;

  const sent = sendTextMessage(content);
  if (!sent) {
    showToast('Not connected. Reconnecting…', 'error');
    return;
  }

  clearInput();
}

async function sendFileMessage() {
  if (!selectedFile || !window.currentRoomId) return;

  try {
    const msg = await apiSendFile(window.currentRoomId, selectedFile);
    // The file message comes back from REST; render it locally
    if (msg) appendMessage(msg, window.currentUsername);
    updateRoomLastMessage(window.currentRoomId, selectedFile.type.startsWith('image/') ? '📷 Image' : '📄 File');
    clearFileSelection();
  } catch (e) {
    showToast('Failed to send file: ' + e.message, 'error');
  }
}

function handleInputKeydown(event) {
  // Send on Enter (not Shift+Enter)
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    sendMessage();
  }
}

// ── Incoming socket events ─────────────────────────────────────────────────

function handleIncomingMessage(data) {
  // Only render if this is for the active room
  if (+data.room_id !== window.currentRoomId) return;


  // Build a message object compatible with renderMessages
  const msg = {
    id:           data.id,
    sender:       data.user,
    room:         window.currentRoomId,
    content:      data.message,
    message_type: data.message_type,
    file:         data.file,
    created_at:   data.created_at,
  };

  appendMessage(msg, window.currentUsername);
  updateRoomLastMessage(window.currentRoomId, data.message || (data.message_type !== 'text' ? '📎 Attachment' : ''));
}

function handleMessagesRead(data) {
  const ids = data.message_ids || [];
  ids.forEach(id => markMessageRead(id));
}

// ── New Room Modal ─────────────────────────────────────────────────────────

async function createRoom() {
  const checkedInputs = [...document.querySelectorAll('input[name="room-member"]:checked')];
  const memberIds = checkedInputs.map(i => parseInt(i.value));

  if (!memberIds.length) {
    showToast('Select at least one member.', 'error');
    return;
  }

  // Always include self
  if (!memberIds.includes(window.currentUserId)) {
    memberIds.push(window.currentUserId);
  }

  const payload = {
    room_type: selectedRoomType,
    members: memberIds,
  };

  if (selectedRoomType === 'group') {
    const name = document.getElementById('new-room-name').value.trim();
    if (name) payload.name = name;
  }

  try {
    const room = await apiCreateRoom(payload);
    closeNewRoomModal();
    allRooms.unshift(room);
    renderRoomList(allRooms, window.currentUserId, window.currentRoomId);
    selectRoom(room.id);
    showToast('Room created!', 'success');
  } catch (e) {
    showToast('Failed to create room: ' + e.message, 'error');
  }
}
