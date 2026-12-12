export type TripStatus = 'waiting' | 'pickup' | 'in_progress' | 'arrived';

export interface GpsPosition {
  lat: number;
  lng: number;
  speedKmh: number;
  heading: number | null;
  accuracy: number | null;
  updatedAt: number;
}

export interface RouteStep {
  instruction: string;
  roadName: string;
  distanceMeters: number;
  durationSeconds: number;
  maneuverType: string;
  maneuverModifier?: string;
  location: [number, number];
}

export interface WazeAlert {
  id: string;
  type: 'traffic' | 'police' | 'hazard' | 'construction' | 'clear';
  label: string;
  timestamp: number;
}

export interface TripState {
  roomId: string;
  driverName: string;
  driverPhone: string;
  vehicleLabel: string;
  spotifyJamUrl: string;
  spotifyJamTitle: string;
  passengerName: string;
  status: TripStatus;
  originLabel: string;
  destinationLabel: string;
  destinationCoords: { lat: number; lng: number } | null;
  gps: GpsPosition | null;
  routeGeometry: Array<[number, number]>;
  routeDistanceMeters: number | null;
  routeDurationSeconds: number | null;
  nextStep: RouteStep | null;
  wazeAlert: WazeAlert | null;
  driverConnected: boolean;
  nowPlaying?: {
    title: string;
    artist: string;
    updatedAt: number;
  } | null;
  lastAutoNotification?: {
    app: string;
    summary: string;
    receivedAt: number;
  } | null;
  updatedAt: number;
}

export interface GeocodePlace {
  label: string;
  shortLabel: string;
  lat: number;
  lng: number;
}

export interface SpotifyTrack {
  id: string;
  uri: string;
  name: string;
  artists: string;
  album: string;
  albumArt: string | null;
  durationMs: number;
}

export interface SpotifyPlaybackState {
  connected: boolean;
  isPlaying: boolean;
  hasActiveDevice: boolean;
  deviceName: string | null;
  title: string | null;
  artist: string | null;
  albumArt: string | null;
  trackUri: string | null;
}

export type WsClientMessage =
  | { type: 'gps:update'; gps: Omit<GpsPosition, 'updatedAt'> }
  | {
      type: 'trip:update';
      patch: Partial<
        Pick<
          TripState,
          | 'driverName'
          | 'driverPhone'
          | 'vehicleLabel'
          | 'spotifyJamUrl'
          | 'spotifyJamTitle'
          | 'passengerName'
          | 'status'
          | 'originLabel'
          | 'destinationLabel'
          | 'destinationCoords'
          | 'routeGeometry'
          | 'routeDistanceMeters'
          | 'routeDurationSeconds'
          | 'nextStep'
          | 'wazeAlert'
        >
      >;
    };

export type WsServerMessage =
  | { type: 'room:init'; state: TripState }
  | { type: 'room:state'; state: TripState }
  | { type: 'room:error'; message: string };
