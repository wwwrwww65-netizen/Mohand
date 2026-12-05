/// <reference types="google.maps" />
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import type { MapMouseEvent } from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Check,
  Crosshair,
  Loader2,
  MapPin,
  Navigation,
  Power,
  Search,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useBackHandler } from '../lib/back-navigation.ts';
import {
  checkNativeLocationStatus,
  getNativeCurrentLocation,
  openNativeLocationSettings,
  requestNativeLocationPermission,
} from '../lib/native-device.ts';

// Default center: Sana'a, Yemen (أمانة العاصمة — صنعاء)
const SANAA_CENTER = { lat: 15.3694, lng: 44.191 };

interface ReverseGeocodeResult {
  areaText: string;
  formattedAddress: string;
  quotaExceeded?: boolean;
}

function GpsActivationPromptBanner({
  gpsOff,
  permissionDenied,
  errorMessage,
  onActivateGps,
  onRequestPermission,
  activating,
}: {
  gpsOff: boolean;
  permissionDenied: boolean;
  errorMessage: string | null;
  onActivateGps: () => void;
  onRequestPermission: () => void;
  activating: boolean;
}) {
  if (!gpsOff && !permissionDenied && !errorMessage) return null;

  return (
    <div className="p-3.5 rounded-2xl bg-[#FEF2F2] dark:bg-[#991B1B]/20 border-2 border-[#DC2626]/45 space-y-2.5 shadow-sm">
      <div className="flex items-start gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-[#DC2626] text-white flex items-center justify-center shrink-0 mt-0.5">
          <AlertTriangle className="w-4 h-4" />
        </div>
        <div className="flex-1 min-w-0 space-y-1">
          <p className="text-xs font-extrabold text-[#991B1B] dark:text-[#FCA5A5]">
            {gpsOff
              ? 'خدمة تحديد الموقع (GPS) غير مفعلة في الهاتف'
              : permissionDenied
                ? 'صلاحية الوصول للموقع (GPS) غير ممنوحة'
                : 'تنبيه تحديد الموقع الجغرافي'}
          </p>
          <p className="text-[11px] text-[#525866] dark:text-[#E5E7EB] leading-relaxed">
            {errorMessage ||
              'يرجى تفعيل خدمة الموقع (GPS) في هاتفك لالتقاط موقع المنفذ بدقة على الخريطة.'}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          onClick={onActivateGps}
          disabled={activating}
          className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-60"
        >
          {activating ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Power className="w-4 h-4" />
          )}
          <span>تفعيل وتشغيل الـ GPS الآن</span>
        </button>

        {permissionDenied && (
          <button
            type="button"
            onClick={onRequestPermission}
            disabled={activating}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Check className="w-4 h-4" />
            <span>السماح بإذن الموقع</span>
          </button>
        )}
      </div>
    </div>
  );
}

function usePlaceAutocomplete(query: string) {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);

  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const trimmed = query.trim();

  useEffect(() => {
    if (!placesLib) return;
    if (trimmed.length < 2) {
      lastFetchedKeyRef.current = null;
      setSuggestions((prev) => (prev.length > 0 ? [] : prev));
      setError(null);
      setLoading(false);
      return;
    }

    const requestKey = `${trimmed}::${retryCount}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    let completed = false;

    const timer = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;

      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      setLoading(true);
      setError(null);

      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        language: 'ar',
        region: 'YE',
        includedRegionCodes: ['YE'],
        locationBias: {
          center: SANAA_CENTER,
          radius: 35000,
        },
        sessionToken: sessionTokenRef.current,
      })
        .then((res) => {
          if (cancelled) return;
          completed = true;
          setSuggestions(res.suggestions || []);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          completed = true;
          setSuggestions([]);
          setLoading(false);
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429') || msg.includes('OVER_QUERY_LIMIT')) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          setError('تعذر جلب اقتراحات الأماكن حالياً — يمكنك النقر مباشرة على الخريطة لتحديد الموقع.');
        });
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (!completed && lastFetchedKeyRef.current === requestKey) {
        lastFetchedKeyRef.current = null;
        setLoading(false);
      }
    };
  }, [placesLib, trimmed, retryCount]);

  const resetSession = useCallback(() => {
    sessionTokenRef.current = null;
    lastFetchedKeyRef.current = null;
    setSuggestions([]);
    setError(null);
    setLoading(false);
  }, []);

  const retry = useCallback(() => {
    lastFetchedKeyRef.current = null;
    setError(null);
    setRetryCount((c) => c + 1);
  }, []);

  return { suggestions, loading, error, resetSession, retry };
}

function MapPickerInner({
  initialCoords,
  initialAreaText,
  onConfirm,
  onClose,
}: {
  initialCoords: { lat: number; lng: number } | null;
  initialAreaText: string;
  onConfirm: (result: { areaText: string; lat: number; lng: number }) => void;
  onClose: () => void;
}) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');

  const [pinPos, setPinPos] = useState<{ lat: number; lng: number }>(initialCoords || SANAA_CENTER);
  const [resolvedArea, setResolvedArea] = useState(initialAreaText || '');
  const [formattedAddress, setFormattedAddress] = useState('');
  const [resolving, setResolving] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsOff, setGpsOff] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const { suggestions, loading: searching, error: searchError, resetSession, retry } =
    usePlaceAutocomplete(searchQuery);

  const reverseGeocodeCoords = useCallback(async (lat: number, lng: number) => {
    setResolving(true);
    try {
      const res = await apiRequest<ReverseGeocodeResult>(
        `/api/maps/reverse-geocode?lat=${encodeURIComponent(lat.toFixed(6))}&lng=${encodeURIComponent(lng.toFixed(6))}`,
      );
      if (res.quotaExceeded) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      if (res.areaText) {
        setResolvedArea(res.areaText);
      }
      if (res.formattedAddress) {
        setFormattedAddress(res.formattedAddress);
      }
    } catch {
      setFormattedAddress(`صنعاء (${lat.toFixed(5)}, ${lng.toFixed(5)})`);
    } finally {
      setResolving(false);
    }
  }, []);

  const selectPoint = useCallback(
    (lat: number, lng: number, pan = true) => {
      const next = { lat, lng };
      setPinPos(next);
      if (pan && map) {
        map.panTo(next);
        if ((map.getZoom() || 13) < 15) {
          map.setZoom(16);
        }
      }
      void reverseGeocodeCoords(lat, lng);
    },
    [map, reverseGeocodeCoords],
  );

  const handleMapClick = useCallback(
    (ev: MapMouseEvent) => {
      const ll = ev.detail.latLng;
      if (!ll) return;
      selectPoint(ll.lat, ll.lng, false);
    },
    [selectPoint],
  );

  const handleLocateMe = useCallback(async () => {
    setGpsError(null);
    setLocatingGps(true);
    try {
      const res = await getNativeCurrentLocation();
      if (res.ok) {
        setGpsOff(false);
        setPermissionDenied(false);
        setGpsError(null);
        selectPoint(res.lat, res.lng, true);
      } else {
        setGpsOff(res.reason === 'GPS_DISABLED');
        setPermissionDenied(res.reason === 'PERMISSION_DENIED');
        setGpsError(res.message);
      }
    } finally {
      setLocatingGps(false);
    }
  }, [selectPoint]);

  const handleActivateGps = async () => {
    setLocatingGps(true);
    try {
      const status = await openNativeLocationSettings();
      if (status.locationEnabled) {
        setGpsOff(false);
        setGpsError(null);
        await handleLocateMe();
      } else {
        setGpsOff(true);
        setGpsError('لا يزال الـ GPS مغلقاً — يرجى تفعيل زر الموقع من شاشة الإعدادات ثم المحاولة.');
      }
    } finally {
      setLocatingGps(false);
    }
  };

  const handleRequestPermission = async () => {
    setLocatingGps(true);
    try {
      const status = await requestNativeLocationPermission();
      if (status.permissionGranted) {
        setPermissionDenied(false);
        await handleLocateMe();
      } else {
        setPermissionDenied(true);
      }
    } finally {
      setLocatingGps(false);
    }
  };

  useEffect(() => {
    checkNativeLocationStatus().then((st) => {
      if (!st.locationEnabled) {
        setGpsOff(true);
        setGpsError('خدمة الموقع (GPS) غير مفعلة في هاتفك — اضغط على «تفعيل وتشغيل الـ GPS الآن».');
      } else if (!initialCoords) {
        void handleLocateMe();
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSuggestionPick = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    if (!placesLib || !suggestion.placePrediction) return;
    const place = suggestion.placePrediction.toPlace();
    try {
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location'],
      });
      const loc = place.location;
      if (loc) {
        const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
        const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
        setPinPos({ lat, lng });
        if (map) {
          map.panTo({ lat, lng });
          map.setZoom(16);
        }
      }
      const label = place.displayName || suggestion.placePrediction.text.text || '';
      const full = place.formattedAddress || label;
      if (label) setResolvedArea(label);
      if (full) setFormattedAddress(full);
      setSearchQuery('');
      resetSession();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setGpsError('تعذر جلب تفاصيل المكان المختار، يمكنك النقر مباشرة على الخريطة.');
    }
  };

  const handleConfirm = () => {
    const finalText =
      resolvedArea.trim() ||
      formattedAddress.trim() ||
      `صنعاء (${pinPos.lat.toFixed(5)}, ${pinPos.lng.toFixed(5)})`;
    onConfirm({
      areaText: finalText,
      lat: pinPos.lat,
      lng: pinPos.lng,
    });
  };

  return (
    <div className="space-y-3.5 text-xs">
      {/* Prominent GPS Activation Banner when GPS is off or blocked */}
      <GpsActivationPromptBanner
        gpsOff={gpsOff}
        permissionDenied={permissionDenied}
        errorMessage={gpsError}
        onActivateGps={handleActivateGps}
        onRequestPermission={handleRequestPermission}
        activating={locatingGps}
      />

      {/* Search + Current Location Controls */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث عن حي أو شارع في صنعاء (مثل: حدة، السبعين، التحرير، شارع هائل)..."
            className="ringo-input w-full pr-9 pl-3 py-2.5 rounded-xl text-xs sm:text-sm"
          />
          {searching && (
            <Loader2 className="w-4 h-4 animate-spin text-[#D97706] absolute left-3 top-1/2 -translate-y-1/2" />
          )}

          {suggestions.length > 0 && (
            <ul className="absolute z-30 left-0 right-0 mt-1.5 rounded-2xl ringo-card border border-[#D97706]/35 shadow-xl overflow-hidden max-h-56 overflow-y-auto divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
              {suggestions.map((s) => {
                const pred = s.placePrediction;
                if (!pred) return null;
                return (
                  <li key={pred.placeId || pred.text.text}>
                    <button
                      type="button"
                      onClick={() => void handleSuggestionPick(s)}
                      className="w-full text-right px-3.5 py-2.5 hover:bg-[#D97706]/10 dark:hover:bg-[#F59E0B]/12 flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#C81E1E] dark:text-[#F59E0B] shrink-0" />
                      <span className="text-xs font-bold text-[#111318] dark:text-[#F3F4F6] truncate">
                        {pred.text.text}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <button
          type="button"
          onClick={() => void handleLocateMe()}
          disabled={locatingGps}
          className="ringo-btn-crimson inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
        >
          {locatingGps ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Crosshair className="w-4 h-4" />
          )}
          <span>موقعي الحالي (GPS)</span>
        </button>
      </div>

      {searchError && (
        <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2 text-[11px]">
          <span>{searchError}</span>
          <button type="button" onClick={retry} className="underline font-bold cursor-pointer">
            إعادة المحاولة
          </button>
        </div>
      )}

      {/* Interactive Google Map Canvas */}
      <div className="relative w-full h-[330px] sm:h-[370px] rounded-2xl overflow-hidden border border-[#D97706]/30 shadow-inner">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={pinPos}
          defaultZoom={initialCoords ? 16 : 13}
          gestureHandling="greedy"
          streetViewControl={false}
          mapTypeControl={true}
          fullscreenControl={false}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          onClick={handleMapClick}
          style={{ width: '100%', height: '100%' }}
        >
          <AdvancedMarker
            position={pinPos}
            draggable={true}
            onDragEnd={(e) => {
              const ll = e.latLng;
              if (ll) {
                selectPoint(ll.lat(), ll.lng(), false);
              }
            }}
            title="اسحب الدبوس أو انقر على الخريطة لتحديد موقع المنفذ"
          >
            <Pin
              background="#991B1B"
              borderColor="#F59E0B"
              glyphColor="#FFFFFF"
              scale={1.2}
            />
          </AdvancedMarker>
        </GoogleMap>

        <div className="pointer-events-none absolute top-2.5 right-2.5 px-3 py-1.5 rounded-xl bg-[#7F1D1D]/92 text-[#FDE68A] text-[11px] font-bold backdrop-blur-md border border-[#F59E0B]/45 shadow-sm">
          انقر على الخريطة أو اسحب الدبوس لتحديد موقع المنفذ
        </div>
      </div>

      {/* Resolved Area Name & Coordinates */}
      <div className="p-3.5 rounded-2xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold text-[#111318] dark:text-[#F3F4F6]">
            <Navigation className="w-3.5 h-3.5 text-[#991B1B] dark:text-[#F59E0B]" />
            <span>الإحداثيات الجغرافية المحددة</span>
          </span>
          <span className="font-mono-nums text-[11px] text-[#B45309] dark:text-[#F59E0B]" dir="ltr">
            {pinPos.lat.toFixed(5)}, {pinPos.lng.toFixed(5)}
          </span>
        </div>

        {formattedAddress && (
          <p className="text-[11px] text-[#525866] dark:text-[#9CA3AF]">
            العنوان من خرائط جوجل: {formattedAddress}
          </p>
        )}
      </div>

      {/* Footer Actions */}
      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#2A2F3A] text-xs font-bold text-[#374151] dark:text-[#E5E7EB] cursor-pointer"
        >
          إلغاء
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          className="ringo-btn-crimson inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Check className="w-4 h-4" />
          <span>اعتماد موقع المنفذ</span>
        </button>
      </div>
    </div>
  );
}

function KeylessInteractiveMapFallback({
  initialCoords,
  initialAreaText,
  onConfirm,
  onClose,
}: {
  initialCoords: { lat: number; lng: number } | null;
  initialAreaText: string;
  onConfirm: (result: { areaText: string; lat: number; lng: number }) => void;
  onClose: () => void;
}) {
  const [pinPos, setPinPos] = useState<{ lat: number; lng: number }>(initialCoords || SANAA_CENTER);
  const [resolvedArea, setResolvedArea] = useState(initialAreaText || '');
  const [resolving, setResolving] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsOff, setGpsOff] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);

  const reverseGeocodeCoords = useCallback(async (lat: number, lng: number) => {
    setResolving(true);
    try {
      const res = await apiRequest<ReverseGeocodeResult>(
        `/api/maps/reverse-geocode?lat=${encodeURIComponent(lat.toFixed(6))}&lng=${encodeURIComponent(lng.toFixed(6))}`,
      );
      if (res.areaText) {
        setResolvedArea(res.areaText);
      }
    } catch {
      setResolvedArea(`صنعاء (${lat.toFixed(5)}, ${lng.toFixed(5)})`);
    } finally {
      setResolving(false);
    }
  }, []);

  const handleLocateMe = useCallback(async () => {
    setGpsError(null);
    setLocatingGps(true);
    try {
      const res = await getNativeCurrentLocation();
      if (res.ok) {
        setGpsOff(false);
        setPermissionDenied(false);
        setGpsError(null);
        setPinPos({ lat: res.lat, lng: res.lng });
        void reverseGeocodeCoords(res.lat, res.lng);
      } else {
        setGpsOff(res.reason === 'GPS_DISABLED');
        setPermissionDenied(res.reason === 'PERMISSION_DENIED');
        setGpsError(res.message);
      }
    } finally {
      setLocatingGps(false);
    }
  }, [reverseGeocodeCoords]);

  const handleActivateGps = async () => {
    setLocatingGps(true);
    try {
      const status = await openNativeLocationSettings();
      if (status.locationEnabled) {
        setGpsOff(false);
        setGpsError(null);
        await handleLocateMe();
      } else {
        setGpsOff(true);
        setGpsError('لا يزال الـ GPS مغلقاً — يرجى تفعيل زر الموقع من شاشة الإعدادات ثم المحاولة.');
      }
    } finally {
      setLocatingGps(false);
    }
  };

  const handleRequestPermission = async () => {
    setLocatingGps(true);
    try {
      const status = await requestNativeLocationPermission();
      if (status.permissionGranted) {
        setPermissionDenied(false);
        await handleLocateMe();
      } else {
        setPermissionDenied(true);
      }
    } finally {
      setLocatingGps(false);
    }
  };

  useEffect(() => {
    checkNativeLocationStatus().then((st) => {
      if (!st.locationEnabled) {
        setGpsOff(true);
        setGpsError('خدمة الموقع (GPS) غير مفعلة في هاتفك — اضغط على «تفعيل وتشغيل الـ GPS الآن».');
      } else if (!initialCoords) {
        void handleLocateMe();
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleConfirm = () => {
    const finalText =
      resolvedArea.trim() || `صنعاء (${pinPos.lat.toFixed(5)}, ${pinPos.lng.toFixed(5)})`;
    onConfirm({
      areaText: finalText,
      lat: pinPos.lat,
      lng: pinPos.lng,
    });
  };

  return (
    <div className="space-y-3.5 text-xs">
      {/* Prominent GPS Activation Banner when GPS is off or blocked */}
      <GpsActivationPromptBanner
        gpsOff={gpsOff}
        permissionDenied={permissionDenied}
        errorMessage={gpsError}
        onActivateGps={handleActivateGps}
        onRequestPermission={handleRequestPermission}
        activating={locatingGps}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-[#FEF2F2] dark:bg-[#C81E1E]/10 border border-[#C81E1E]/25">
        <div className="space-y-0.5">
          <p className="font-extrabold text-[#991B1B] dark:text-[#FCA5A5]">
            تحديد موقع المنفذ عبر GPS والخريطة
          </p>
          <p className="text-[11px] text-[#525866] dark:text-[#D1D5DB]">
            اضغط «موقعي الحالي (GPS)» لالتقاط إحداثيات المنفذ بدقة على الخريطة.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleActivateGps}
            disabled={locatingGps}
            className="px-3 py-2.5 min-h-[42px] rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Power className="w-3.5 h-3.5" />
            <span>تشغيل GPS</span>
          </button>
          <button
            type="button"
            onClick={() => void handleLocateMe()}
            disabled={locatingGps}
            className="ringo-btn-crimson inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            {locatingGps ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Crosshair className="w-4 h-4" />
            )}
            <span>موقعي الحالي (GPS)</span>
          </button>
        </div>
      </div>

      {/* Embedded Map Preview */}
      <div className="relative w-full h-[290px] sm:h-[330px] rounded-2xl overflow-hidden border border-[#D97706]/30 shadow-inner bg-[#F3F4F6] dark:bg-[#14171F]">
        <iframe
          title="خريطة موقع المنفذ"
          src={`https://maps.google.com/maps?q=${pinPos.lat.toFixed(6)},${pinPos.lng.toFixed(6)}&z=16&hl=ar&output=embed`}
          className="w-full h-full border-0"
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
        />
      </div>

      {/* Coordinates & Label */}
      <div className="p-3.5 rounded-2xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A] space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold text-[#111318] dark:text-[#F3F4F6]">
            <Navigation className="w-3.5 h-3.5 text-[#C81E1E]" />
            <span>الموقع الملتقط على الخريطة</span>
          </span>
          <span className="font-mono-nums text-[11px] text-[#B45309] dark:text-[#F59E0B]" dir="ltr">
            {pinPos.lat.toFixed(5)}, {pinPos.lng.toFixed(5)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 text-xs text-[#374151] dark:text-[#D1D5DB]">
          <span>{resolvedArea || `صنعاء (${pinPos.lat.toFixed(5)}, ${pinPos.lng.toFixed(5)})`}</span>
          {resolving && <Loader2 className="w-4 h-4 animate-spin text-[#D97706]" />}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#2A2F3A] text-xs font-bold text-[#374151] dark:text-[#E5E7EB] cursor-pointer"
        >
          إلغاء
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          className="ringo-btn-crimson inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Check className="w-4 h-4" />
          <span>اعتماد موقع المنفذ</span>
        </button>
      </div>
    </div>
  );
}

export function GoogleMapAreaPickerModal({
  open,
  initialCoords,
  initialAreaText,
  onConfirm,
  onClose,
}: {
  open: boolean;
  initialCoords: { lat: number; lng: number } | null;
  initialAreaText: string;
  onConfirm: (result: { areaText: string; lat: number; lng: number }) => void;
  onClose: () => void;
}) {
  const buildTimeKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';
  const [runtimeKey, setRuntimeKey] = useState<string>(buildTimeKey);
  const [checkingKey, setCheckingKey] = useState<boolean>(!buildTimeKey);

  useBackHandler(() => {
    onClose();
    return true;
  }, open);

  useEffect(() => {
    if (!open) return;
    if (buildTimeKey) {
      setRuntimeKey(buildTimeKey);
      setCheckingKey(false);
      return;
    }
    let cancelled = false;
    setCheckingKey(true);
    apiRequest<{ apiKey?: string }>('/api/maps/config')
      .then((res) => {
        if (cancelled) return;
        if (res?.apiKey) {
          setRuntimeKey(res.apiKey);
        }
      })
      .catch(() => {
        // fallback to keyless mode
      })
      .finally(() => {
        if (!cancelled) setCheckingKey(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, buildTimeKey]);

  if (!open) return null;

  const apiKey = runtimeKey.trim();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#0F1115]/70 backdrop-blur-md">
      <div className="w-full max-w-2xl rounded-3xl ringo-card shadow-2xl overflow-hidden max-h-[94vh] flex flex-col">
        <div className="h-1 w-full bg-gradient-to-l from-[#C81E1E] via-[#D97706] to-[#991B1B]" />
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E5E7EB] dark:border-[#2A2F3A]">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#C81E1E]/12 text-[#C81E1E] dark:text-[#F59E0B] flex items-center justify-center">
              <MapPin className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-display font-extrabold text-[#111318] dark:text-[#F3F4F6]">
                تحديد موقع المنفذ من الخريطة
              </h3>
              <p className="text-[11px] text-[#525866] dark:text-[#9CA3AF]">
                اختر موقع المنفذ بالبحث أو النقر على الخريطة أو زر GPS
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-2 rounded-xl hover:bg-[#F3F4F6] dark:hover:bg-white/[0.08] text-[#525866] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto flex-1">
          {checkingKey ? (
            <div className="p-8 flex items-center justify-center gap-2 text-xs text-[#525866] dark:text-[#D1D5DB]">
              <Loader2 className="w-4 h-4 animate-spin text-[#C81E1E]" />
              <span>جاري تحميل الخريطة...</span>
            </div>
          ) : !apiKey ? (
            <KeylessInteractiveMapFallback
              initialCoords={initialCoords}
              initialAreaText={initialAreaText}
              onConfirm={onConfirm}
              onClose={onClose}
            />
          ) : (
            <APIProvider
              apiKey={apiKey}
              language="ar"
              region="YE"
              libraries={['places', 'marker']}
            >
              <MapPickerInner
                initialCoords={initialCoords}
                initialAreaText={initialAreaText}
                onConfirm={onConfirm}
                onClose={onClose}
              />
            </APIProvider>
          )}
        </div>
      </div>
    </div>
  );
}
