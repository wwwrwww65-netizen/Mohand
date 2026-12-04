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
  Check,
  Crosshair,
  Loader2,
  MapPin,
  Navigation,
  Search,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';

// Default center: Sana'a, Yemen (أمانة العاصمة — صنعاء)
const SANAA_CENTER = { lat: 15.3694, lng: 44.191 };

interface ReverseGeocodeResult {
  areaText: string;
  formattedAddress: string;
  quotaExceeded?: boolean;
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
  const [searchQuery, setSearchQuery] = useState('');

  const { suggestions, loading: searching, error: searchError, resetSession, retry } =
    usePlaceAutocomplete(searchQuery);

  const reverseGeocodeCoords = useCallback(async (lat: number, lng: number) => {
    setResolving(true);
    setGpsError(null);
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
      // Keep user's manual text or coordinates fallback cleanly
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

  const handleLocateMe = () => {
    setGpsError(null);
    if (!navigator.geolocation) {
      setGpsError('متصفحك لا يدعم تحديد الموقع التلقائي — انقر على الخريطة لتحديد المنطقة.');
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingGps(false);
        selectPoint(pos.coords.latitude, pos.coords.longitude, true);
      },
      () => {
        setLocatingGps(false);
        setGpsError('تعذر الوصول لموقعك الحالي (تأكد من تفعيل GPS ومنح الإذن)، يمكنك تحديد النقطة يدوياً على الخريطة.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 },
    );
  };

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
      {/* Search + Current Location Controls */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-stone-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث عن حي أو شارع في صنعاء (مثل: حدة، السبعين، التحرير، شارع هائل)..."
            className="ringo-input w-full pr-9 pl-3 py-2.5 rounded-xl text-xs sm:text-sm"
          />
          {searching && (
            <Loader2 className="w-4 h-4 animate-spin text-[#C69214] absolute left-3 top-1/2 -translate-y-1/2" />
          )}

          {suggestions.length > 0 && (
            <ul className="absolute z-30 left-0 right-0 mt-1.5 rounded-2xl ringo-card border border-[#C69214]/35 shadow-xl overflow-hidden max-h-56 overflow-y-auto divide-y divide-stone-100 dark:divide-white/[0.06]">
              {suggestions.map((s) => {
                const pred = s.placePrediction;
                if (!pred) return null;
                return (
                  <li key={pred.placeId || pred.text.text}>
                    <button
                      type="button"
                      onClick={() => void handleSuggestionPick(s)}
                      className="w-full text-right px-3.5 py-2.5 hover:bg-[#C69214]/10 dark:hover:bg-[#E5B84B]/12 flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#B91C2E] dark:text-[#E5B84B] shrink-0" />
                      <span className="text-xs font-bold text-[#171214] dark:text-[#F6F3EE] truncate">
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
          onClick={handleLocateMe}
          disabled={locatingGps}
          className="ringo-btn-emerald inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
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

      {gpsError && (
        <div className="p-2.5 rounded-xl bg-[#B91C2E]/10 border border-[#B91C2E]/30 text-[#9E1224] dark:text-[#FDA4AF] text-[11px]">
          {gpsError}
        </div>
      )}

      {/* Interactive Google Map Canvas (explicit height to prevent collapse - CF2) */}
      <div className="relative w-full h-[330px] sm:h-[370px] rounded-2xl overflow-hidden border border-[#C69214]/30 shadow-inner">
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
              background="#B91C2E"
              borderColor="#E5B84B"
              glyphColor="#FFFFFF"
              scale={1.2}
            />
          </AdvancedMarker>
        </GoogleMap>

        <div className="pointer-events-none absolute top-2.5 right-2.5 px-3 py-1.5 rounded-xl bg-[#160A0D]/85 text-[#F4D37A] text-[11px] font-bold backdrop-blur-md border border-[#E5B84B]/30">
          انقر على الخريطة أو اسحب الدبوس لتحديد موقع المنفذ
        </div>
      </div>

      {/* Resolved Area Name & Coordinates */}
      <div className="p-3.5 rounded-2xl bg-[#FAF8F4] dark:bg-white/[0.03] border border-stone-200/80 dark:border-white/[0.08] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold text-[#171214] dark:text-[#F6F3EE]">
            <Navigation className="w-3.5 h-3.5 text-[#0F7A52] dark:text-[#34D399]" />
            <span>اسم المنطقة المحدد (قابل للتعديل يدوياً)</span>
          </span>
          <span className="font-mono-nums text-[11px] text-[#9A6F0A] dark:text-[#E5B84B]" dir="ltr">
            {pinPos.lat.toFixed(5)}, {pinPos.lng.toFixed(5)}
          </span>
        </div>

        <div className="relative">
          <input
            type="text"
            value={resolvedArea}
            onChange={(e) => setResolvedArea(e.target.value)}
            placeholder="مثال: صنعاء — حدة — شارع الستين"
            className="ringo-input w-full px-3.5 py-2.5 rounded-xl text-sm"
          />
          {resolving && (
            <Loader2 className="w-4 h-4 animate-spin text-[#C69214] absolute left-3 top-1/2 -translate-y-1/2" />
          )}
        </div>

        {formattedAddress && (
          <p className="text-[11px] text-stone-500 dark:text-stone-400">
            العنوان من خرائط جوجل: {formattedAddress}
          </p>
        )}
      </div>

      {/* Footer Actions */}
      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2.5 rounded-xl border border-stone-200 dark:border-white/10 text-xs font-bold text-stone-700 dark:text-stone-200 cursor-pointer"
        >
          إلغاء
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          className="ringo-btn-crimson inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Check className="w-4 h-4" />
          <span>اعتماد الموقع والمنطقة</span>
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
  if (!open) return null;

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#0D0709]/70 backdrop-blur-md">
      <div className="w-full max-w-2xl rounded-3xl ringo-card shadow-2xl overflow-hidden max-h-[94vh] flex flex-col">
        <div className="h-1 w-full bg-gradient-to-l from-[#B91C2E] via-[#D4A024] to-[#0F7A52]" />
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-stone-200/80 dark:border-white/[0.08]">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#B91C2E]/12 text-[#B91C2E] dark:text-[#E5B84B] flex items-center justify-center">
              <MapPin className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-display font-extrabold text-[#171214] dark:text-[#F6F3EE]">
                تحديد المنطقة عبر خرائط جوجل (صنعاء)
              </h3>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                اختر الموقع بالبحث أو النقر على الخريطة أو زر GPS
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-2 rounded-xl hover:bg-stone-100 dark:hover:bg-white/[0.08] text-stone-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto flex-1">
          {!apiKey ? (
            <div className="p-6 text-center space-y-2 text-xs text-stone-600 dark:text-stone-300">
              <p className="font-bold text-[#B91C2E] dark:text-[#FB7185]">
                لم يتم العثور على مفتاح خرائط جوجل (VITE_GOOGLE_MAPS_API_KEY)
              </p>
              <p>يمكنك الاستمرار في كتابة اسم المنطقة يدوياً داخل النموذج.</p>
            </div>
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
