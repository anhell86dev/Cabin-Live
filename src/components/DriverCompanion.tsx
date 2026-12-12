import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ClipboardPaste,
  Copy,
  ExternalLink,
  LocateFixed,
  MapPin,
  Search,
  UserCheck,
  Webhook,
} from 'lucide-react';
import type {
  GeocodePlace,
  TripState,
  TripStatus,
  WazeAlert,
  WsClientMessage,
} from '../types';
import { SpotifyLogoSvg, WazeLogoSvg, WhatsAppLogoSvg } from './BrandArtwork';
import { QrCodeBox } from './QrCodeBox';
import { SpotifyConnectButton } from './SpotifyConnectButton';

interface DriverCompanionProps {
  trip: TripState;
  driverKey: string | null;
  wsConnected: boolean;
  sendWsMessage: (msg: WsClientMessage) => void;
  onBackToPassenger: () => void;
}

const STATUS_OPTIONS: Array<{ value: TripStatus; label: string }> = [
  { value: 'waiting', label: 'Esperando' },
  { value: 'pickup', label: 'En camino' },
  { value: 'in_progress', label: 'En curso' },
  { value: 'arrived', label: 'Llegado' },
];

const WAZE_ALERTS: Array<{ type: WazeAlert['type']; label: string }> = [
  { type: 'traffic', label: 'Tráfico pesado adelante' },
  { type: 'police', label: 'Control policial' },
  { type: 'construction', label: 'Trabajos en la vía' },
  { type: 'hazard', label: 'Precaución en carretera' },
  { type: 'clear', label: 'Sin alertas' },
];

export function DriverCompanion({
  trip,
  driverKey,
  wsConnected,
  sendWsMessage,
  onBackToPassenger,
}: DriverCompanionProps) {
  const [passengerInput, setPassengerInput] = useState(trip.passengerName);
  const [driverNameInput, setDriverNameInput] = useState(trip.driverName);
  const [driverPhoneInput, setDriverPhoneInput] = useState(trip.driverPhone);
  const [jamUrlInput, setJamUrlInput] = useState(trip.spotifyJamUrl);
  const [jamTitleInput, setJamTitleInput] = useState(trip.spotifyJamTitle);
  const [jamFeedback, setJamFeedback] = useState<string | null>(null);

  const [destQuery, setDestQuery] = useState('');
  const [destResults, setDestResults] = useState<GeocodePlace[]>([]);
  const [searchingDest, setSearchingDest] = useState(false);
  const [routeStatus, setRouteStatus] = useState<string | null>(null);

  const [gpsActive, setGpsActive] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);

  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [spotifyConnected, setSpotifyConnected] = useState(false);

  useEffect(() => {
    let active = true;
    const checkStatus = async () => {
      try {
        const qs = trip.roomId ? `?room=${encodeURIComponent(trip.roomId)}` : '';
        const resp = await fetch(`/api/auth/status${qs}`, { credentials: 'include' });
        if (resp.ok && active) {
          const data = (await resp.json()) as { connected?: boolean };
          setSpotifyConnected(Boolean(data.connected));
        }
      } catch {
        // Ignore transient status error
      }
    };
    void checkStatus();
    return () => {
      active = false;
    };
  }, [trip.roomId]);

  useEffect(() => {
    setPassengerInput(trip.passengerName);
  }, [trip.passengerName]);

  useEffect(() => {
    setJamUrlInput(trip.spotifyJamUrl);
  }, [trip.spotifyJamUrl]);

  useEffect(() => {
    setJamTitleInput(trip.spotifyJamTitle);
  }, [trip.spotifyJamTitle]);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const toggleGpsStreaming = () => {
    setGpsError(null);
    if (gpsActive) {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      setGpsActive(false);
      return;
    }

    if (!('geolocation' in navigator)) {
      setGpsError('Este dispositivo o navegador no soporta geolocalización.');
      return;
    }

    setGpsActive(true);
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const speedMs = pos.coords.speed;
        const speedKmh =
          typeof speedMs === 'number' && Number.isFinite(speedMs) && speedMs >= 0
            ? Math.round(speedMs * 3.6)
            : 0;
        sendWsMessage({
          type: 'gps:update',
          gps: {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            speedKmh,
            heading: pos.coords.heading ?? null,
            accuracy: pos.coords.accuracy ?? null,
          },
        });
      },
      (err) => {
        setGpsError(
          err.code === 1
            ? 'Permiso de ubicación denegado. Actívalo en el navegador.'
            : 'No se pudo obtener señal GPS precisa.',
        );
        setGpsActive(false);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 15000,
      },
    );
  };

  const handleSearchDestination = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!destQuery.trim()) return;
    setSearchingDest(true);
    setRouteStatus(null);
    try {
      const resp = await fetch(`/api/geocode?q=${encodeURIComponent(destQuery.trim())}`);
      const data = (await resp.json()) as { places?: GeocodePlace[] };
      setDestResults(data.places || []);
      if ((data.places || []).length === 0) {
        setRouteStatus('No se encontraron direcciones para esa búsqueda.');
      }
    } catch {
      setRouteStatus('Error al buscar dirección.');
    } finally {
      setSearchingDest(false);
    }
  };

  const handleSelectDestination = async (place: GeocodePlace) => {
    setDestResults([]);
    setDestQuery(place.shortLabel);
    setRouteStatus('Calculando ruta por carretera...');

    const origin = trip.gps
      ? { lat: trip.gps.lat, lng: trip.gps.lng }
      : { lat: 14.6349, lng: -90.5069 };

    try {
      const url = `/api/route?fromLat=${origin.lat}&fromLng=${origin.lng}&toLat=${place.lat}&toLng=${place.lng}`;
      const resp = await fetch(url);
      if (!resp.ok) throw new Error('Ruta no disponible');
      const data = (await resp.json()) as {
        distanceMeters: number;
        durationSeconds: number;
        geometry: Array<[number, number]>;
        nextStep: TripState['nextStep'];
      };

      sendWsMessage({
        type: 'trip:update',
        patch: {
          destinationLabel: place.shortLabel,
          destinationCoords: { lat: place.lat, lng: place.lng },
          routeGeometry: data.geometry,
          routeDistanceMeters: data.distanceMeters,
          routeDurationSeconds: data.durationSeconds,
          nextStep: data.nextStep,
          status: trip.status === 'waiting' ? 'in_progress' : trip.status,
        },
      });
      setRouteStatus(
        trip.gps
          ? 'Ruta calculada desde tu ubicación GPS en vivo.'
          : 'Ruta calculada (activa "Transmitir GPS" para usar tu ubicación exacta).',
      );
    } catch {
      sendWsMessage({
        type: 'trip:update',
        patch: {
          destinationLabel: place.shortLabel,
          destinationCoords: { lat: place.lat, lng: place.lng },
          status: trip.status === 'waiting' ? 'in_progress' : trip.status,
        },
      });
      setRouteStatus('Destino guardado en la pantalla.');
    }
  };

  const handleSaveJam = (e: React.FormEvent) => {
    e.preventDefault();
    setJamFeedback(null);
    const trimmedUrl = jamUrlInput.trim();
    if (trimmedUrl) {
      try {
        const parsed = new URL(trimmedUrl);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          setJamFeedback('El enlace debe comenzar con https://');
          return;
        }
      } catch {
        setJamFeedback('Ingresa un enlace válido de Spotify Jam (ej. https://spotify.link/...)');
        return;
      }
    }

    sendWsMessage({
      type: 'trip:update',
      patch: {
        spotifyJamUrl: trimmedUrl,
        spotifyJamTitle: jamTitleInput.trim() || 'Spotify Jam a bordo',
      },
    });
    setJamFeedback(trimmedUrl ? 'Spotify Jam actualizado en la pantalla.' : 'Enlace de Jam limpiado.');
  };

  const handlePasteJam = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setJamUrlInput(text.trim());
    } catch {
      setJamFeedback('Pega el enlace manualmente en el campo de texto.');
    }
  };

  const copyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(label);
      window.setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const webhookUrl = `${window.location.origin}/api/rooms/${trip.roomId}/webhook`;
  const driverShareUrl = `${window.location.origin}/?mode=driver&room=${trip.roomId}${
    driverKey ? `&key=${driverKey}` : ''
  }`;
  const wazeLaunchUrl = trip.destinationCoords
    ? `https://waze.com/ul?ll=${trip.destinationCoords.lat.toFixed(5)},${trip.destinationCoords.lng.toFixed(5)}&navigate=yes`
    : 'https://waze.com/ul';

  return (
    <div className="min-h-screen bg-[#05070A] text-slate-100 pb-12">
      {/* Top Sticky Driver Bar */}
      <header className="sticky top-0 z-30 bg-[#080C12]/95 backdrop-blur-md border-b border-white/10 px-4 lg:px-8 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackToPassenger}
            className="inline-flex items-center gap-2 px-3.5 min-h-[44px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Pantalla Pasajero</span>
          </button>

          <div className="flex items-center gap-3 text-xs">
            <span className="font-mono-tabular font-semibold text-amber-400">{trip.roomId}</span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-300">
              <span
                className={`w-2 h-2 rounded-full ${wsConnected ? 'bg-emerald-400' : 'bg-amber-400'}`}
                aria-hidden="true"
              />
              {wsConnected ? 'En vivo' : 'Reconectando'}
            </span>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 lg:px-8 pt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Column 1: Uber Trip + Waze GPS */}
        <div className="lg:col-span-7 space-y-6">
          {/* 1. Uber Driver Trip Panel */}
          <section className="rounded-2xl bg-[#0A0F16] border border-white/15 p-5 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <UserCheck className="w-5 h-5 text-white" />
                <h1 className="font-display text-lg font-bold text-white">
                  Viaje Uber Driver en Vivo
                </h1>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPassengerInput('');
                  setDestQuery('');
                  sendWsMessage({
                    type: 'trip:update',
                    patch: {
                      passengerName: '',
                      destinationLabel: '',
                      destinationCoords: null,
                      routeGeometry: [],
                      routeDistanceMeters: null,
                      routeDurationSeconds: null,
                      nextStep: null,
                      wazeAlert: null,
                      status: 'waiting',
                    },
                  });
                }}
                className="px-3 min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-300 cursor-pointer"
              >
                Finalizar viaje
              </button>
            </div>

            {!driverKey && (
              <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-xl p-3">
                Modo solo lectura: abre el enlace o escanea el QR desde la pantalla del pasajero para controlar esta cabina.
              </p>
            )}

            <div className="space-y-2">
              <label htmlFor="passengerName" className="block text-xs font-medium text-slate-300">
                Nombre del pasajero (aparece en BIENVENIDO)
              </label>
              <div className="flex gap-2">
                <input
                  id="passengerName"
                  type="text"
                  value={passengerInput}
                  onChange={(e) => setPassengerInput(e.target.value)}
                  placeholder="Ej. Ana Lopez"
                  className="flex-1 h-12 px-3.5 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  disabled={!driverKey}
                  onClick={() =>
                    sendWsMessage({
                      type: 'trip:update',
                      patch: { passengerName: passengerInput.trim() },
                    })
                  }
                  className="px-5 h-12 rounded-xl bg-amber-400 text-slate-950 font-semibold text-sm hover:bg-amber-300 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Actualizar
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-300">Estado del traslado</span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {STATUS_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={!driverKey}
                    onClick={() =>
                      sendWsMessage({ type: 'trip:update', patch: { status: opt.value } })
                    }
                    className={`h-11 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                      trip.status === opt.value
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-white/5 text-slate-300 border border-white/10 hover:bg-white/10'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
              <label htmlFor="destSearch" className="block text-xs font-medium text-slate-300">
                Destino del viaje (calcula ruta, distancia y ETA en vivo)
              </label>
              <form onSubmit={handleSearchDestination} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="destSearch"
                    type="text"
                    value={destQuery}
                    onChange={(e) => setDestQuery(e.target.value)}
                    placeholder="Ej. Aeropuerto La Aurora, Antigua Guatemala..."
                    className="w-full h-12 pl-10 pr-3 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#33CCFF]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searchingDest || !driverKey}
                  className="px-4 h-12 rounded-xl bg-[#33CCFF] text-slate-950 font-bold text-sm hover:bg-[#5cd6ff] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {searchingDest ? 'Buscando...' : 'Buscar'}
                </button>
              </form>

              {destResults.length > 0 && (
                <div className="rounded-xl bg-[#070B11] border border-white/10 divide-y divide-white/10 overflow-hidden">
                  {destResults.map((place, idx) => (
                    <button
                      key={`${place.lat}-${place.lng}-${idx}`}
                      type="button"
                      onClick={() => handleSelectDestination(place)}
                      className="w-full text-left px-3.5 py-3 hover:bg-white/5 flex items-start gap-2.5 cursor-pointer"
                    >
                      <MapPin className="w-4 h-4 text-[#33CCFF] shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">{place.shortLabel}</p>
                        <p className="text-xs text-slate-400 truncate">{place.label}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {routeStatus && <p className="text-xs text-[#33CCFF]">{routeStatus}</p>}
            </div>
          </section>

          {/* 2. Waze & Live Phone GPS — Official #33CCFF */}
          <section className="rounded-2xl bg-[#0A0F16] border border-[#33CCFF]/35 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <WazeLogoSvg className="w-6 h-6 shrink-0" />
                <h2 className="font-display text-lg font-bold text-[#33CCFF]">
                  Waze y GPS en Vivo
                </h2>
              </div>

              <a
                href={wazeLaunchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl bg-[#33CCFF]/15 border border-[#33CCFF]/40 text-xs font-semibold text-[#33CCFF] hover:bg-[#33CCFF]/25 whitespace-nowrap"
              >
                <WazeLogoSvg className="w-4 h-4" />
                <span>Navegar en Waze</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-[#33CCFF]/[0.05] border border-[#33CCFF]/20">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white">
                  {gpsActive ? 'Transmitiendo GPS del teléfono' : 'GPS del teléfono en pausa'}
                </p>
                <p className="text-xs text-slate-400 font-mono-tabular">
                  {trip.gps
                    ? `${trip.gps.lat.toFixed(5)}, ${trip.gps.lng.toFixed(5)} · ${trip.gps.speedKmh} km/h`
                    : 'Activa para enviar ubicación y velocidad real a la pantalla.'}
                </p>
              </div>
              <button
                type="button"
                disabled={!driverKey}
                onClick={toggleGpsStreaming}
                className={`inline-flex items-center justify-center gap-2 px-4 min-h-[46px] rounded-xl font-bold text-sm whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  gpsActive
                    ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                    : 'bg-[#33CCFF] text-slate-950 hover:bg-[#5cd6ff]'
                }`}
              >
                <LocateFixed className="w-4 h-4" />
                <span>{gpsActive ? 'Detener GPS' : 'Transmitir GPS'}</span>
              </button>
            </div>

            {gpsError && (
              <p role="alert" className="text-xs text-rose-400">
                {gpsError}
              </p>
            )}

            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#33CCFF]">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Alertas rápidas de Waze para el pasajero</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {WAZE_ALERTS.map((item) => (
                  <button
                    key={item.type}
                    type="button"
                    disabled={!driverKey}
                    onClick={() =>
                      sendWsMessage({
                        type: 'trip:update',
                        patch: {
                          wazeAlert:
                            item.type === 'clear'
                              ? null
                              : {
                                  id: String(Date.now()),
                                  type: item.type,
                                  label: item.label,
                                  timestamp: Date.now(),
                                },
                        },
                      })
                    }
                    className={`px-3 min-h-[40px] rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                      trip.wazeAlert?.type === item.type
                        ? 'bg-[#33CCFF] text-slate-950 border-[#33CCFF] font-bold'
                        : 'bg-white/5 text-slate-300 border-white/10 hover:border-[#33CCFF]/50'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>

        {/* Column 2: Spotify Jam (#1DB954) + WhatsApp (#25D366) + Webhook */}
        <div className="lg:col-span-5 space-y-6">
          {/* 3. Spotify Jam Card — Official #1DB954 */}
          <section className="rounded-2xl bg-[#0A0F16] border border-[#1DB954]/40 p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <SpotifyLogoSvg className="w-6 h-6 shrink-0" />
              <h2 className="font-display text-lg font-bold text-[#1DB954]">
                Spotify y Jam del Viaje
              </h2>
            </div>

            <div className="p-3.5 rounded-xl bg-[#1DB954]/[0.07] border border-[#1DB954]/30 space-y-2.5">
              <p className="text-xs text-slate-200 leading-relaxed">
                Conecta tu cuenta de <strong>Spotify</strong> para habilitar los botones de <strong>Play, Pausa y Buscar canción</strong> en la barra inferior de la tablet.
              </p>
              <SpotifyConnectButton
                roomId={trip.roomId}
                driverKey={driverKey}
                connected={spotifyConnected}
                onStatusChange={setSpotifyConnected}
              />
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Opcional: pega tu enlace de <strong>Spotify Jam</strong> para actualizar también el código QR izquierdo de la pantalla.
            </p>

            <form onSubmit={handleSaveJam} className="space-y-3">
              <div className="space-y-1.5">
                <label htmlFor="spotifyJamUrl" className="block text-xs font-medium text-slate-300">
                  Enlace del Jam de Spotify
                </label>
                <div className="flex gap-2">
                  <input
                    id="spotifyJamUrl"
                    type="url"
                    value={jamUrlInput}
                    onChange={(e) => setJamUrlInput(e.target.value)}
                    placeholder="https://spotify.link/... o https://open.spotify.com/jam/..."
                    className="flex-1 h-11 px-3 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#1DB954]"
                  />
                  <button
                    type="button"
                    onClick={handlePasteJam}
                    title="Pegar enlace"
                    className="px-3 h-11 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <ClipboardPaste className="w-4 h-4" />
                    <span>Pegar</span>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="spotifyJamTitle" className="block text-xs font-medium text-slate-300">
                  Título en la barra inferior (opcional)
                </label>
                <input
                  id="spotifyJamTitle"
                  type="text"
                  value={jamTitleInput}
                  onChange={(e) => setJamTitleInput(e.target.value)}
                  placeholder="Ej. Súbete al Jam del viaje"
                  className="w-full h-11 px-3 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#1DB954]"
                />
              </div>

              <button
                type="submit"
                disabled={!driverKey}
                className="w-full h-11 rounded-xl bg-[#1DB954] hover:bg-[#1ed760] text-[#05070A] font-bold text-sm disabled:opacity-50 transition-colors cursor-pointer"
              >
                Actualizar QR del Jam en Pantalla
              </button>

              {jamFeedback && <p className="text-xs text-[#1DB954]">{jamFeedback}</p>}
            </form>

            {trip.spotifyJamUrl && (
              <div className="flex items-center gap-4 pt-3 border-t border-[#1DB954]/20">
                <div className="w-24 shrink-0">
                  <QrCodeBox value={trip.spotifyJamUrl} size={96} label="Vista previa QR Spotify Jam" />
                </div>
                <div className="min-w-0 space-y-1">
                  <p className="text-xs font-semibold text-[#1DB954]">Jam activo en pantalla</p>
                  <p className="text-[11px] text-slate-400 truncate">{trip.spotifyJamUrl}</p>
                </div>
              </div>
            )}
          </section>

          {/* 4. Driver Profile & WhatsApp Reservas — Official #25D366 */}
          <section className="rounded-2xl bg-[#0A0F16] border border-[#25D366]/35 p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <WhatsAppLogoSvg className="w-6 h-6 shrink-0" />
              <h2 className="font-display text-base font-bold text-[#25D366]">
                WhatsApp Reservas y Conductor
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="driverName" className="block text-xs text-slate-400 mb-1">
                  Nombre en tarjeta
                </label>
                <input
                  id="driverName"
                  type="text"
                  value={driverNameInput}
                  onChange={(e) => setDriverNameInput(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-white/5 border border-white/10 text-sm text-white focus:outline-none focus:border-[#25D366]"
                />
              </div>
              <div>
                <label htmlFor="driverPhone" className="block text-xs text-slate-400 mb-1">
                  WhatsApp Reservas
                </label>
                <input
                  id="driverPhone"
                  type="text"
                  value={driverPhoneInput}
                  onChange={(e) => setDriverPhoneInput(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-white/5 border border-white/10 text-sm text-white font-mono-tabular focus:outline-none focus:border-[#25D366]"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={!driverKey}
              onClick={() =>
                sendWsMessage({
                  type: 'trip:update',
                  patch: {
                    driverName: driverNameInput.trim(),
                    driverPhone: driverPhoneInput.trim(),
                  },
                })
              }
              className="w-full h-11 rounded-xl bg-[#25D366] hover:bg-[#2be070] text-[#05070A] text-xs font-bold cursor-pointer"
            >
              Guardar datos de WhatsApp y conductor
            </button>

            <div className="flex items-center gap-4 pt-3 border-t border-white/[0.08]">
              <div className="w-24 shrink-0">
                <QrCodeBox value={driverShareUrl} size={96} label="QR Teléfono Conductor" />
              </div>
              <div className="space-y-1.5 min-w-0">
                <p className="text-xs font-semibold text-white">Abrir en tu teléfono</p>
                <p className="text-[11px] text-slate-400 leading-snug">
                  Escanea este QR en tu smartphone para controlar el viaje sin tocar la tablet.
                </p>
                <button
                  type="button"
                  onClick={() => copyText('pairUrl', driverShareUrl)}
                  className="inline-flex items-center gap-1.5 text-xs text-amber-400 hover:text-amber-300 cursor-pointer"
                >
                  {copiedField === 'pairUrl' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedField === 'pairUrl' ? 'Enlace copiado' : 'Copiar enlace móvil'}</span>
                </button>
              </div>
            </div>
          </section>

          {/* 5. Tasker + AutoNotification Bridge */}
          <section className="rounded-2xl bg-[#0A0F16] border border-white/15 p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Webhook className="w-4 h-4 text-amber-400" />
                <h2 className="font-display text-base font-bold text-white">
                  Tasker + AutoNotification (Uber Driver y Waze)
                </h2>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Intercepta las notificaciones de <strong>Uber Driver</strong> y <strong>Waze</strong> con <strong>AutoNotification</strong> y envía este <span className="font-mono-tabular">POST</span> desde Tasker:
            </p>

            <div className="p-3 rounded-xl bg-black/50 border border-white/10 space-y-2 text-[11px] font-mono-tabular text-slate-300">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[#33CCFF]">{webhookUrl}</span>
                <button
                  type="button"
                  onClick={() => copyText('webhook', webhookUrl)}
                  className="px-2.5 py-1 rounded bg-white/10 text-white shrink-0 cursor-pointer"
                >
                  {copiedField === 'webhook' ? 'Copiado' : 'Copiar URL'}
                </button>
              </div>
              {driverKey && (
                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10">
                  <span className="truncate text-amber-300">x-driver-key: {driverKey}</span>
                  <button
                    type="button"
                    onClick={() => copyText('key', driverKey)}
                    className="px-2.5 py-1 rounded bg-white/10 text-white shrink-0 cursor-pointer"
                  >
                    {copiedField === 'key' ? 'Copiado' : 'Copiar Clave'}
                  </button>
                </div>
              )}
            </div>

            <div className="p-3 rounded-xl bg-black/50 border border-white/10 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-300">
                  Cuerpo JSON para AutoNotification:
                </span>
                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      'autonotif',
                      '{"app":"%anapp","title":"%antitle","text":"%antext","bigText":"%antextbig","subText":"%ansubtext"}',
                    )
                  }
                  className="px-2.5 py-1 rounded bg-amber-400 text-slate-950 font-semibold text-[11px] shrink-0 cursor-pointer"
                >
                  {copiedField === 'autonotif' ? 'Copiado' : 'Copiar JSON'}
                </button>
              </div>
              <pre className="text-[11px] font-mono-tabular text-emerald-300 overflow-x-auto leading-relaxed">
{`{
  "app": "%anapp",
  "title": "%antitle",
  "text": "%antext",
  "bigText": "%antextbig",
  "subText": "%ansubtext"
}`}
              </pre>
            </div>

            {trip.lastAutoNotification && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 space-y-0.5">
                <p className="font-semibold">
                  Última notificación recibida ({trip.lastAutoNotification.app})
                </p>
                <p className="truncate text-emerald-300/90">{trip.lastAutoNotification.summary}</p>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
