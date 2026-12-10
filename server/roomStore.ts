import crypto from 'node:crypto';
import type { TripState } from '../src/types.ts';

const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ROOMS = 500;

export interface RoomRecord {
  driverKey: string;
  state: TripState;
}

const globalRoomStore = globalThis as typeof globalThis & {
  __cabinRooms?: Map<string, RoomRecord>;
};

const rooms = (globalRoomStore.__cabinRooms ??= new Map());

function createRoomCode(): string {
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `TP-${suffix}`;
}

export function createRoom(initial?: Partial<TripState>): RoomRecord {
  const now = Date.now();
  for (const [id, rec] of rooms.entries()) {
    if (now - rec.state.updatedAt > ROOM_TTL_MS) {
      rooms.delete(id);
    }
  }
  while (rooms.size >= MAX_ROOMS) {
    const oldest = rooms.keys().next().value;
    if (!oldest) break;
    rooms.delete(oldest);
  }

  const requestedId =
    typeof initial?.roomId === 'string' ? initial.roomId.trim().toUpperCase() : '';
  let roomId =
    /^TP-[A-Z0-9]{4,12}$/.test(requestedId) && !rooms.has(requestedId)
      ? requestedId
      : createRoomCode();
  while (rooms.has(roomId)) {
    roomId = createRoomCode();
  }

  const driverKey = crypto.randomBytes(24).toString('hex');
  const state: TripState = {
    roomId,
    driverName: initial?.driverName || 'Carlos García',
    driverPhone: initial?.driverPhone || '+502 4141 4732',
    vehicleLabel: initial?.vehicleLabel || 'SUV Ejecutiva',
    spotifyJamUrl: initial?.spotifyJamUrl || '',
    spotifyJamTitle: initial?.spotifyJamTitle || 'Spotify Jam a bordo',
    passengerName: initial?.passengerName || '',
    status: initial?.status || 'waiting',
    originLabel: initial?.originLabel || '',
    destinationLabel: initial?.destinationLabel || '',
    destinationCoords: initial?.destinationCoords || null,
    gps: initial?.gps || null,
    routeGeometry: initial?.routeGeometry || [],
    routeDistanceMeters: initial?.routeDistanceMeters ?? null,
    routeDurationSeconds: initial?.routeDurationSeconds ?? null,
    nextStep: initial?.nextStep || null,
    wazeAlert: initial?.wazeAlert || null,
    driverConnected: false,
    updatedAt: now,
  };

  const record: RoomRecord = {
    driverKey,
    state,
  };
  rooms.set(roomId, record);
  return record;
}

export function getRoom(roomId: string | undefined): RoomRecord | null {
  if (!roomId) return null;
  const cleanId = roomId.trim().toUpperCase();
  const record = rooms.get(cleanId);
  if (!record) return null;
  if (Date.now() - record.state.updatedAt > ROOM_TTL_MS) {
    rooms.delete(cleanId);
    return null;
  }
  return record;
}

export function verifyDriverKey(record: RoomRecord, providedKey: string | undefined): boolean {
  if (!providedKey) return false;
  const expected = Buffer.from(record.driverKey, 'utf8');
  const actual = Buffer.from(providedKey, 'utf8');
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

export function updateRoomState(
  record: RoomRecord,
  patch: Partial<TripState>,
): TripState {
  const next: TripState = {
    ...record.state,
    ...patch,
    roomId: record.state.roomId,
    updatedAt: Date.now(),
  };
  record.state = next;
  return next;
}
