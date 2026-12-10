export function CarEmblemSvg({ className = 'w-24 h-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 180 54"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M12 37C24 27 48 11 77 10C102 9 124 16 146 26C158 29 169 33 172 38"
        stroke="url(#carRoofGrad)"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M28 33C48 21 71 15 95 16C114 17 128 23 139 30"
        stroke="#E2E8F0"
        strokeWidth="1.8"
        strokeLinecap="round"
        opacity="0.7"
      />
      <path
        d="M6 41H174"
        stroke="url(#goldHorizon)"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <defs>
        <linearGradient id="carRoofGrad" x1="12" y1="37" x2="172" y2="37" gradientUnits="userSpaceOnUse">
          <stop stopColor="#94A3B8" />
          <stop offset="0.45" stopColor="#F8FAFC" />
          <stop offset="1" stopColor="#FACC15" />
        </linearGradient>
        <linearGradient id="goldHorizon" x1="6" y1="41" x2="174" y2="41" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FACC15" stopOpacity="0" />
          <stop offset="0.25" stopColor="#FACC15" stopOpacity="0.9" />
          <stop offset="0.75" stopColor="#FACC15" stopOpacity="0.9" />
          <stop offset="1" stopColor="#FACC15" stopOpacity="0" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function VolcanoSilhouetteSvg({ className = 'w-32 h-14' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 220 90"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M8 82C36 74 58 60 79 34C87 24 94 14 101 11C106 9 112 12 117 11C122 10 128 16 135 28C154 57 179 73 212 82"
        stroke="#F8FAFC"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.9"
      />
      <path
        d="M101 12L86 44M111 12L107 49M118 14L133 46M83 41C68 58 49 71 27 79M138 44C156 61 177 73 197 80"
        stroke="#94A3B8"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.55"
      />
      <path
        d="M4 84H216"
        stroke="#F8FAFC"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.35"
      />
    </svg>
  );
}

export function SpotifyLogoSvg({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="11" fill="#1DB954" />
      <path
        d="M16.95 16.25a.69.69 0 0 1-.95.23c-2.6-1.59-5.87-1.95-9.73-1.07a.69.69 0 1 1-.31-1.35c4.22-.96 7.84-.55 10.76 1.24.33.2.43.63.23.95zm1.36-2.94a.86.86 0 0 1-1.18.28c-2.98-1.83-7.52-2.36-11.04-1.29a.86.86 0 1 1-.5-1.65c4.02-1.22 9.02-.63 12.44 1.48.4.25.53.78.28 1.18zm.12-3.06c-3.57-2.12-9.46-2.31-12.87-1.28a1.03 1.03 0 1 1-.6-1.97c3.91-1.19 10.42-.96 14.53 1.48a1.03 1.03 0 0 1-1.06 1.77z"
        fill="#05070A"
      />
    </svg>
  );
}

export function WhatsAppLogoSvg({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="11" fill="#25D366" />
      <path
        d="M16.85 14.37c-.26-.13-1.55-.76-1.79-.85-.24-.09-.42-.13-.59.13-.18.26-.68.85-.83 1.03-.15.17-.31.2-.57.07-.26-.13-1.11-.41-2.12-1.31-.78-.7-1.31-1.56-1.46-1.82-.15-.26-.02-.4.11-.53.12-.12.26-.31.39-.46.13-.15.18-.26.26-.44.09-.17.04-.33-.02-.46-.07-.13-.59-1.42-.81-1.95-.21-.51-.43-.44-.59-.45h-.5c-.18 0-.46.07-.7.33-.24.26-.92.9-.92 2.19 0 1.29.94 2.54 1.07 2.71.13.18 1.85 2.82 4.48 3.96.63.27 1.11.43 1.49.55.63.2 1.2.17 1.65.1.5-.07 1.55-.63 1.77-1.25.22-.61.22-1.14.15-1.25-.06-.1-.24-.17-.5-.3z"
        fill="#FFFFFF"
      />
      <path
        d="M12 5.2a6.8 6.8 0 0 0-5.88 10.2l-.76 2.77 2.84-.74A6.8 6.8 0 1 0 12 5.2z"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function WazeLogoSvg({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="11" fill="#33CCFF" />
      <path
        d="M12.6 5.6c3.7 0 6.4 2.55 6.4 5.75 0 2.55-1.75 4.7-4.25 5.42a1.75 1.75 0 0 1-3.35.18h-.9a1.75 1.75 0 0 1-3.3-.25C5.75 16 5 14.9 5 13.75c0-.48.4-.85.88-.85h.6c.22-3.85 2.78-7.3 6.12-7.3z"
        fill="#FFFFFF"
        stroke="#05070A"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <circle cx="11.1" cy="10.4" r="0.95" fill="#05070A" />
      <circle cx="14.7" cy="10.4" r="0.95" fill="#05070A" />
      <path
        d="M10.8 12.6c.7.9 2.9.9 3.6 0"
        fill="none"
        stroke="#05070A"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <circle cx="8.9" cy="16.9" r="1.25" fill="#05070A" />
      <circle cx="14.5" cy="16.9" r="1.25" fill="#05070A" />
    </svg>
  );
}
