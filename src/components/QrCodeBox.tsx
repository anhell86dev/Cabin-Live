import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeBoxProps {
  value: string;
  size?: number;
  label: string;
  accentColor?: string;
}

export function QrCodeBox({ value, size = 148, label, accentColor = '#0B0F15' }: QrCodeBoxProps) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(value || 'https://open.spotify.com', {
      width: size * 2,
      margin: 1,
      color: {
        dark: accentColor,
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [value, size, accentColor]);

  return (
    <div className="bg-white rounded-xl p-2 flex items-center justify-center shadow-sm">
      {dataUrl ? (
        <img
          src={dataUrl}
          alt={label}
          width={size}
          height={size}
          referrerPolicy="no-referrer"
          className="w-full h-auto aspect-square object-contain rounded-lg"
        />
      ) : (
        <div
          className="w-full aspect-square bg-slate-100 rounded-lg flex items-center justify-center text-xs text-slate-500"
          aria-label={label}
        >
          QR
        </div>
      )}
    </div>
  );
}
