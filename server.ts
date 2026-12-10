import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';
import {
  createRoom,
  getRoom,
  updateRoomState,
  verifyDriverKey,
  type RoomRecord,
} from './server/roomStore.ts';
import type {
  GeocodePlace,
  RouteStep,
  TripStatus,
  WsClientMessage,
  WsServerMessage,
} from './src/types.ts';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '100kb' }));

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isSameHostOrigin(req: express.Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // Non-browser clients without Origin header
  const appUrl = process.env['APP_URL']?.trim();
  if (appUrl) {
    try {
      if (origin === new URL(appUrl).origin) return true;
    } catch {
      // Ignore invalid APP_URL
    }
  }
  const forwardedHost =
    typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host']
      : req.headers.host;
  if (!forwardedHost) return false;
  return origin === `https://${forwardedHost}` || origin === `http://${forwardedHost}`;
}

// Track WebSocket clients per room
interface RoomSocketMeta {
  ws: WebSocket;
  roomId: string;
  role: 'driver' | 'passenger';
}

const roomSockets = new Map<string, Set<RoomSocketMeta>>();

function broadcastRoomState(room: RoomRecord): void {
  const clients = roomSockets.get(room.state.roomId);
  if (!clients || clients.size === 0) return;
  const payload: WsServerMessage = { type: 'room:state', state: room.state };
  const serialized = JSON.stringify(payload);
  for (const client of clients) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(serialized);
    }
  }
}

function updateDriverConnectionFlag(roomId: string): void {
  const room = getRoom(roomId);
  if (!room) return;
  const clients = roomSockets.get(roomId);
  const hasDriver = Boolean(
    clients &&
      Array.from(clients).some((c) => c.role === 'driver' && c.ws.readyState === WebSocket.OPEN),
  );
  if (room.state.driverConnected !== hasDriver) {
    updateRoomState(room, { driverConnected: hasDriver });
    broadcastRoomState(room);
  }
}

function formatManeuverSpanish(type?: string, modifier?: string, road?: string): string {
  const street = road ? ` hacia ${road}` : '';
  switch (type) {
    case 'depart':
      return `Inicia ruta${street}`;
    case 'arrive':
      return `Llegando a tu destino${street}`;
    case 'turn':
    case 'new name':
    case 'end of road':
      if (modifier?.includes('left')) return `Gira a la izquierda${street}`;
      if (modifier?.includes('right')) return `Gira a la derecha${street}`;
      if (modifier === 'uturn') return `Retorno en U${street}`;
      return `Continúa${street}`;
    case 'merge':
      return `Incorpórate${street}`;
    case 'fork':
      if (modifier?.includes('left')) return `Toma la bifurcación izquierda${street}`;
      if (modifier?.includes('right')) return `Toma la bifurcación derecha${street}`;
      return `Sigue por la bifurcación${street}`;
    case 'roundabout':
    case 'rotary':
      return `En la rotonda, sal${street}`;
    default:
      return road ? `Continúa por ${road}` : 'Sigue por la ruta';
  }
}

// ---------------------------------------------------------------------------
// 1. Rooms, Geocoding, OSRM Routing & Phone Auto-Sync Webhook
// ---------------------------------------------------------------------------

app.post('/api/rooms', (req, res) => {
  if (!isSameHostOrigin(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const body =
    (req.body as Partial<{ roomId: string; driverName: string; driverPhone: string }> | undefined) ||
    {};
  const requestedRoomId =
    typeof body.roomId === 'string' && /^TP-[A-Z0-9]{4,12}$/i.test(body.roomId.trim())
      ? body.roomId.trim().toUpperCase()
      : undefined;
  const record = createRoom({
    roomId: requestedRoomId,
    driverName:
      typeof body.driverName === 'string' && body.driverName.trim()
        ? body.driverName.trim().slice(0, 60)
        : undefined,
    driverPhone:
      typeof body.driverPhone === 'string' && body.driverPhone.trim()
        ? body.driverPhone.trim().slice(0, 30)
        : undefined,
  });
  res.json({
    roomId: record.state.roomId,
    driverKey: record.driverKey,
    state: record.state,
  });
});

app.get('/api/rooms/:roomId', (req, res) => {
  const room = getRoom(req.params['roomId']);
  if (!room) {
    res.status(404).json({ error: 'Sala no encontrada' });
    return;
  }
  res.json({ state: room.state });
});

function cleanExtractedSegment(raw: string): string {
  return raw
    .split(/[•·|\n]/)[0]
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const GENERIC_UBER_TITLES =
  /^(uber|uber driver|conectado|en línea|desconectado|buscando|viaje|nuevo viaje|solicitud|ganancias|tu tarifa|viaje en curso|estás conectado)/i;

async function geocodeAndComputeRoute(room: RoomRecord, destinationQuery: string): Promise<void> {
  try {
    const geoUrl = `https://nominatim.openstreetmap.org/search?${new URLSearchParams({
      format: 'json',
      limit: '1',
      q: destinationQuery,
    }).toString()}`;
    const geoResp = await fetch(geoUrl, {
      headers: {
        'User-Agent': 'TrasladosPrivadosCabin/1.0',
        'Accept-Language': 'es,en',
      },
    });
    if (!geoResp.ok) return;
    const places = (await geoResp.json()) as Array<{ lat?: string; lon?: string }>;
    const first = places[0];
    if (!first?.lat || !first?.lon) return;

    const toLat = Number(first.lat);
    const toLng = Number(first.lon);
    if (!Number.isFinite(toLat) || !Number.isFinite(toLng)) return;

    const destCoords = { lat: toLat, lng: toLng };
    const patch: Partial<RoomRecord['state']> = { destinationCoords: destCoords };

    const from = room.state.gps;
    if (from) {
      const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${toLng},${toLat}?overview=full&geometries=geojson&steps=true`;
      const routeResp = await fetch(osrmUrl, {
        headers: { 'User-Agent': 'TrasladosPrivadosCabin/1.0' },
      });
      if (routeResp.ok) {
        const routeData = (await routeResp.json()) as {
          routes?: Array<{
            distance?: number;
            duration?: number;
            geometry?: { coordinates?: Array<[number, number]> };
            legs?: Array<{
              steps?: Array<{
                distance?: number;
                duration?: number;
                name?: string;
                maneuver?: { type?: string; modifier?: string; location?: [number, number] };
              }>;
            }>;
          }>;
        };
        const r = routeData.routes?.[0];
        if (r?.geometry?.coordinates) {
          patch.routeGeometry = r.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
          if (typeof r.distance === 'number') patch.routeDistanceMeters = Math.round(r.distance);
          if (typeof r.duration === 'number') patch.routeDurationSeconds = Math.round(r.duration);
          const step = r.legs?.[0]?.steps?.[1] || r.legs?.[0]?.steps?.[0];
          if (step) {
            patch.nextStep = {
              instruction: formatManeuverSpanish(
                step.maneuver?.type,
                step.maneuver?.modifier,
                step.name,
              ),
              roadName: step.name || 'Ruta principal',
              distanceMeters: Math.round(step.distance || 0),
              durationSeconds: Math.round(step.duration || 0),
              maneuverType: step.maneuver?.type || 'turn',
              maneuverModifier: step.maneuver?.modifier,
              location: step.maneuver?.location
                ? [step.maneuver.location[1], step.maneuver.location[0]]
                : [from.lat, from.lng],
            };
          }
        }
      }
    }

    updateRoomState(room, patch);
    broadcastRoomState(room);
  } catch {
    // Non-fatal background geocoding error
  }
}

// Webhook endpoint for Android Tasker + AutoNotification / MacroDroid / iOS Shortcuts
app.post('/api/rooms/:roomId/webhook', (req, res) => {
  const room = getRoom(req.params['roomId']);
  if (!room) {
    res.status(404).json({ error: 'Sala no encontrada' });
    return;
  }

  const headerKey =
    typeof req.headers['x-driver-key'] === 'string' ? req.headers['x-driver-key'] : undefined;
  const body = (req.body as Record<string, unknown> | undefined) || {};
  const bodyKey = typeof body['driverKey'] === 'string' ? body['driverKey'] : undefined;

  if (!verifyDriverKey(room, headerKey || bodyKey)) {
    res.status(403).json({ error: 'x-driver-key inválido' });
    return;
  }

  const patch: Partial<RoomRecord['state']> = {};

  // Explicit structured fields
  if (typeof body['passengerName'] === 'string') {
    patch.passengerName = body['passengerName'].trim().slice(0, 60);
  }
  if (typeof body['origin'] === 'string') {
    patch.originLabel = body['origin'].trim().slice(0, 140);
  }
  if (typeof body['destination'] === 'string') {
    patch.destinationLabel = body['destination'].trim().slice(0, 140);
  }
  if (
    typeof body['spotifyJamUrl'] === 'string' &&
    isSafeHttpUrl(body['spotifyJamUrl'].trim())
  ) {
    patch.spotifyJamUrl = body['spotifyJamUrl'].trim().slice(0, 250);
  }
  if (typeof body['spotifyJamTitle'] === 'string') {
    patch.spotifyJamTitle = body['spotifyJamTitle'].trim().slice(0, 80);
  }
  if (
    typeof body['status'] === 'string' &&
    ['waiting', 'pickup', 'in_progress', 'arrived'].includes(body['status'])
  ) {
    patch.status = body['status'] as TripStatus;
  }
  if (
    typeof body['etaMinutes'] === 'number' &&
    Number.isFinite(body['etaMinutes']) &&
    body['etaMinutes'] >= 0
  ) {
    patch.routeDurationSeconds = Math.round(body['etaMinutes'] * 60);
  }
  if (
    typeof body['distanceKm'] === 'number' &&
    Number.isFinite(body['distanceKm']) &&
    body['distanceKm'] >= 0
  ) {
    patch.routeDistanceMeters = Math.round(body['distanceKm'] * 1000);
  }
  if (typeof body['nextTurn'] === 'string' && body['nextTurn'].trim()) {
    patch.nextStep = {
      instruction: body['nextTurn'].trim().slice(0, 120),
      roadName: '',
      distanceMeters:
        typeof body['nextTurnMeters'] === 'number' ? Math.max(0, body['nextTurnMeters']) : 300,
      durationSeconds: 30,
      maneuverType: 'turn',
      location: room.state.gps ? [room.state.gps.lat, room.state.gps.lng] : [14.6349, -90.5069],
    };
  }
  if (
    typeof body['lat'] === 'number' &&
    typeof body['lng'] === 'number' &&
    body['lat'] >= -90 &&
    body['lat'] <= 90 &&
    body['lng'] >= -180 &&
    body['lng'] <= 180
  ) {
    patch.gps = {
      lat: body['lat'],
      lng: body['lng'],
      speedKmh:
        typeof body['speedKmh'] === 'number' &&
        Number.isFinite(body['speedKmh']) &&
        body['speedKmh'] >= 0
          ? Math.round(body['speedKmh'])
          : room.state.gps?.speedKmh ?? 0,
      heading:
        typeof body['heading'] === 'number' ? body['heading'] : room.state.gps?.heading ?? null,
      accuracy: null,
      updatedAt: Date.now(),
    };
  }

  // AutoNotification fields (%antitle, %antext, %antextbig, %ansubtext, %anapp) & clipboard
  const rawTitle = typeof body['title'] === 'string' ? body['title'].trim().slice(0, 160) : '';
  const rawText = typeof body['text'] === 'string' ? body['text'].trim().slice(0, 300) : '';
  const rawBigText =
    typeof body['bigText'] === 'string' ? body['bigText'].trim().slice(0, 500) : '';
  const rawSubText =
    typeof body['subText'] === 'string' ? body['subText'].trim().slice(0, 120) : '';
  const rawClipboard =
    typeof body['clipboard'] === 'string' ? body['clipboard'].trim().slice(0, 300) : '';
  const rawApp =
    typeof body['app'] === 'string'
      ? body['app'].trim().toLowerCase()
      : typeof body['source'] === 'string'
        ? body['source'].trim().toLowerCase()
        : '';

  if (typeof body['nowPlayingTitle'] === 'string' && body['nowPlayingTitle'].trim()) {
    patch.nowPlaying = {
      title: body['nowPlayingTitle'].trim().slice(0, 120),
      artist:
        typeof body['nowPlayingArtist'] === 'string' && body['nowPlayingArtist'].trim()
          ? body['nowPlayingArtist'].trim().slice(0, 120)
          : 'Spotify',
      updatedAt: Date.now(),
    };
  }

  const combinedText = [rawTitle, rawText, rawBigText, rawSubText, rawClipboard]
    .filter(Boolean)
    .join('\n');

  if (combinedText) {
    // Automatically extract Spotify Jam / invite URL if pasted or present
    if (!patch.spotifyJamUrl) {
      const jamUrlMatch = combinedText.match(
        /https:\/\/(?:spotify\.link|spotify\.app\.link|open\.spotify\.com)\/[^\s"'<>]+/i,
      );
      if (jamUrlMatch?.[0] && isSafeHttpUrl(jamUrlMatch[0])) {
        patch.spotifyJamUrl = jamUrlMatch[0].slice(0, 250);
      }
    }

    const isSpotify = rawApp.includes('spotify');
    const isUber =
      !isSpotify &&
      (rawApp.includes('uber') ||
        /uber|pasajero|recoger|recogiendo|dejar a|viaje con|dropoff|pickup|rider/i.test(combinedText));
    const isWaze =
      !isSpotify &&
      (rawApp.includes('waze') ||
        /waze|gira a la|rotonda|incorporate|continúa por|bifurcación/i.test(combinedText));

    if (isSpotify && (rawTitle || rawText)) {
      patch.nowPlaying = {
        title: (rawTitle || rawText).slice(0, 120),
        artist: (rawText && rawTitle ? rawText : rawSubText || 'Spotify').slice(0, 120),
        updatedAt: Date.now(),
      };
    }

    if (isUber) {
      // Extract Passenger Name
      if (!patch.passengerName) {
        const paxMatch = combinedText.match(
          /(?:pasajero|recoger a|recogiendo a|dejar a|viaje con|pickup for|dropoff for|rider)[:\s]+([^\n·•,]+)/i,
        );
        if (paxMatch?.[1]) {
          patch.passengerName = cleanExtractedSegment(paxMatch[1]).slice(0, 60);
        } else if (
          rawTitle &&
          !GENERIC_UBER_TITLES.test(rawTitle) &&
          !/\d/.test(rawTitle) &&
          rawTitle.split(/\s+/).length <= 4
        ) {
          patch.passengerName = cleanExtractedSegment(rawTitle).slice(0, 60);
        }
      }

      // Extract Origin
      if (!patch.originLabel) {
        const originMatch = combinedText.match(
          /(?:origen|recogida|desde|punto de partida|pickup at)[:\s]+([^\n]+)/i,
        );
        if (originMatch?.[1]) {
          patch.originLabel = cleanExtractedSegment(originMatch[1]).slice(0, 140);
        }
      }

      // Extract Destination
      if (!patch.destinationLabel) {
        const destMatch = combinedText.match(
          /(?:destino|hacia|dejar en|ir a|dropoff|to|→)[:\s]+([^\n]+)/i,
        );
        if (destMatch?.[1]) {
          patch.destinationLabel = cleanExtractedSegment(destMatch[1]).slice(0, 140);
        }
      }

      // Infer Trip Status from notification wording
      if (!patch.status) {
        if (/buscando viajes|en línea|estás conectado|online/i.test(combinedText)) {
          patch.status = 'waiting';
        } else if (/recoger|recogiendo|en camino al pasajero|llegando al punto/i.test(combinedText)) {
          patch.status = 'pickup';
        } else if (/finalizado|completado|viaje terminado|llegaste al destino/i.test(combinedText)) {
          patch.status = 'arrived';
        } else if (patch.passengerName || patch.destinationLabel || /en curso|hacia|dejar/i.test(combinedText)) {
          patch.status = 'in_progress';
        }
      }
    }

    // Extract ETA (hours + mins or mins) from either Uber Driver or Waze
    if (patch.routeDurationSeconds === undefined) {
      const hrMinMatch = combinedText.match(/(\d+)\s*h(?:oras?)?\s*(\d+)\s*min/i);
      const minMatch = combinedText.match(/(\d+)\s*min/i);
      if (hrMinMatch?.[1] && hrMinMatch?.[2]) {
        patch.routeDurationSeconds =
          (Number(hrMinMatch[1]) * 60 + Number(hrMinMatch[2])) * 60;
      } else if (minMatch?.[1]) {
        patch.routeDurationSeconds = Number(minMatch[1]) * 60;
      }
    }

    // Extract Distance (km or m)
    if (patch.routeDistanceMeters === undefined) {
      const kmMatch = combinedText.match(/(\d+(?:[.,]\d+)?)\s*km/i);
      if (kmMatch?.[1]) {
        patch.routeDistanceMeters = Math.round(
          Number(kmMatch[1].replace(',', '.')) * 1000,
        );
      }
    }

    // Extract Waze turn instruction
    if (isWaze && !patch.nextStep) {
      const turnLine = rawTitle || rawText || rawBigText;
      const distMatch = combinedText.match(/(\d+)\s*(m|km)\b/i);
      let distMeters = 300;
      if (distMatch?.[1]) {
        distMeters =
          distMatch[2].toLowerCase() === 'km'
            ? Math.round(Number(distMatch[1]) * 1000)
            : Number(distMatch[1]);
      }
      patch.nextStep = {
        instruction: cleanExtractedSegment(turnLine).slice(0, 120),
        roadName: 'Waze',
        distanceMeters: distMeters,
        durationSeconds: 30,
        maneuverType: /izquierda|left/i.test(turnLine)
          ? 'turn'
          : /derecha|right/i.test(turnLine)
            ? 'turn'
            : 'depart',
        maneuverModifier: /izquierda|left/i.test(turnLine)
          ? 'left'
          : /derecha|right/i.test(turnLine)
            ? 'right'
            : undefined,
        location: room.state.gps ? [room.state.gps.lat, room.state.gps.lng] : [14.6349, -90.5069],
      };
    }

    patch.lastAutoNotification = {
      app: rawApp || (isSpotify ? 'Spotify' : isUber ? 'Uber Driver' : isWaze ? 'Waze' : 'Notificación'),
      summary: cleanExtractedSegment(rawTitle || rawText || rawBigText || rawClipboard).slice(0, 100),
      receivedAt: Date.now(),
    };
  }

  const destChanged =
    Boolean(patch.destinationLabel) &&
    patch.destinationLabel !== room.state.destinationLabel;

  updateRoomState(room, patch);
  broadcastRoomState(room);

  if (destChanged && patch.destinationLabel) {
    void geocodeAndComputeRoute(room, patch.destinationLabel);
  }

  res.json({ ok: true, state: room.state });
});

app.get('/api/geocode', async (req, res) => {
  const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
  if (!q || q.length < 2 || q.length > 120) {
    res.json({ places: [] });
    return;
  }

  try {
    const url = `https://nominatim.openstreetmap.org/search?${new URLSearchParams({
      format: 'json',
      limit: '5',
      addressdetails: '1',
      q,
    }).toString()}`;
    const resp = await fetch(url, {
      headers: {
        'User-Agent': 'TrasladosPrivadosCabin/1.0',
        'Accept-Language': 'es,en',
      },
    });
    if (!resp.ok) {
      res.json({ places: [] });
      return;
    }
    const data = (await resp.json()) as Array<{
      display_name?: string;
      name?: string;
      lat?: string;
      lon?: string;
    }>;

    const places: GeocodePlace[] = data
      .map((item) => {
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || !item.display_name) return null;
        const parts = item.display_name.split(',').map((s) => s.trim());
        const shortLabel = item.name || parts.slice(0, 2).join(', ');
        return {
          label: item.display_name,
          shortLabel,
          lat,
          lng,
        };
      })
      .filter((x): x is GeocodePlace => x !== null);

    res.json({ places });
  } catch (err) {
    console.error('Geocode error:', err);
    res.json({ places: [] });
  }
});

app.get('/api/route', async (req, res) => {
  const fromLat = Number(req.query['fromLat']);
  const fromLng = Number(req.query['fromLng']);
  const toLat = Number(req.query['toLat']);
  const toLng = Number(req.query['toLng']);

  const valid =
    Number.isFinite(fromLat) &&
    Number.isFinite(fromLng) &&
    Number.isFinite(toLat) &&
    Number.isFinite(toLng) &&
    Math.abs(fromLat) <= 90 &&
    Math.abs(toLat) <= 90 &&
    Math.abs(fromLng) <= 180 &&
    Math.abs(toLng) <= 180;

  if (!valid) {
    res.status(400).json({ error: 'Coordenadas inválidas' });
    return;
  }

  try {
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson&steps=true`;
    const resp = await fetch(osrmUrl, {
      headers: { 'User-Agent': 'TrasladosPrivadosCabin/1.0' },
    });

    if (!resp.ok) {
      res.status(502).json({ error: 'No se pudo calcular la ruta' });
      return;
    }

    const data = (await resp.json()) as {
      code?: string;
      routes?: Array<{
        distance?: number;
        duration?: number;
        geometry?: { coordinates?: Array<[number, number]> };
        legs?: Array<{
          steps?: Array<{
            distance?: number;
            duration?: number;
            name?: string;
            maneuver?: {
              type?: string;
              modifier?: string;
              location?: [number, number];
            };
          }>;
        }>;
      }>;
    };

    const route = data.routes?.[0];
    if (!route || !route.geometry?.coordinates) {
      res.status(404).json({ error: 'Ruta no disponible entre estos puntos' });
      return;
    }

    const geometry: Array<[number, number]> = route.geometry.coordinates.map(([lng, lat]) => [
      lat,
      lng,
    ]);
    const steps = route.legs?.[0]?.steps || [];
    const activeRawStep = steps.length > 1 ? steps[1] : steps[0];

    let nextStep: RouteStep | null = null;
    if (activeRawStep) {
      const mType = activeRawStep.maneuver?.type || 'turn';
      const mMod = activeRawStep.maneuver?.modifier;
      const road = activeRawStep.name || '';
      const loc = activeRawStep.maneuver?.location;
      nextStep = {
        instruction: formatManeuverSpanish(mType, mMod, road),
        roadName: road || 'Ruta principal',
        distanceMeters: Math.round(activeRawStep.distance || 0),
        durationSeconds: Math.round(activeRawStep.duration || 0),
        maneuverType: mType,
        maneuverModifier: mMod,
        location: loc ? [loc[1], loc[0]] : [fromLat, fromLng],
      };
    }

    res.json({
      distanceMeters: Math.round(route.distance || 0),
      durationSeconds: Math.round(route.duration || 0),
      geometry,
      nextStep,
    });
  } catch (err) {
    console.error('OSRM route error:', err);
    res.status(500).json({ error: 'Error calculando ruta' });
  }
});

// ---------------------------------------------------------------------------
// 2. HTTP + WebSocket Server + Vite Middleware
// ---------------------------------------------------------------------------

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  const httpServer = http.createServer(app);

  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (url.pathname !== '/ws') {
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (ws, request) => {
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    const roomId = (url.searchParams.get('room') || '').trim().toUpperCase();
    const roleParam = url.searchParams.get('role') === 'driver' ? 'driver' : 'passenger';
    const keyParam = url.searchParams.get('key') || undefined;

    const room = getRoom(roomId);
    if (!room) {
      const errMsg: WsServerMessage = { type: 'room:error', message: 'Sala no encontrada o expirada' };
      ws.send(JSON.stringify(errMsg));
      ws.close(1008, 'Room not found');
      return;
    }

    if (roleParam === 'driver' && !verifyDriverKey(room, keyParam)) {
      const errMsg: WsServerMessage = { type: 'room:error', message: 'Clave de conductor inválida' };
      ws.send(JSON.stringify(errMsg));
      ws.close(1008, 'Invalid driver key');
      return;
    }

    const meta: RoomSocketMeta = {
      ws,
      roomId: room.state.roomId,
      role: roleParam,
    };

    let set = roomSockets.get(room.state.roomId);
    if (!set) {
      set = new Set();
      roomSockets.set(room.state.roomId, set);
    }
    set.add(meta);

    updateDriverConnectionFlag(room.state.roomId);

    const initMsg: WsServerMessage = { type: 'room:init', state: room.state };
    ws.send(JSON.stringify(initMsg));

    ws.on('message', (raw) => {
      if (meta.role !== 'driver') return;
      const currentRoom = getRoom(meta.roomId);
      if (!currentRoom) return;

      try {
        const msg = JSON.parse(raw.toString('utf8')) as WsClientMessage;
        if (msg.type === 'gps:update' && msg.gps) {
          const { lat, lng, speedKmh, heading, accuracy } = msg.gps;
          if (
            typeof lat === 'number' &&
            typeof lng === 'number' &&
            Math.abs(lat) <= 90 &&
            Math.abs(lng) <= 180
          ) {
            updateRoomState(currentRoom, {
              gps: {
                lat,
                lng,
                speedKmh:
                  typeof speedKmh === 'number' && Number.isFinite(speedKmh)
                    ? Math.max(0, Math.round(speedKmh))
                    : 0,
                heading:
                  typeof heading === 'number' && Number.isFinite(heading) ? heading : null,
                accuracy:
                  typeof accuracy === 'number' && Number.isFinite(accuracy)
                    ? Math.round(accuracy)
                    : null,
                updatedAt: Date.now(),
              },
            });
            broadcastRoomState(currentRoom);
          }
        } else if (msg.type === 'trip:update' && msg.patch && typeof msg.patch === 'object') {
          const allowedPatch: Partial<RoomRecord['state']> = {};
          const p = msg.patch;
          if (typeof p.driverName === 'string') allowedPatch.driverName = p.driverName.slice(0, 60);
          if (typeof p.driverPhone === 'string') allowedPatch.driverPhone = p.driverPhone.slice(0, 30);
          if (typeof p.vehicleLabel === 'string') allowedPatch.vehicleLabel = p.vehicleLabel.slice(0, 40);
          if (typeof p.spotifyJamUrl === 'string') {
            const trimmed = p.spotifyJamUrl.trim();
            if (trimmed === '' || isSafeHttpUrl(trimmed)) {
              allowedPatch.spotifyJamUrl = trimmed.slice(0, 250);
            }
          }
          if (typeof p.spotifyJamTitle === 'string') {
            allowedPatch.spotifyJamTitle = p.spotifyJamTitle.slice(0, 80);
          }
          if (typeof p.passengerName === 'string') {
            allowedPatch.passengerName = p.passengerName.slice(0, 60);
          }
          if (
            typeof p.status === 'string' &&
            ['waiting', 'pickup', 'in_progress', 'arrived'].includes(p.status)
          ) {
            allowedPatch.status = p.status;
          }
          if (typeof p.originLabel === 'string') allowedPatch.originLabel = p.originLabel.slice(0, 140);
          if (typeof p.destinationLabel === 'string') {
            allowedPatch.destinationLabel = p.destinationLabel.slice(0, 140);
          }
          if (
            p.destinationCoords === null ||
            (p.destinationCoords &&
              typeof p.destinationCoords.lat === 'number' &&
              typeof p.destinationCoords.lng === 'number')
          ) {
            allowedPatch.destinationCoords = p.destinationCoords;
          }
          if (Array.isArray(p.routeGeometry)) {
            allowedPatch.routeGeometry = p.routeGeometry.slice(0, 1500);
          }
          if (p.routeDistanceMeters === null || typeof p.routeDistanceMeters === 'number') {
            allowedPatch.routeDistanceMeters = p.routeDistanceMeters;
          }
          if (p.routeDurationSeconds === null || typeof p.routeDurationSeconds === 'number') {
            allowedPatch.routeDurationSeconds = p.routeDurationSeconds;
          }
          if (p.nextStep === null || (p.nextStep && typeof p.nextStep.instruction === 'string')) {
            allowedPatch.nextStep = p.nextStep;
          }
          if (p.wazeAlert === null || (p.wazeAlert && typeof p.wazeAlert.label === 'string')) {
            allowedPatch.wazeAlert = p.wazeAlert;
          }

          updateRoomState(currentRoom, allowedPatch);
          broadcastRoomState(currentRoom);
        }
      } catch {
        // Ignore malformed WS payloads
      }
    });

    ws.on('close', () => {
      const clients = roomSockets.get(meta.roomId);
      if (clients) {
        clients.delete(meta);
        if (clients.size === 0) roomSockets.delete(meta.roomId);
      }
      updateDriverConnectionFlag(meta.roomId);
    });
  });

  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Traslados Privados server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
