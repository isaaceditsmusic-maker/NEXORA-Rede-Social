import { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { verifyIdTokenString } from './auth.ts';

interface ClientMeta {
  ws: WebSocket;
  uid: string;
  displayName: string;
  rooms: Set<string>;
}

const clientsBySocket = new Map<WebSocket, ClientMeta>();
const socketsByUid = new Map<string, Set<WebSocket>>();
const roomMembers = new Map<string, Set<WebSocket>>();

function broadcastPresence() {
  const onlineUserIds = Array.from(socketsByUid.keys());
  const payload = JSON.stringify({ type: 'presence:update', onlineUserIds });
  for (const client of clientsBySocket.values()) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  }
}

function broadcastRoom(roomId: string, payload: unknown, excludeSocket?: WebSocket) {
  const members = roomMembers.get(roomId);
  if (!members) return;
  const serialized = JSON.stringify(payload);
  for (const sock of members) {
    if (sock !== excludeSocket && sock.readyState === WebSocket.OPEN) {
      sock.send(serialized);
    }
  }
}

function sendToUser(targetUid: string, payload: unknown) {
  const sockets = socketsByUid.get(targetUid);
  if (!sockets) return false;
  const serialized = JSON.stringify(payload);
  let delivered = false;
  for (const sock of sockets) {
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(serialized);
      delivered = true;
    }
  }
  return delivered;
}

export function attachRealtimeServer(httpServer: HttpServer) {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws) => {
    let authenticated = false;

    const authTimeout = setTimeout(() => {
      if (!authenticated && ws.readyState === WebSocket.OPEN) {
        ws.close(4001, 'Authentication timeout');
      }
    }, 10000);

    ws.on('message', async (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.type === 'auth') {
        const token = typeof msg.token === 'string' ? msg.token : '';
        try {
          const decoded = await verifyIdTokenString(token);
          authenticated = true;
          clearTimeout(authTimeout);
          const meta: ClientMeta = {
            ws,
            uid: decoded.uid,
            displayName: typeof msg.displayName === 'string' ? msg.displayName.slice(0, 80) : (decoded.name || decoded.email || 'User'),
            rooms: new Set(),
          };
          clientsBySocket.set(ws, meta);
          if (!socketsByUid.has(decoded.uid)) {
            socketsByUid.set(decoded.uid, new Set());
          }
          socketsByUid.get(decoded.uid)!.add(ws);
          ws.send(JSON.stringify({ type: 'auth:ok', uid: decoded.uid }));
          broadcastPresence();
        } catch {
          ws.close(4003, 'Invalid token');
        }
        return;
      }

      const client = clientsBySocket.get(ws);
      if (!client) return;

      switch (msg.type) {
        case 'room:join': {
          const roomId = typeof msg.roomId === 'string' ? msg.roomId.slice(0, 140) : '';
          if (!roomId) return;
          client.rooms.add(roomId);
          if (!roomMembers.has(roomId)) {
            roomMembers.set(roomId, new Set());
          }
          roomMembers.get(roomId)!.add(ws);
          broadcastRoom(roomId, {
            type: 'room:stats',
            roomId,
            activeCount: roomMembers.get(roomId)!.size,
          });
          break;
        }
        case 'room:leave': {
          const roomId = typeof msg.roomId === 'string' ? msg.roomId.slice(0, 140) : '';
          if (!roomId) return;
          client.rooms.delete(roomId);
          roomMembers.get(roomId)?.delete(ws);
          broadcastRoom(roomId, {
            type: 'room:stats',
            roomId,
            activeCount: roomMembers.get(roomId)?.size || 0,
          });
          break;
        }
        case 'chat:message': {
          const roomId = typeof msg.roomId === 'string' ? msg.roomId : '';
          if (!roomId || !client.rooms.has(roomId)) return;
          broadcastRoom(roomId, {
            type: 'chat:message',
            roomId,
            senderId: client.uid,
            senderName: client.displayName,
            message: msg.message,
          }, ws);
          break;
        }
        case 'chat:typing': {
          const roomId = typeof msg.roomId === 'string' ? msg.roomId : '';
          if (!roomId || !client.rooms.has(roomId)) return;
          broadcastRoom(roomId, {
            type: 'chat:typing',
            roomId,
            uid: client.uid,
            displayName: client.displayName,
            isTyping: Boolean(msg.isTyping),
          }, ws);
          break;
        }
        case 'live:event': {
          const roomId = typeof msg.roomId === 'string' ? msg.roomId : '';
          if (!roomId || !client.rooms.has(roomId)) return;
          broadcastRoom(roomId, {
            type: 'live:event',
            roomId,
            senderId: client.uid,
            senderName: client.displayName,
            eventType: msg.eventType,
            text: typeof msg.text === 'string' ? msg.text.slice(0, 300) : '',
          });
          break;
        }
        case 'webrtc:signal': {
          const targetUid = typeof msg.targetUid === 'string' ? msg.targetUid : '';
          if (!targetUid) return;
          const delivered = sendToUser(targetUid, {
            type: 'webrtc:signal',
            fromUid: client.uid,
            fromName: client.displayName,
            signalType: msg.signalType,
            callMode: msg.callMode,
            payload: msg.payload,
          });
          if (!delivered && msg.signalType === 'call-request') {
            ws.send(JSON.stringify({ type: 'webrtc:unavailable', targetUid }));
          }
          break;
        }
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      const client = clientsBySocket.get(ws);
      if (!client) return;
      clientsBySocket.delete(ws);

      for (const roomId of client.rooms) {
        const members = roomMembers.get(roomId);
        if (members) {
          members.delete(ws);
          broadcastRoom(roomId, {
            type: 'room:stats',
            roomId,
            activeCount: members.size,
          });
          if (members.size === 0) {
            roomMembers.delete(roomId);
          }
        }
      }

      const userSockets = socketsByUid.get(client.uid);
      if (userSockets) {
        userSockets.delete(ws);
        if (userSockets.size === 0) {
          socketsByUid.delete(client.uid);
        }
      }
      broadcastPresence();
    });
  });

  return wss;
}
