import React, { useEffect, useRef, useState } from 'react';
import { Camera, Check, Image as ImageIcon, RefreshCw, RotateCw, X } from 'lucide-react';

function compressImageToJpeg(source: HTMLVideoElement | HTMLImageElement, rotateDeg = 0): string {
  const srcW = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const srcH = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
  const maxDim = 960;
  const scale = Math.min(1, maxDim / Math.max(srcW || 640, srcH || 480));
  const w = Math.round((srcW || 640) * scale);
  const h = Math.round((srcH || 480) * scale);

  const canvas = document.createElement('canvas');
  const rad = (rotateDeg * Math.PI) / 180;
  if (rotateDeg % 180 !== 0) {
    canvas.width = h;
    canvas.height = w;
  } else {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(rad);
  ctx.drawImage(source, -w / 2, -h / 2, w, h);
  return canvas.toDataURL('image/jpeg', 0.78);
}

export function CameraCapture({
  value,
  onChange,
  allowGalleryUpload = false,
}: {
  value: string | null;
  onChange: (dataUrl: string | null) => void;
  allowGalleryUpload?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [rotation, setRotation] = useState(0);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const openLiveCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('الكاميرا المباشرة غير مدعومة في هذا المتصفح — يمكنك استخدام زر التقاط الكاميرا أدناه.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setCameraError('تعذر فتح الكاميرا المباشرة (تحقق من صلاحية الكاميرا). يمكنك استخدام التقاط كاميرا الجهاز أدناه.');
    }
  };

  const captureFromVideo = () => {
    if (!videoRef.current) return;
    const dataUrl = compressImageToJpeg(videoRef.current, 0);
    setRotation(0);
    onChange(dataUrl);
    stopCamera();
  };

  const handleFileCapture = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const compressed = compressImageToJpeg(img, 0);
        setRotation(0);
        onChange(compressed);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRotatePreview = () => {
    if (!value) return;
    const img = new Image();
    img.onload = () => {
      const rotated = compressImageToJpeg(img, 90);
      setRotation((r) => (r + 90) % 360);
      onChange(rotated);
    };
    img.src = value;
  };

  return (
    <div className="space-y-3">
      {cameraOpen && (
        <div className="rounded-2xl overflow-hidden bg-black border border-stone-300/80 dark:border-white/[0.12] relative">
          <video ref={videoRef} playsInline muted className="w-full h-64 object-cover" />
          <div className="p-3 bg-neutral-950/90 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-neutral-800 text-neutral-200 text-xs font-medium cursor-pointer"
            >
              <X className="w-4 h-4" /> إغلاق
            </button>
            <button
              type="button"
              onClick={captureFromVideo}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl ringo-btn-crimson text-xs font-bold cursor-pointer"
            >
              <Camera className="w-4 h-4" /> التقاط الصورة الآن
            </button>
          </div>
        </div>
      )}

      {!cameraOpen && value && (
        <div className="space-y-2">
          <div className="rounded-2xl overflow-hidden border border-stone-200/80 dark:border-white/[0.08] bg-neutral-950">
            <img
              src={value}
              alt="معاينة صورة إثبات الزيارة"
              className="w-full h-56 object-contain"
              data-rotation={rotation}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              <Check className="w-4 h-4" /> تم تأكيد صورة الزيارة
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRotatePreview}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-stone-200/90 dark:border-white/[0.11] text-xs font-medium cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" /> تدوير
              </button>
              <button
                type="button"
                onClick={() => {
                  onChange(null);
                  openLiveCamera();
                }}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#C69214]/45 dark:border-[#E5B84B]/35 text-[#B91C2E] dark:text-[#E5B84B] text-xs font-semibold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> إعادة الالتقاط
              </button>
              <button
                type="button"
                onClick={() => onChange(null)}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-stone-200/90 dark:border-white/[0.11] text-stone-600 dark:text-stone-300 text-xs font-semibold cursor-pointer"
              >
                <X className="w-3.5 h-3.5" /> إزالة
              </button>
            </div>
          </div>
        </div>
      )}

      {!cameraOpen && !value && (
        <div className="p-5 rounded-2xl border-2 border-dashed border-[#C69214]/35 dark:border-[#E5B84B]/25 bg-[#FAF8F4] dark:bg-white/[0.03] text-center space-y-3">
          <Camera className="w-8 h-8 text-[#C69214] mx-auto" />
          <div>
            <p className="text-xs font-bold text-stone-800 dark:text-stone-200">
              صورة إثبات الزيارة (اختيارية حالياً)
            </p>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
              يمكنك إرسال المسح بدون صورة حالياً أو التقاط صورة إثبات اختيارياً من الكاميرا
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={openLiveCamera}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl ringo-btn-crimson text-xs font-bold cursor-pointer"
            >
              <Camera className="w-4 h-4" /> فتح الكاميرا المباشرة
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-stone-300/80 dark:border-white/[0.12] text-stone-700 dark:text-stone-200 text-xs font-semibold cursor-pointer"
            >
              {allowGalleryUpload ? <ImageIcon className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
              {allowGalleryUpload ? 'اختيار من المعرض / الكاميرا' : 'كاميرا النظام'}
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture={allowGalleryUpload ? undefined : 'environment'}
            onChange={handleFileCapture}
            className="hidden"
          />
          {cameraError && (
            <p className="text-[11px] text-amber-700 dark:text-amber-400">{cameraError}</p>
          )}
        </div>
      )}
    </div>
  );
}
