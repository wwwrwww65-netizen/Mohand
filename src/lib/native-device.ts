import { Capacitor, registerPlugin } from '@capacitor/core';

export interface LocationStatusResult {
  permissionGranted: boolean;
  gpsEnabled: boolean;
  networkEnabled: boolean;
  locationEnabled: boolean;
}

export interface NativeCoordinateResult {
  lat: number;
  lng: number;
  accuracy?: number;
}

export interface SaveFileResult {
  saved: boolean;
  fileName: string;
  displayPath: string;
  internalPath?: string;
}

export interface ShareFileResult {
  shared: boolean;
  fileName: string;
}

interface RingoDevicePluginInterface {
  checkLocationStatus(): Promise<LocationStatusResult>;
  requestLocationPermission(): Promise<LocationStatusResult>;
  openLocationSettings(): Promise<LocationStatusResult>;
  getCurrentLocation(): Promise<NativeCoordinateResult>;
  saveFileToStorage(options: {
    fileName: string;
    base64Data: string;
    mimeType: string;
    subFolder?: string;
  }): Promise<SaveFileResult>;
  shareFile(options: {
    fileName: string;
    base64Data: string;
    mimeType: string;
    title?: string;
    targetApp?: 'whatsapp' | 'any';
    subFolder?: string;
  }): Promise<ShareFileResult>;
  exitApp(): Promise<void>;
}

const RingoDevice = registerPlugin<RingoDevicePluginInterface>('RingoDevice');

export function isNativeAndroidApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function checkNativeLocationStatus(): Promise<LocationStatusResult & { isNative: boolean }> {
  if (isNativeAndroidApp()) {
    try {
      const res = await RingoDevice.checkLocationStatus();
      return { ...res, isNative: true };
    } catch {
      return {
        permissionGranted: false,
        gpsEnabled: false,
        networkEnabled: false,
        locationEnabled: false,
        isNative: true,
      };
    }
  }
  return {
    permissionGranted: true,
    gpsEnabled: true,
    networkEnabled: true,
    locationEnabled: true,
    isNative: false,
  };
}

export async function requestNativeLocationPermission(): Promise<LocationStatusResult & { isNative: boolean }> {
  if (isNativeAndroidApp()) {
    try {
      const res = await RingoDevice.requestLocationPermission();
      return { ...res, isNative: true };
    } catch {
      return {
        permissionGranted: false,
        gpsEnabled: false,
        networkEnabled: false,
        locationEnabled: false,
        isNative: true,
      };
    }
  }
  return {
    permissionGranted: true,
    gpsEnabled: true,
    networkEnabled: true,
    locationEnabled: true,
    isNative: false,
  };
}

export async function openNativeLocationSettings(): Promise<LocationStatusResult & { isNative: boolean }> {
  if (isNativeAndroidApp()) {
    try {
      const res = await RingoDevice.openLocationSettings();
      return { ...res, isNative: true };
    } catch {
      return checkNativeLocationStatus();
    }
  }
  return checkNativeLocationStatus();
}

export async function getNativeCurrentLocation(): Promise<
  | { ok: true; lat: number; lng: number }
  | { ok: false; reason: 'GPS_DISABLED' | 'PERMISSION_DENIED' | 'TIMEOUT' | 'ERROR'; message: string }
> {
  if (isNativeAndroidApp()) {
    const status = await requestNativeLocationPermission();
    if (!status.permissionGranted) {
      return {
        ok: false,
        reason: 'PERMISSION_DENIED',
        message: 'يرجى السماح بصلاحية الوصول للموقع الجغرافي من الهاتف لتحديد موقعك.',
      };
    }
    if (!status.locationEnabled) {
      return {
        ok: false,
        reason: 'GPS_DISABLED',
        message: 'خدمة الموقع (GPS) غير مفعلة في هاتفك حالياً. اضغط على زر «تفعيل الـ GPS» لتشغيلها.',
      };
    }

    try {
      const pos = await RingoDevice.getCurrentLocation();
      if (pos && Number.isFinite(pos.lat) && Number.isFinite(pos.lng)) {
        return {
          ok: true,
          lat: Number(pos.lat.toFixed(6)),
          lng: Number(pos.lng.toFixed(6)),
        };
      }
    } catch {
      // Fallback to WebView geolocation below after native permission/GPS check
    }
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return {
      ok: false,
      reason: 'ERROR',
      message: 'خدمة تحديد الموقع غير مدعومة في هذا الجهاز.',
    };
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          ok: true,
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
      },
      (err) => {
        if (err.code === 1) {
          resolve({
            ok: false,
            reason: 'PERMISSION_DENIED',
            message: 'يرجى السماح بصلاحية الوصول للموقع (GPS) لتحديد موقع المنفذ.',
          });
        } else if (err.code === 2) {
          resolve({
            ok: false,
            reason: 'GPS_DISABLED',
            message: 'خدمة الموقع (GPS) غير مفعلة في هاتفك. يرجى تفعيل الـ GPS للمتابعة.',
          });
        } else {
          resolve({
            ok: false,
            reason: 'TIMEOUT',
            message: 'استغرق تحديد الموقع وقتاً طويلاً — تأكد من تفعيل الـ GPS أو حرك المؤشر يدوياً.',
          });
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  });
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = reader.result;
      if (typeof res === 'string') {
        const comma = res.indexOf(',');
        resolve(comma >= 0 ? res.slice(comma + 1) : res);
      } else {
        reject(new Error('تعذر تحويل الملف'));
      }
    };
    reader.onerror = () => reject(new Error('فشل قراءة بيانات الملف'));
    reader.readAsDataURL(blob);
  });
}

export async function saveBlobToDeviceOrWeb(
  blob: Blob,
  fileName: string,
  mimeType: string
): Promise<{ saved: boolean; displayPath: string; isNative: boolean }> {
  if (isNativeAndroidApp()) {
    const base64Data = await blobToBase64(blob);
    const res = await RingoDevice.saveFileToStorage({
      fileName,
      base64Data,
      mimeType,
      subFolder: 'RINGO_Reports',
    });
    return {
      saved: Boolean(res?.saved),
      displayPath: res?.displayPath || `Download/RINGO_Reports/${fileName}`,
      isNative: true,
    };
  }

  // Web browser download
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1500);

  return {
    saved: true,
    displayPath: fileName,
    isNative: false,
  };
}

export async function shareBlobViaNativeOrWeb(
  blob: Blob,
  fileName: string,
  mimeType: string,
  title: string,
  targetApp: 'whatsapp' | 'any' = 'any'
): Promise<{ shared: boolean; displayPath?: string }> {
  if (isNativeAndroidApp()) {
    const base64Data = await blobToBase64(blob);
    const res = await RingoDevice.shareFile({
      fileName,
      base64Data,
      mimeType,
      title,
      targetApp,
      subFolder: 'RINGO_Reports',
    });
    return {
      shared: Boolean(res?.shared),
      displayPath: `Download/RINGO_Reports/${fileName}`,
    };
  }

  // Web Share API with files (supported on mobile browsers)
  try {
    const file = new File([blob], fileName, { type: mimeType });
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      await navigator.share({
        title,
        text: title,
        files: [file],
      });
      return { shared: true };
    }
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      return { shared: false };
    }
  }

  // Desktop browser fallback: download the file first, and if WhatsApp was requested, open WhatsApp Web
  await saveBlobToDeviceOrWeb(blob, fileName, mimeType);
  if (targetApp === 'whatsapp') {
    const waUrl = `https://wa.me/?text=${encodeURIComponent(`${title} — تم تنزيل الملف (${fileName}) لإرفاقه`)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  }
  return { shared: true, displayPath: fileName };
}

export async function exitNativeApp(): Promise<void> {
  if (isNativeAndroidApp()) {
    try {
      await RingoDevice.exitApp();
      return;
    } catch {
      // ignore
    }
  }
}
