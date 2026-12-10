import { useCallback, useEffect, useRef, useState } from 'react';
import { DriverCompanion } from './components/DriverCompanion';
import { PassengerDisplay } from './components/PassengerDisplay';
import type { TripState, WsClientMessage, WsServerMessage } from './types';

const DEFAULT_TRIP: TripState = {
  roomId: '',
  driverName: 'Carlos García',
  driverPhone: '+502 4141 4732',
  vehicleLabel: 'SUV Ejecutiva',
  spotifyJamUrl: '',
  spotifyJamTitle: 'Spotify Jam a bordo',
  passengerName: '',
  status: 'waiting',
  originLabel: '',
  destinationLabel: '',
  destinationCoords: null,
  gps: null,
  routeGeometry: [],
  routeDistanceMeters: null,
  routeDurationSeconds: null,
  nextStep: null,
  wazeAlert: null,
  driverConnected: false,
  updatedAt: Date.now(),
};

export default function App() {
  const [viewMode, setViewMode] = useState<'passenger' | 'driver'>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('mode') === 'driver' ? 'driver' : 'passenger';
  });

  const [roomId, setRoomId] = useState<string>('');
  const [driverKey, setDriverKey] = useState<string | null>(null);
  const [trip, setTrip] = useState<TripState>(DEFAULT_TRIP);
  const [wsConnected, setWsConnected] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function initRoom() {
      const params = new URLSearchParams(window.location.search);
      const urlRoom = params.get('room')?.trim().toUpperCase();
      const urlKey = params.get('key')?.trim() || null;

      if (urlRoom) {
        try {
          const resp = await fetch(`/api/rooms/${encodeURIComponent(urlRoom)}`);
          if (resp.ok) {
            const data = (await resp.json()) as { state: TripState };
            if (cancelled) return;
            const storedKey = urlKey || sessionStorage.getItem(`cabin_key_${urlRoom}`);
            if (urlKey) {
              sessionStorage.setItem(`cabin_key_${urlRoom}`, urlKey);
            }
            setRoomId(urlRoom);
            setDriverKey(storedKey);
            setTrip(data.state);
            return;
          }
        } catch {
          // Fall through to creating a fresh room
        }
      }

      try {
        const resp = await fetch('/api/rooms', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(urlRoom ? { roomId: urlRoom } : {}),
        });
        if (!resp.ok) throw new Error('No se pudo inicializar la cabina');
        const data = (await resp.json()) as {
          roomId: string;
          driverKey: string;
          state: TripState;
        };
        if (cancelled) return;

        sessionStorage.setItem(`cabin_key_${data.roomId}`, data.driverKey);
        setRoomId(data.roomId);
        setDriverKey(data.driverKey);
        setTrip(data.state);

        const nextParams = new URLSearchParams(window.location.search);
        nextParams.set('room', data.roomId);
        window.history.replaceState(null, '', `/?${nextParams.toString()}`);
      } catch (err) {
        if (!cancelled) {
          setInitError(err instanceof Error ? err.message : 'Error al iniciar cabina');
        }
      }
    }

    void initRoom();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!roomId) return;
    let active = true;
    let reconnectTimer: number | null = null;

    const connectWs = () => {
      if (!active) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const role = viewMode === 'driver' && driverKey ? 'driver' : 'passenger';
      const params = new URLSearchParams({ room: roomId, role });
      if (role === 'driver' && driverKey) params.set('key', driverKey);

      const ws = new WebSocket(`${proto}//${window.location.host}/ws?${params.toString()}`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (active) setWsConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as WsServerMessage;
          if ((msg.type === 'room:init' || msg.type === 'room:state') && msg.state) {
            setTrip(msg.state);
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      ws.onclose = () => {
        if (!active) return;
        setWsConnected(false);
        reconnectTimer = window.setTimeout(connectWs, 2000);
      };
    };

    connectWs();

    return () => {
      active = false;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [roomId, viewMode, driverKey]);

  const sendWsMessage = useCallback((msg: WsClientMessage) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    }
  }, []);

  const switchMode = (nextMode: 'passenger' | 'driver') => {
    setViewMode(nextMode);
    const params = new URLSearchParams(window.location.search);
    if (nextMode === 'driver') params.set('mode', 'driver');
    else params.delete('mode');
    if (roomId) params.set('room', roomId);
    window.history.replaceState(null, '', `/?${params.toString()}`);
  };

  if (initError) {
    return (
      <div className="min-h-screen bg-[#05070A] text-white flex items-center justify-center p-6">
        <div className="max-w-md rounded-2xl bg-[#0A0F16] border border-white/10 p-6 text-center space-y-3">
          <h1 className="font-display text-xl font-bold">No se pudo iniciar la pantalla</h1>
          <p className="text-sm text-slate-400">{initError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-5 h-11 rounded-xl bg-amber-400 text-slate-950 font-semibold text-sm cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  if (viewMode === 'driver') {
    return (
      <DriverCompanion
        trip={trip}
        driverKey={driverKey}
        wsConnected={wsConnected}
        sendWsMessage={sendWsMessage}
        onBackToPassenger={() => switchMode('passenger')}
      />
    );
  }

  return (
    <PassengerDisplay
      trip={trip}
      onOpenDriverMode={() => switchMode('driver')}
    />
  );
}
