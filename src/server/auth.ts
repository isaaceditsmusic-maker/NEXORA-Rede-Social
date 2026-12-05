import { Request, Response, NextFunction } from 'express';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, DecodedIdToken } from 'firebase-admin/auth';
import crypto from 'crypto';
import firebaseConfig from '../../firebase-applet-config.json';

if (!getApps().length) {
  initializeApp({
    projectId: firebaseConfig.projectId,
  });
}

export const adminAuth = getAuth(getApp());

export interface AuthenticatedRequest extends Request {
  user?: DecodedIdToken;
  sessionId?: string;
}

export interface ActiveSession {
  sessionId: string;
  uid: string;
  email: string;
  userAgent: string;
  ip: string;
  createdAt: string;
  lastSeenAt: string;
  revoked: boolean;
}

const sessionStore = new Map<string, ActiveSession>();

export function recordSession(uid: string, email: string, userAgent: string, ip: string, existingSessionId?: string): ActiveSession {
  const sid = existingSessionId && sessionStore.has(existingSessionId)
    ? existingSessionId
    : crypto.randomUUID();
  const prev = sessionStore.get(sid);
  const now = new Date().toISOString();
  const session: ActiveSession = {
    sessionId: sid,
    uid,
    email,
    userAgent: userAgent.slice(0, 180),
    ip: ip.slice(0, 64),
    createdAt: prev?.createdAt || now,
    lastSeenAt: now,
    revoked: prev?.revoked || false,
  };
  sessionStore.set(sid, session);
  return session;
}

export function listUserSessions(uid: string): ActiveSession[] {
  return Array.from(sessionStore.values())
    .filter((s) => s.uid === uid && !s.revoked)
    .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));
}

export function revokeUserSession(uid: string, sessionId: string): boolean {
  const session = sessionStore.get(sessionId);
  if (!session || session.uid !== uid) {
    return false;
  }
  session.revoked = true;
  sessionStore.set(sessionId, session);
  return true;
}

export async function verifyIdTokenString(token: string): Promise<DecodedIdToken> {
  return adminAuth.verifyIdToken(token);
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Empty token.' });
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const clientSessionId = typeof req.headers['x-nexora-session'] === 'string'
      ? req.headers['x-nexora-session']
      : undefined;

    if (clientSessionId && sessionStore.get(clientSessionId)?.revoked) {
      return res.status(401).json({ error: 'Session has been revoked. Please sign in again.' });
    }

    const session = recordSession(
      decoded.uid,
      decoded.email || '',
      req.headers['user-agent'] || 'Unknown client',
      req.ip || 'unknown',
      clientSessionId
    );
    req.user = decoded;
    req.sessionId = session.sessionId;
    next();
  } catch (err) {
    console.error('Token verification failed:', err);
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}
