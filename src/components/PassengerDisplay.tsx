import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Clock,
  ExternalLink,
  Loader2,
  Pause,
  Play,
  Search,
  Snowflake,
  Usb,
  X,
} from 'lucide-react';
import type { SpotifyPlaybackState, TripState } from '../types';
import {
  CarEmblemSvg,
  SpotifyLogoSvg,
  VolcanoSilhouetteSvg,
  WazeLogoSvg,
  WhatsAppLogoSvg,
} from './BrandArtwork';
import { LiveNavigationMap } from './LiveNavigationMap';
import { QrCodeBox } from './QrCodeBox';
import { SpotifySearchModal } from './SpotifySearchModal';

interface PassengerDisplayProps {
  trip: TripState;
  onOpenDriverMode: () => void;
}

function formatDurationCompact(seconds: number | null): string {
  if (seconds === null) return '--';
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

const DEFAULT_WHATSAPP_URL =
  'https://wa.me/50241414732?text=Hola+Carlos%2C+mi+nombre+es%3A%0A%0AMe+gustaria+cotizar+o+agendar+un+traslado+privado.+%0A%F0%9F%93%8D+De%3A+%0A+%F0%9F%8F%81+Hacia%3A%0AEl+dia+++++a+las+++++++horas.';

function buildWhatsAppUrl(phone: string, driverName: string): string {
  const digits = phone.replace(/[^\d]/g, '') || '50241414732';
  const firstName = driverName.trim().split(/\s+/)[0] || 'Carlos';
  if (digits === '50241414732' && firstName === 'Carlos') {
    return DEFAULT_WHATSAPP_URL;
  }
  const encodedFirstName = encodeURIComponent(firstName);
  return `https://wa.me/${digits}?text=Hola+${encodedFirstName}%2C+mi+nombre+es%3A%0A%0AMe+gustaria+cotizar+o+agendar+un+traslado+privado.+%0A%F0%9F%93%8D+De%3A+%0A+%F0%9F%8F%81+Hacia%3A%0AEl+dia+++++a+las+++++++horas.`;
}

export function PassengerDisplay({ trip, onOpenDriverMode }: PassengerDisplayProps) {
  const [clockText, setClockText] = useState<string>('');
  const [jamModalOpen, setJamModalOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [suvImgFailed, setSuvImgFailed] = useState(false);

  const [spotifyConnected, setSpotifyConnected] = useState(false);
  const [playback, setPlayback] = useState<SpotifyPlaybackState | null>(null);
  const [playbackBusy, setPlaybackBusy] = useState<'play' | 'pause' | null>(null);
  const [playbackNotice, setPlaybackNotice] = useState<string | null>(null);

  useEffect(() => {
    const updateClock = () => {
      setClockText(
        new Date().toLocaleTimeString('es-GT', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        }),
      );
    };
    updateClock();
    const id = window.setInterval(updateClock, 15_000);
    return () => window.clearInterval(id);
  }, []);

  const refreshSpotifyState = useCallback(async () => {
    try {
      const qs = trip.roomId ? `?room=${encodeURIComponent(trip.roomId)}` : '';
      const resp = await fetch(`/api/spotify/now-playing${qs}`, { credentials: 'include' });
      if (resp.status === 401) {
        setSpotifyConnected(false);
        setPlayback(null);
        return;
      }
      if (!resp.ok) return;
      const data = (await resp.json()) as SpotifyPlaybackState;
      setSpotifyConnected(Boolean(data.connected));
      setPlayback(data.connected ? data : null);
    } catch {
      // Ignore transient network errors while polling
    }
  }, [trip.roomId]);

  useEffect(() => {
    void refreshSpotifyState();
    const id = window.setInterval(() => {
      void refreshSpotifyState();
    }, 5_000);
    return () => window.clearInterval(id);
  }, [refreshSpotifyState]);

  const handlePlaybackCommand = async (command: 'play' | 'pause') => {
    setPlaybackNotice(null);
    if (!spotifyConnected) {
      setSearchModalOpen(true);
      return;
    }

    setPlaybackBusy(command);
    try {
      const resp = await fetch(`/api/spotify/${command}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(trip.roomId ? { room: trip.roomId } : {}),
      });
      const data = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok) {
        if (resp.status === 401) {
          setSpotifyConnected(false);
          setSearchModalOpen(true);
        }
        throw new Error(data.error || 'No se pudo controlar Spotify');
      }
      setPlayback((prev) => (prev ? { ...prev, isPlaying: command === 'play' } : prev));
      window.setTimeout(() => {
        void refreshSpotifyState();
      }, 600);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error de Spotify';
      setPlaybackNotice(msg);
      window.setTimeout(() => setPlaybackNotice(null), 5000);
    } finally {
      setPlaybackBusy(null);
    }
  };

  const whatsappUrl = useMemo(
    () => buildWhatsAppUrl(trip.driverPhone, trip.driverName),
    [trip.driverPhone, trip.driverName],
  );

  const activeJamUrl = trip.spotifyJamUrl?.trim() || '';
  const hasJam = Boolean(activeJamUrl);

  const displayedTitle =
    playback?.title || trip.nowPlaying?.title || trip.spotifyJamTitle || 'Spotify a bordo';
  const displayedSubtitle = playback?.artist
    ? playback.deviceName
      ? `${playback.artist} · ${playback.deviceName}`
      : playback.artist
    : trip.nowPlaying
      ? `${trip.nowPlaying.artist} · ${trip.spotifyJamTitle || 'Spotify en vivo'}`
      : spotifyConnected
        ? 'Busca una canción o presiona Play'
        : 'Conecta Spotify para reproducir o buscar canciones';

  return (
    <div className="min-h-screen bg-[#05070A] text-slate-100 flex flex-col justify-between">
      {/* 1. Informational Top Header (Double-click emblem to open Driver Mode) */}
      <header className="flex items-center justify-between gap-4 px-5 lg:px-8 py-3.5 bg-[#080C12] border-b border-white/10 select-none">
        <div
          onDoubleClick={onOpenDriverMode}
          title="Doble clic para abrir Modo Conductor"
          className="flex items-center gap-3 shrink-0"
        >
          <CarEmblemSvg className="w-20 sm:w-24 h-7 shrink-0" />
          <span className="font-display text-sm sm:text-base font-extrabold italic tracking-wide text-amber-400 whitespace-nowrap shrink-0">
            TRASLADOS PRIVADOS
          </span>
        </div>

        <div className="min-w-0 text-center hidden md:block">
          <h1 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-white truncate">
            <span className="italic text-slate-200">BIENVENIDO</span>
            <span className="mx-2.5 text-amber-400" aria-hidden="true">
              •
            </span>
            <span>{trip.passengerName ? trip.passengerName : 'A bordo'}</span>
          </h1>
        </div>

        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 shrink-0">
          <Clock className="w-4 h-4 text-slate-300 shrink-0" />
          <span className="font-mono-tabular text-sm font-semibold text-white whitespace-nowrap">
            {clockText || '--:--'}
          </span>
        </div>
      </header>

      {/* Narrow Screen Passenger Banner */}
      <div className="md:hidden px-5 pt-4 text-center select-none">
        <h1 className="font-display text-2xl font-bold text-white">
          <span className="italic text-slate-200">BIENVENIDO</span>
          <span className="mx-2 text-amber-400" aria-hidden="true">
            •
          </span>
          <span>{trip.passengerName ? trip.passengerName : 'A bordo'}</span>
        </h1>
      </div>

      {/* 2. Main 2-Column Widescreen Cabin Stage */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 lg:px-8 py-4 lg:py-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left Column: Spotify Jam QR (Spotify #1DB954) + WhatsApp QR (WhatsApp #25D366, purely informational) + SUV */}
        <section
          aria-label="Servicios y música del vehículo"
          className="lg:col-span-5 rounded-2xl bg-[#0A0F16] border border-white/10 p-5 flex flex-col justify-between gap-5"
        >
          {/* QR Pair */}
          <div className="grid grid-cols-2 gap-4">
            {/* Spotify Jam Section — Official #1DB954 */}
            <div className="flex flex-col items-center gap-2.5 p-3 rounded-2xl bg-[#1DB954]/[0.06] border border-[#1DB954]/35">
              <button
                type="button"
                onClick={() => setJamModalOpen(true)}
                className="w-full max-w-[144px] rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1DB954] cursor-pointer"
                aria-label="Abrir código QR de Spotify Jam"
              >
                <QrCodeBox
                  value={activeJamUrl || 'https://open.spotify.com'}
                  label="Código QR de Spotify Jam"
                  accentColor="#0B0F15"
                />
              </button>

              <div className="flex items-center justify-center py-1">
                <SpotifyLogoSvg className="w-7 h-7 shrink-0" />
              </div>

              <div className="space-y-0.5 text-center">
                <span className="block text-[11px] text-[#1DB954] font-semibold leading-snug">
                  Cambia o agrega TUS canciones, con TU TELÉFONO
                </span>
                <span className="block text-[10px] text-slate-400 leading-snug">
                  O usa el panel de abajo para cambiar o agregar canciones
                </span>
              </div>
            </div>

            {/* WhatsApp Section — Official #25D366 (Purely Informational, NO button) */}
            <div className="flex flex-col items-center gap-2.5 p-3 rounded-2xl bg-[#25D366]/[0.06] border border-[#25D366]/35 select-none">
              <div className="w-full max-w-[144px] pointer-events-none">
                <QrCodeBox
                  value={whatsappUrl}
                  label="Código QR informativo de WhatsApp"
                  accentColor="#0B0F15"
                />
              </div>

              <div className="inline-flex items-center justify-center gap-2 w-full max-w-[144px] py-2 px-3 text-xs font-bold text-[#25D366] whitespace-nowrap">
                <WhatsAppLogoSvg className="w-4 h-4 shrink-0" />
                <span>WhatsApp</span>
              </div>

              <span className="text-[11px] text-[#25D366]/90 font-medium text-center">
                Escanea para reservas directas
              </span>
            </div>
          </div>

          {/* Vehicle Showcase + Driver Info (Informational) */}
          <div className="grid grid-cols-1 sm:grid-cols-12 items-center gap-3 py-2 border-y border-white/[0.08] select-none">
            <div className="sm:col-span-6 flex items-center justify-center">
              {!suvImgFailed ? (
                <img
                  src="/src/assets/images/suv_executive_1796933539198.jpg"
                  alt={trip.vehicleLabel}
                  referrerPolicy="no-referrer"
                  onError={() => setSuvImgFailed(true)}
                  className="w-full max-h-36 object-cover rounded-xl mix-blend-lighten"
                />
              ) : (
                <div className="w-full h-28 rounded-xl bg-white/5 flex items-center justify-center">
                  <CarEmblemSvg className="w-32 h-12" />
                </div>
              )}
            </div>

            <div className="sm:col-span-6 space-y-1 text-center sm:text-left">
              <p className="font-display text-base font-extrabold italic text-white leading-tight">
                TRASLADOS PRIVADOS
              </p>
              <p className="text-xs font-semibold tracking-wider text-amber-400">
                PRIVATE TRANSFERS
              </p>
              <p className="text-sm font-semibold text-slate-100 pt-1">
                {trip.driverName} · <span className="font-mono-tabular">{trip.driverPhone}</span>
              </p>
              <p className="text-xs text-slate-400">Reserva futuros viajes directamente</p>
            </div>
          </div>

          {/* Clean Amenities Strip (Informational) */}
          <div className="grid grid-cols-3 gap-2 pt-1 text-center select-none">
            <div className="flex flex-col items-center gap-1.5 px-1">
              <WhatsAppLogoSvg className="w-4 h-4" />
              <span className="text-[11px] text-[#25D366] font-medium leading-tight">
                WhatsApp y Reservas
              </span>
            </div>
            <div className="flex flex-col items-center gap-1.5 px-1 border-x border-white/[0.08]">
              <Usb className="w-4 h-4 text-slate-200" />
              <span className="text-[11px] text-slate-300 leading-tight">
                Cargador USB-C y Lightning
              </span>
            </div>
            <div className="flex flex-col items-center gap-1.5 px-1">
              <Snowflake className="w-4 h-4 text-cyan-400" />
              <span className="text-[11px] text-slate-300 leading-tight">
                Aire Acondicionado
              </span>
            </div>
          </div>
        </section>

        {/* Right Column: Purely Informational Black Waze Map with #33CCFF Branding */}
        <div className="lg:col-span-7">
          <LiveNavigationMap trip={trip} />
        </div>
      </main>

      {/* 3. Bottom Infotainment Dock: Spotify Jam Controls (#1DB954) + Waze Trip Summary (#33CCFF) */}
      <footer className="bg-[#080C12] border-t border-white/10">
        <div className="max-w-[1440px] mx-auto px-5 lg:px-8 py-3 flex flex-col lg:flex-row items-center justify-between gap-4">
          {/* Left: Spotify Playback Controls (Play, Pause, Search) — Official #1DB954 */}
          <div className="flex flex-wrap items-center justify-between lg:justify-start gap-4 w-full lg:w-auto">
            <div className="flex items-center gap-3.5 min-w-0">
              {playback?.albumArt ? (
                <img
                  src={playback.albumArt}
                  alt={displayedTitle}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl object-cover border border-[#1DB954]/45 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-[#1DB954]/15 border border-[#1DB954]/40 flex items-center justify-center shrink-0">
                  <SpotifyLogoSvg className="w-7 h-7" />
                </div>
              )}

              <div className="min-w-0 max-w-[230px] sm:max-w-[290px]">
                <span className="block text-[10px] font-bold tracking-wider text-[#1DB954]">
                  {playback?.isPlaying
                    ? 'REPRODUCIENDO EN SPOTIFY'
                    : playback?.title
                      ? 'EN PAUSA · SPOTIFY'
                      : trip.nowPlaying
                        ? 'SONANDO EN SPOTIFY'
                        : 'SPOTIFY · MÚSICA A BORDO'}
                </span>
                <p className="text-sm font-semibold text-white truncate">{displayedTitle}</p>
                <p className="text-xs text-slate-400 truncate">
                  {playbackNotice ? (
                    <span className="text-amber-300">{playbackNotice}</span>
                  ) : (
                    displayedSubtitle
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handlePlaybackCommand('play')}
                disabled={playbackBusy !== null}
                aria-label="Reproducir en Spotify"
                title="Reproducir"
                className={`inline-flex items-center justify-center w-11 h-11 rounded-xl border transition-colors disabled:opacity-50 cursor-pointer ${
                  playback?.isPlaying
                    ? 'bg-[#1DB954] border-[#1DB954] text-[#05070A]'
                    : 'bg-[#1DB954]/15 hover:bg-[#1DB954] border-[#1DB954]/50 text-[#1DB954] hover:text-[#05070A]'
                }`}
              >
                {playbackBusy === 'play' ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Play className="w-5 h-5 fill-current" />
                )}
              </button>

              <button
                type="button"
                onClick={() => handlePlaybackCommand('pause')}
                disabled={playbackBusy !== null}
                aria-label="Pausar Spotify"
                title="Pausar"
                className={`inline-flex items-center justify-center w-11 h-11 rounded-xl border transition-colors disabled:opacity-50 cursor-pointer ${
                  spotifyConnected && playback && !playback.isPlaying
                    ? 'bg-[#1DB954] border-[#1DB954] text-[#05070A]'
                    : 'bg-[#1DB954]/10 hover:bg-[#1DB954]/25 border-[#1DB954]/45 text-[#1DB954]'
                }`}
              >
                {playbackBusy === 'pause' ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Pause className="w-5 h-5 fill-current" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setSearchModalOpen(true)}
                aria-label="Buscar canciones en Spotify"
                className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-xl bg-[#1DB954] hover:bg-[#1ed760] text-[#05070A] text-xs font-bold whitespace-nowrap transition-colors cursor-pointer"
              >
                <Search className="w-4 h-4 shrink-0" />
                <span>Buscar canción</span>
              </button>
            </div>
          </div>

          {/* Right: Informational Waze Trip Summary (#33CCFF) + Volcano Silhouette */}
          <div className="flex items-center justify-between lg:justify-end gap-5 w-full lg:w-auto border-t lg:border-t-0 lg:border-l border-white/10 pt-3 lg:pt-0 lg:pl-6 select-none">
            <div className="min-w-0 max-w-xs">
              <div className="flex items-center gap-2 text-[11px] font-bold tracking-wider text-[#33CCFF]">
                <WazeLogoSvg className="w-4 h-4 shrink-0" />
                <span>VIAJE EN CURSO</span>
                {trip.driverConnected && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                      En vivo
                    </span>
                  </>
                )}
              </div>
              <p className="text-sm font-medium text-white truncate">
                {trip.destinationLabel || 'Destino'} ·{' '}
                <span className="font-mono-tabular text-[#33CCFF]">
                  ETA {formatDurationCompact(trip.routeDurationSeconds)}
                </span>
              </p>
            </div>

            <VolcanoSilhouetteSvg className="w-24 sm:w-28 h-12 shrink-0" />
          </div>
        </div>
      </footer>

      {/* Spotify Jam QR Modal — Official #1DB954 */}
      {jamModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Spotify Jam del viaje"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#0D121B] border border-[#1DB954]/40 p-6 space-y-5 text-center">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <SpotifyLogoSvg className="w-6 h-6 shrink-0" />
                <h2 className="font-display text-lg font-bold text-white">
                  {trip.spotifyJamTitle || 'Spotify Jam a bordo'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setJamModalOpen(false)}
                aria-label="Cerrar"
                className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {hasJam ? (
              <>
                <p className="text-sm text-slate-300">
                  Escanea este código con tu teléfono para cambiar o agregar canciones al Jam del vehículo.
                </p>

                <div className="max-w-[230px] mx-auto p-1 rounded-2xl border border-[#1DB954]/40">
                  <QrCodeBox value={activeJamUrl} size={220} label="QR Spotify Jam" />
                </div>

                <a
                  href={activeJamUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 w-full h-11 rounded-xl bg-[#1DB954] text-[#05070A] font-bold text-sm hover:bg-[#1ed760]"
                >
                  <SpotifyLogoSvg className="w-4 h-4" />
                  <span>Abrir Spotify Jam</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              </>
            ) : (
              <p className="text-sm text-slate-300 py-4">
                El conductor aún no ha configurado el enlace de Spotify Jam para este viaje.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Spotify Song Search & Playback Modal — Official #1DB954 */}
      <SpotifySearchModal
        open={searchModalOpen}
        roomId={trip.roomId}
        connected={spotifyConnected}
        onClose={() => setSearchModalOpen(false)}
        onConnectedChange={(next) => {
          setSpotifyConnected(next);
          if (next) void refreshSpotifyState();
        }}
        onPlaybackAction={() => {
          window.setTimeout(() => {
            void refreshSpotifyState();
          }, 600);
        }}
      />
    </div>
  );
}
