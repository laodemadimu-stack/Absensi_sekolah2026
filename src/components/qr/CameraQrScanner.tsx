import React, { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, CameraOff, Keyboard, RefreshCw } from 'lucide-react';

interface CameraQrScannerProps {
  onScanToken: (token: string) => void;
  disabled?: boolean;
  placeholder?: string;
}

export const CameraQrScanner: React.FC<CameraQrScannerProps> = ({
  onScanToken,
  disabled = false,
  placeholder = 'Atau tempel/ketik token QR lalu tekan Enter...',
}) => {
  const containerId = useId().replace(/:/g, '');
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ token: string; at: number }>({ token: '', at: 0 });
  const onScanRef = useRef(onScanToken);
  onScanRef.current = onScanToken;

  const [isScanning, setIsScanning] = useState(false);
  const [cameras, setCameras] = useState<{ id: string; label: string }[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualToken, setManualToken] = useState('');

  useEffect(() => {
    Html5Qrcode.getCameras()
      .then((devices) => {
        if (devices && devices.length > 0) {
          setCameras(devices.map((d) => ({ id: d.id, label: d.label || 'Kamera' })));
          // Prioritaskan kamera belakang
          const rear = devices.find((d) =>
            /back|rear|environment|belakang/i.test(d.label || '')
          );
          setSelectedCameraId(rear ? rear.id : devices[0].id);
        }
      })
      .catch(() => {
        // Kamera akan diminta saat tombol Mulai Kamera ditekan
      });

    return () => {
      if (scannerRef.current) {
        scannerRef.current
          .stop()
          .then(() => scannerRef.current?.clear())
          .catch(() => {});
      }
    };
  }, []);

  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {
        // abaikan jika sudah berhenti
      }
      scannerRef.current = null;
    }
    setIsScanning(false);
  };

  const startCamera = async () => {
    if (disabled) return;
    setCameraError(null);
    await stopCamera();

    try {
      const qr = new Html5Qrcode(containerId);
      scannerRef.current = qr;
      const config = { fps: 10, qrbox: { width: 240, height: 240 }, aspectRatio: 1.0 };

      const cameraArg = selectedCameraId
        ? selectedCameraId
        : { facingMode: 'environment' as const };

      await qr.start(
        cameraArg,
        config,
        (decodedText) => {
          const clean = decodedText.trim();
          if (!clean) return;
          const now = Date.now();
          if (clean === lastScanRef.current.token && now - lastScanRef.current.at < 2800) {
            return;
          }
          lastScanRef.current = { token: clean, at: now };
          onScanRef.current(clean);
        },
        () => {
          // frame tanpa QR, abaikan
        }
      );

      setIsScanning(true);
    } catch (err) {
      setIsScanning(false);
      setCameraError(
        err instanceof Error
          ? `Kamera tidak dapat diakses: ${err.message}`
          : 'Kamera tidak dapat diakses. Pastikan izin kamera diberikan.'
      );
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualToken.trim();
    if (!trimmed || disabled) return;
    onScanToken(trimmed);
    setManualToken('');
  };

  return (
    <div className="space-y-4">
      {/* Kontrol Kamera */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
          {cameras.length > 1 && (
            <select
              value={selectedCameraId}
              onChange={(e) => setSelectedCameraId(e.target.value)}
              disabled={isScanning}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 min-h-[40px] max-w-full truncate"
            >
              {cameras.map((cam) => (
                <option key={cam.id} value={cam.id}>
                  {cam.label}
                </option>
              ))}
            </select>
          )}
        </div>

        {!isScanning ? (
          <button
            type="button"
            onClick={startCamera}
            disabled={disabled}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:bg-slate-300 min-h-[42px]"
          >
            <Camera className="h-4 w-4" />
            <span>Aktifkan Kamera Scan</span>
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={startCamera}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 min-h-[42px]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Muat Ulang</span>
            </button>
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 min-h-[42px]"
            >
              <CameraOff className="h-4 w-4" />
              <span>Matikan Kamera</span>
            </button>
          </div>
        )}
      </div>

      {cameraError && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
          {cameraError}
        </div>
      )}

      {/* Viewport Kamera */}
      <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-950 min-h-[260px] flex items-center justify-center">
        <div id={containerId} className="w-full" />
        {!isScanning && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-slate-400">
            <Camera className="h-10 w-10 text-slate-600 mb-2" />
            <p className="text-sm font-semibold text-slate-200">Kamera Belum Aktif</p>
            <p className="mt-1 text-xs text-slate-400 max-w-xs">
              Tekan &quot;Aktifkan Kamera Scan&quot; untuk memindai kartu QR atau gunakan alat
              scanner USB / input token manual di bawah.
            </p>
          </div>
        )}
      </div>

      {/* Input Scanner USB / Token Manual */}
      <form onSubmit={handleManualSubmit} className="flex items-center gap-2">
        <div className="relative flex-1">
          <Keyboard className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={manualToken}
            onChange={(e) => setManualToken(e.target.value)}
            placeholder={placeholder}
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2.5 text-xs font-mono min-h-[42px]"
            disabled={disabled}
          />
        </div>
        <button
          type="submit"
          disabled={disabled || !manualToken.trim()}
          className="rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:bg-slate-300 min-h-[42px] whitespace-nowrap"
        >
          Proses Token
        </button>
      </form>
    </div>
  );
};
