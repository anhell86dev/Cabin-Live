import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

export interface PendingStateEntry {
  nonceHash: string;
  codeVerifier: string;
  roomId?: string;
  expiresAt: number;
}

export interface SpotifyTokenSession {
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAt: number;
  sessionExpiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __oauthPendingStates?: Map<string, PendingStateEntry>;
  __oauthSessions?: Map<string, SpotifyTokenSession>;
  __roomSpotifySessions?: Map<string, string>;
};

const pendingStates = (globalStore.__oauthPendingStates ??= new Map());
const sessions = (globalStore.__oauthSessions ??= new Map());
const roomSpotifySessions = (globalStore.__roomSpotifySessions ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export function getAppUrl(): string {
  const raw = process.env['APP_URL']?.trim();
  if (raw && raw !== 'MY_APP_URL') {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return raw.replace(/\/+$/, '');
      }
    } catch {
      // Fallback below
    }
  }
  return 'http://localhost:3000';
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(
  originHeader: string | undefined,
  forwardedHost?: string,
): boolean {
  if (!originHeader) return false;
  const rawAppUrl = process.env['APP_URL']?.trim();
  if (rawAppUrl && rawAppUrl !== 'MY_APP_URL') {
    try {
      if (originHeader === new URL(rawAppUrl).origin) return true;
    } catch {
      // Ignore invalid APP_URL
    }
  }
  if (forwardedHost) {
    if (
      originHeader === `https://${forwardedHost}` ||
      originHeader === `http://${forwardedHost}`
    ) {
      return true;
    }
  }
  return originHeader === getExpectedOrigin();
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function createPkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier, 'utf8').digest('base64url');
  return { codeVerifier, codeChallenge };
}

export function createOAuthState(roomId?: string): {
  state: string;
  nonce: string;
  codeChallenge: string;
} {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const { codeVerifier, codeChallenge } = createPkcePair();

  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    roomId,
    expiresAt: now + STATE_TTL_MS,
  });

  return { state, nonce, codeChallenge };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): PendingStateEntry | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return null;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const valid =
    expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
  return valid ? entry : null;
}

export function saveSpotifySession(
  sessionId: string,
  tokenData: {
    accessToken: string;
    refreshToken?: string;
    expiresInSeconds?: number;
  },
  roomId?: string,
): void {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.sessionExpiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }

  const expiresInMs = Math.max(60, tokenData.expiresInSeconds ?? 3600) * 1000;
  sessions.set(sessionId, {
    accessToken: tokenData.accessToken,
    refreshToken: tokenData.refreshToken,
    tokenExpiresAt: now + expiresInMs - 60_000,
    sessionExpiresAt: now + SESSION_TTL_MS,
  });

  if (roomId) {
    roomSpotifySessions.set(roomId.trim().toUpperCase(), sessionId);
  }
}

export function getSpotifySession(
  sessionId: string | undefined,
  roomId?: string,
): { sessionId: string; session: SpotifyTokenSession } | null {
  const candidates: string[] = [];
  if (sessionId) candidates.push(sessionId);
  if (roomId) {
    const linkedSid = roomSpotifySessions.get(roomId.trim().toUpperCase());
    if (linkedSid && !candidates.includes(linkedSid)) {
      candidates.push(linkedSid);
    }
  }

  const now = Date.now();
  for (const sid of candidates) {
    const entry = sessions.get(sid);
    if (!entry) continue;
    if (entry.sessionExpiresAt <= now) {
      sessions.delete(sid);
      continue;
    }
    return { sessionId: sid, session: entry };
  }
  return null;
}

export function deleteSpotifySession(sessionId: string | undefined, roomId?: string): void {
  if (sessionId) {
    sessions.delete(sessionId);
    for (const [rId, linkedSid] of roomSpotifySessions.entries()) {
      if (linkedSid === sessionId) roomSpotifySessions.delete(rId);
    }
  }
  if (roomId) {
    const cleanRoom = roomId.trim().toUpperCase();
    const linkedSid = roomSpotifySessions.get(cleanRoom);
    if (linkedSid) {
      roomSpotifySessions.delete(cleanRoom);
      sessions.delete(linkedSid);
    }
  }
}

export function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Error de autenticación con Spotify' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Spotify conectado correctamente. Esta ventana se cerrará automáticamente.'
    : 'No se pudo conectar Spotify. Puedes cerrar esta ventana e intentar de nuevo.';

  return `<!doctype html>
<html lang="es">
  <head><meta charset="utf-8" /><title>Spotify OAuth</title></head>
  <body style="background:#05070A;color:#F8FAFC;font-family:system-ui,sans-serif;padding:24px;text-align:center;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
