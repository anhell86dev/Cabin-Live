import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  CornerUpLeft,
  CornerUpRight,
  Navigation,
  RotateCcw,
} from 'lucide-react';
import type { TripState } from '../types';
import { WazeLogoSvg } from './BrandArtwork';

interface LiveNavigationMapProps {
  trip: TripState;
}

function formatDistance(meters: number | null): string {
  if (meters === null) return '--';
  if (meters < 1000) return `${Math.round(meters)} m`;
  const km = meters / 1000;
  return km >= 100 ? `${Math.round(km)} km` : `${km.toFixed(1)} km`;
}

function formatDuration(seconds: number | null): string {
  if (seconds === null) return '--';
  const totalMins = Math.max(1, Math.round(seconds / 60));
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs === 0) return `${mins} min`;
  return `${hrs} h ${String(mins).padStart(2, '0')} m`;
}

function formatArrivalTime(seconds: number | null): string {
  if (seconds === null) return '--:--';
  const arrival = new Date(Date.now() + seconds * 1000);
  return arrival.toLocaleTimeString('es-GT', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function renderTurnIcon(type?: string, modifier?: string) {
  if (modifier?.includes('left')) return <CornerUpLeft className="w-7 h-7 text-[#33CCFF] shrink-0" />;
  if (modifier?.includes('right')) return <CornerUpRight className="w-7 h-7 text-[#33CCFF] shrink-0" />;
  if (modifier === 'uturn') return <RotateCcw className="w-7 h-7 text-[#33CCFF] shrink-0" />;
  if (type === 'arrive') return <Navigation className="w-7 h-7 text-[#33CCFF] shrink-0" />;
  return <ArrowUp className="w-7 h-7 text-[#33CCFF] shrink-0" />;
}

export function LiveNavigationMap({ trip }: LiveNavigationMapProps) {
  const centerCoords = useMemo(() => {
    if (trip.gps) return { lat: trip.gps.lat, lng: trip.gps.lng };
    if (trip.destinationCoords) return trip.destinationCoords;
    return { lat: 14.6349, lng: -90.5069 };
  }, [trip.gps, trip.destinationCoords]);

  const wazeEmbedUrl = useMemo(() => {
    const lat = centerCoords.lat.toFixed(5);
    const lng = centerCoords.lng.toFixed(5);
    return `https://embed.waze.com/iframe?zoom=15&lat=${lat}&lon=${lng}&ct=livemap`;
  }, [centerCoords]);

  const statusLabel =
    trip.status === 'in_progress'
      ? 'VIAJE EN CURSO'
      : trip.status === 'pickup'
        ? 'EN CAMINO A RECOGERTE'
        : trip.status === 'arrived'
          ? 'LLEGANDO AL DESTINO'
          : 'LISTO PARA INICIAR';

  return (
    <section
      aria-label="Mapa informativo Waze en vivo"
      className="relative flex flex-col justify-between h-full min-h-[360px] lg:min-h-[440px] rounded-2xl bg-[#05070A] border border-[#33CCFF]/30 overflow-hidden select-none"
    >
      {/* Top Waze Official Colored Turn-by-Turn Banner + Speed (Non-interactive) */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-3 p-3.5 bg-[#05070A]/95 border-b border-[#33CCFF]/20">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-11 h-11 rounded-xl bg-[#33CCFF]/15 border border-[#33CCFF]/40 flex items-center justify-center shrink-0">
            {renderTurnIcon(trip.nextStep?.maneuverType, trip.nextStep?.maneuverModifier)}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wide">
              <span className="inline-flex items-center gap-1.5 text-[#33CCFF]">
                <WazeLogoSvg className="w-4 h-4 shrink-0" />
                <span>Waze</span>
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="text-amber-400">{statusLabel}</span>
              {trip.nextStep && (
                <>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="font-mono-tabular text-[#33CCFF]">
                    {formatDistance(trip.nextStep.distanceMeters)}
                  </span>
                </>
              )}
            </div>
            <p className="text-sm sm:text-base font-semibold text-white truncate">
              {trip.nextStep?.instruction ||
                (trip.destinationLabel
                  ? `Hacia ${trip.destinationLabel}`
                  : 'Esperando ruta desde el teléfono del conductor')}
            </p>
          </div>
        </div>

        <div className="px-3 py-1.5 rounded-xl bg-[#33CCFF]/10 border border-[#33CCFF]/30 text-right shrink-0">
          <span className="block font-mono-tabular text-lg font-bold leading-none text-white">
            {trip.gps ? trip.gps.speedKmh : 0}
          </span>
          <span className="block text-[10px] text-[#33CCFF] mt-0.5">km/h</span>
        </div>
      </div>

      {/* Central Non-Interactive Dark/Black Waze Live Map Viewport */}
      <div className="relative flex-1 w-full min-h-[240px] bg-[#05070A] overflow-hidden pointer-events-none">
        <iframe
          title="Mapa informativo Waze"
          src={wazeEmbedUrl}
          tabIndex={-1}
          aria-hidden="true"
          className="w-full h-full min-h-[260px] border-0 bg-[#05070A] pointer-events-none [filter:invert(92%)_hue-rotate(180deg)_brightness(0.88)_contrast(1.12)_saturate(1.15)]"
        />

        {/* Dark edge vignette blending iframe cleanly into pure black frame */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 shadow-[inset_0_0_24px_rgba(5,7,10,0.9)]"
        />

        {/* Waze Alert Banner synced from Driver Phone */}
        {trip.wazeAlert && trip.wazeAlert.type !== 'clear' && (
          <div className="absolute left-3 top-3 z-10 flex items-center gap-2 px-3 py-2 rounded-xl bg-black/90 border border-[#33CCFF]/50">
            <AlertTriangle className="w-4 h-4 text-[#33CCFF] shrink-0" />
            <span className="text-xs font-medium text-white">
              Alerta Waze: {trip.wazeAlert.label}
            </span>
          </div>
        )}
      </div>

      {/* Bottom Informational ETA / Distance Strip */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-4 px-4 py-3 bg-[#05070A] border-t border-[#33CCFF]/20">
        <div className="flex items-center gap-6">
          <div>
            <span className="block text-[11px] text-slate-400">Llegada</span>
            <span className="font-mono-tabular text-base font-bold text-white">
              {formatArrivalTime(trip.routeDurationSeconds)}
            </span>
          </div>
          <div className="h-7 w-px bg-white/10" aria-hidden="true" />
          <div>
            <span className="block text-[11px] text-slate-400">Tiempo</span>
            <span className="font-mono-tabular text-base font-bold text-[#33CCFF]">
              {formatDuration(trip.routeDurationSeconds)}
            </span>
          </div>
          <div className="h-7 w-px bg-white/10" aria-hidden="true" />
          <div>
            <span className="block text-[11px] text-slate-400">Distancia</span>
            <span className="font-mono-tabular text-base font-bold text-slate-100">
              {formatDistance(trip.routeDistanceMeters)}
            </span>
          </div>
        </div>

        <div className="text-right min-w-0 max-w-xs">
          <span className="block text-[11px] text-slate-400">Ubicación GPS</span>
          <span className="block font-mono-tabular text-xs text-[#33CCFF] truncate">
            {trip.gps
              ? `${trip.gps.lat.toFixed(4)}, ${trip.gps.lng.toFixed(4)}`
              : 'Sin señal GPS del conductor'}
          </span>
        </div>
      </div>
    </section>
  );
}
