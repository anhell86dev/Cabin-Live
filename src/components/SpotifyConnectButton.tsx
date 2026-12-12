import { useEffect, useRef, useState } from 'react';
import { Loader2, LogOut } from 'lucide-react';
import { isTrustedOAuthOrigin } from '../lib/oauthOrigin';
import { SpotifyLogoSvg } from './BrandArtwork';

interface SpotifyConnectButtonProps {
  roomId: string;
  driverKey?: string | null;
  connected: boolean;
  onStatusChange: (connected: boolean) => void;
  compact?: boolean;
}

export function SpotifyConnectButton({
  roomId,
  driverKey,
  connected,
  onStatusChange,
  compact = false,
}: SpotifyConnectButtonProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setBusy(false);
        setError(null);
        onStatusChange(true);
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setBusy(false);
        setError(
          typeof event.data.error === 'string'
            ? event.data.error
            : 'No se pudo conectar con Spotify.',
        );
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [onStatusChange]);

  const handleConnect = async () => {
    setError(null);
    setBusy(true);
    try {
      const urlPath = roomId
        ? `/api/auth/url?room=${encodeURIComponent(roomId)}`
        : '/api/auth/url';
      const headers: Record<string, string> = {};
      if (driverKey) headers['x-driver-key'] = driverKey;

      const resp = await fetch(urlPath, { credentials: 'include', headers });
      const data = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        throw new Error(data.error || 'No se pudo obtener el enlace de Spotify.');
      }

      const popup = window.open(data.url, 'spotify_oauth_popup', 'width=560,height=720');
      if (!popup) {
        setBusy(false);
        setError('Permite las ventanas emergentes (popups) para conectar Spotify.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setBusy(false);
        try {
          const statusPath = roomId
            ? `/api/auth/status?room=${encodeURIComponent(roomId)}`
            : '/api/auth/status';
          const statusRes = await fetch(statusPath, { credentials: 'include' });
          if (statusRes.ok) {
            const statusData = (await statusRes.json()) as { connected?: boolean };
            if (statusData.connected) {
              onStatusChange(true);
            }
          }
        } catch {
          // Ignore transient status polling errors
        }
      }, 500);
    } catch (err) {
      setBusy(false);
      setError(err instanceof Error ? err.message : 'Error conectando Spotify');
    }
  };

  const handleDisconnect = async () => {
    setError(null);
    setBusy(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (driverKey) headers['x-driver-key'] = driverKey;
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify(roomId ? { room: roomId } : {}),
      });
      onStatusChange(false);
    } catch {
      setError('No se pudo desconectar Spotify.');
    } finally {
      setBusy(false);
    }
  };

  if (connected) {
    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#1DB954]">
            <span className="w-2 h-2 rounded-full bg-[#1DB954]" aria-hidden="true" />
            Spotify conectado
          </span>
          <button
            type="button"
            onClick={handleDisconnect}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-300 disabled:opacity-50 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Desconectar</span>
          </button>
        </div>
        {error && (
          <p role="alert" className="text-xs text-rose-400">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={handleConnect}
        disabled={busy}
        className={`inline-flex items-center justify-center gap-2 rounded-xl bg-[#1DB954] hover:bg-[#1ed760] text-[#05070A] font-bold transition-colors disabled:opacity-60 cursor-pointer ${
          compact ? 'px-4 min-h-[42px] text-xs' : 'w-full min-h-[46px] px-4 text-sm'
        }`}
      >
        {busy ? (
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
        ) : (
          <SpotifyLogoSvg className="w-4 h-4 shrink-0" />
        )}
        <span>{busy ? 'Conectando Spotify...' : 'Conectar con Spotify'}</span>
      </button>
      {error && (
        <p role="alert" className="text-xs text-rose-400 text-left">
          {error}
        </p>
      )}
    </div>
  );
}
