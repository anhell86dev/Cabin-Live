import { useEffect, useState } from 'react';
import { Check, ListPlus, Loader2, Music, Play, Search, X } from 'lucide-react';
import type { SpotifyTrack } from '../types';
import { SpotifyLogoSvg } from './BrandArtwork';
import { SpotifyConnectButton } from './SpotifyConnectButton';

interface SpotifySearchModalProps {
  open: boolean;
  roomId: string;
  connected: boolean;
  onClose: () => void;
  onConnectedChange: (connected: boolean) => void;
  onPlaybackAction: () => void;
}

function formatTrackDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function SpotifySearchModal({
  open,
  roomId,
  connected,
  onClose,
  onConnectedChange,
  onPlaybackAction,
}: SpotifySearchModalProps) {
  const [query, setQuery] = useState('');
  const [tracks, setTracks] = useState<SpotifyTrack[]>([]);
  const [searching, setSearching] = useState(false);
  const [actionTrackId, setActionTrackId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setFeedback(null);
  }, [open]);

  useEffect(() => {
    if (!open || !connected) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setTracks([]);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setFeedback(null);
      try {
        const params = new URLSearchParams({ q: trimmed });
        if (roomId) params.set('room', roomId);
        const resp = await fetch(`/api/spotify/search?${params.toString()}`, {
          credentials: 'include',
          signal: controller.signal,
        });
        const data = (await resp.json()) as { tracks?: SpotifyTrack[]; error?: string };
        if (!resp.ok) {
          if (resp.status === 401) onConnectedChange(false);
          throw new Error(data.error || 'No se pudo buscar en Spotify');
        }
        setTracks(data.tracks || []);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setFeedback({
            type: 'error',
            text: err instanceof Error ? err.message : 'Error buscando en Spotify',
          });
        }
      } finally {
        setSearching(false);
      }
    }, 320);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, open, connected, roomId, onConnectedChange]);

  if (!open) return null;

  const handleTrackAction = async (track: SpotifyTrack, mode: 'play' | 'queue') => {
    setActionTrackId(`${mode}:${track.id}`);
    setFeedback(null);
    try {
      const endpoint = mode === 'play' ? '/api/spotify/play' : '/api/spotify/queue';
      const resp = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trackUri: track.uri, room: roomId }),
      });
      const data = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok) {
        if (resp.status === 401) onConnectedChange(false);
        throw new Error(data.error || 'Spotify no pudo completar la acción');
      }

      setFeedback({
        type: 'ok',
        text:
          mode === 'play'
            ? `Reproduciendo "${track.name}" en Spotify`
            : `"${track.name}" agregada a la cola`,
      });
      onPlaybackAction();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al enviar la canción a Spotify',
      });
    } finally {
      setActionTrackId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Buscar canciones en Spotify"
    >
      <div className="w-full max-w-xl max-h-[85vh] rounded-2xl bg-[#0D121B] border border-[#1DB954]/45 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <SpotifyLogoSvg className="w-6 h-6 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-white truncate">
                Buscar canciones en Spotify
              </h2>
              <p className="text-xs text-slate-400 truncate">
                Reproduce al instante o agrega canciones a la cola del viaje
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar buscador de Spotify"
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 flex-1 overflow-y-auto space-y-4">
          {!connected ? (
            <div className="py-6 px-4 rounded-2xl bg-[#1DB954]/[0.06] border border-[#1DB954]/30 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[#1DB954]/15 border border-[#1DB954]/40 flex items-center justify-center">
                <SpotifyLogoSvg className="w-8 h-8" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-base font-bold text-white">
                  Conecta tu cuenta de Spotify
                </h3>
                <p className="text-xs text-slate-300 max-w-sm mx-auto leading-relaxed">
                  Vincula Spotify una sola vez para buscar canciones nuevas, agregarlas a la cola y usar Play/Pausa desde esta pantalla.
                </p>
              </div>
              <div className="max-w-xs mx-auto">
                <SpotifyConnectButton
                  roomId={roomId}
                  connected={false}
                  onStatusChange={onConnectedChange}
                />
              </div>
            </div>
          ) : (
            <>
              {/* Search Bar */}
              <div className="relative">
                <Search className="w-4 h-4 text-[#1DB954] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Escribe el nombre de una canción o artista..."
                  autoFocus
                  className="w-full h-12 pl-10 pr-10 rounded-xl bg-white/5 border border-[#1DB954]/40 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#1DB954]"
                />
                {searching && (
                  <Loader2 className="w-4 h-4 text-[#1DB954] animate-spin absolute right-3.5 top-1/2 -translate-y-1/2" />
                )}
              </div>

              {feedback && (
                <div
                  role="status"
                  className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-medium border ${
                    feedback.type === 'ok'
                      ? 'bg-[#1DB954]/15 border-[#1DB954]/40 text-[#1DB954]'
                      : 'bg-rose-500/10 border-rose-500/35 text-rose-300'
                  }`}
                >
                  {feedback.type === 'ok' && <Check className="w-4 h-4 shrink-0" />}
                  <span>{feedback.text}</span>
                </div>
              )}

              {/* Results */}
              {tracks.length > 0 ? (
                <ul className="space-y-2">
                  {tracks.map((track) => {
                    const isPlayingAction = actionTrackId === `play:${track.id}`;
                    const isQueueAction = actionTrackId === `queue:${track.id}`;
                    return (
                      <li
                        key={track.id}
                        className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white/[0.04] border border-white/10 hover:border-[#1DB954]/40 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {track.albumArt ? (
                            <img
                              src={track.albumArt}
                              alt={track.album || track.name}
                              referrerPolicy="no-referrer"
                              className="w-12 h-12 rounded-lg object-cover shrink-0 bg-white/5"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-lg bg-[#1DB954]/15 flex items-center justify-center shrink-0">
                              <Music className="w-5 h-5 text-[#1DB954]" />
                            </div>
                          )}

                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-white truncate">{track.name}</p>
                            <p className="text-xs text-slate-400 truncate">
                              {track.artists} ·{' '}
                              <span className="font-mono-tabular">
                                {formatTrackDuration(track.durationMs)}
                              </span>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleTrackAction(track, 'queue')}
                            disabled={actionTrackId !== null}
                            title="Agregar a la cola"
                            aria-label={`Agregar ${track.name} a la cola`}
                            className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200 disabled:opacity-50 cursor-pointer"
                          >
                            {isQueueAction ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <ListPlus className="w-4 h-4 text-[#1DB954]" />
                            )}
                            <span className="hidden sm:inline">Cola</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleTrackAction(track, 'play')}
                            disabled={actionTrackId !== null}
                            title="Reproducir ahora"
                            aria-label={`Reproducir ${track.name}`}
                            className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#1DB954] hover:bg-[#1ed760] text-[#05070A] disabled:opacity-50 cursor-pointer"
                          >
                            {isPlayingAction ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Play className="w-4 h-4 fill-current" />
                            )}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : query.trim().length >= 2 && !searching ? (
                <p className="text-center text-xs text-slate-400 py-8">
                  No encontramos canciones para &ldquo;{query.trim()}&rdquo;.
                </p>
              ) : (
                <div className="text-center py-8 space-y-2">
                  <Search className="w-8 h-8 text-[#1DB954]/60 mx-auto" />
                  <p className="text-xs text-slate-400">
                    Busca cualquier canción o artista en Spotify para reproducirla o agregarla a la cola.
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
