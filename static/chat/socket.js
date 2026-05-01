/**
 * socket.js — WebSocket connection manager.
 * Handles connect, disconnect, send, and incoming event routing.
 */

const WS_BASE = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;

let socket = null;
let currentRoomId = null;
let reconnectTimer = null;
let reconnectAttempts = 0;
const MAX_RECONNECT = 5;

// ── Connect ────────────────────────────────────────────────────────────────

function connectSocket(roomId) {
  // Close existing connection cleanly
  if (socket) {
    socket.onclose = null; // prevent auto-reconnect for old socket
    socket.close();
    socket = null;
  }

  clearTimeout(reconnectTimer);
  reconnectAttempts = 0;
  currentRoomId = roomId;

  _openSocket(roomId);
}

function _openSocket(roomId) {
  const token = getAccessToken();
  if (!token) return;

  setWsDot('connecting');

  socket = new WebSocket(`${WS_BASE}/ws/chat/${roomId}/?token=${token}`);

  socket.onopen = () => {
    reconnectAttempts = 0;
    setWsDot('connected');
  };

  socket.onmessage = (event) => {
    const data = JSON.parse(event.data);
    handleSocketEvent(data);
  };

  socket.onclose = (event) => {
    setWsDot('disconnected');

    // Don't reconnect if we closed intentionally (e.g. room switch)
    if (event.wasClean || currentRoomId !== roomId) return;

    if (reconnectAttempts < MAX_RECONNECT) {
      reconnectAttempts++;
      const delay = Math.min(1000 * reconnectAttempts, 8000);
      reconnectTimer = setTimeout(() => _openSocket(roomId), delay);
    } else {
      showToast('Connection lost. Please refresh.', 'error');
    }
  };

  socket.onerror = () => {
    // onclose will fire after this and handle reconnect
  };
}

function disconnectSocket() {
  currentRoomId = null;
  clearTimeout(reconnectTimer);
  if (socket) {
    socket.onclose = null;
    socket.close();
    socket = null;
  }
  setWsDot('disconnected');
}

// ── Send ───────────────────────────────────────────────────────────────────

function socketSend(payload) {
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(payload));
    return true;
  }
  return false;
}

function sendTextMessage(content) {
  return socketSend({ message: content, message_type: 'text' });
}

// ── Incoming event router ─────────────────────────────────────────────────

function handleSocketEvent(data) {
  switch (data.type) {
    case 'chat_message':
      onChatMessage(data);
      break;
    case 'messages_read':
      onMessagesRead(data);
      break;
    default:
      console.warn('[socket] Unknown event type:', data.type);
  }
}

// These are set by app.js after the module loads
let onChatMessage = () => {};
let onMessagesRead = () => {};

function setSocketHandlers(handlers) {
  if (handlers.onChatMessage) onChatMessage = handlers.onChatMessage;
  if (handlers.onMessagesRead) onMessagesRead = handlers.onMessagesRead;
}
