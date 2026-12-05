import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { APIProvider, AdvancedMarker, Map as GoogleMap } from '@vis.gl/react-google-maps';
import {
  Compass,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { parseGoogleMapsUrl } from '../shared/business-rules.ts';

interface OutletApiItem {
  id: number;
  outletCode: string;
  currentName: string;
  currentOwnerName: string;
  currentOwnerPhone: string;
  currentAreaText: string;
  googleMapsUrl: string | null;
  latitude: number | string | null;
  longitude: number | string | null;
  ownerPromoterId: number;
  ownerPromoterName?: string;
  status: string;
  lastScannedAt: string | null;
  rescanCount?: number;
}

interface ScanApiItem {
  id: number;
  visitCode: string;
  scanType: 'INITIAL' | 'RESCAN';
  outletId: number;
  outletCode: string;
  outletName: string;
  areaText: string;
  googleMapsUrl: string | null;
  latitude: number | string | null;
  longitude: number | string | null;
  performedByName: string;
  ownerPromoterName: string;
  createdAt: string;
}

export type CoverageTier = 'GREEN_RESCANNED' | 'YELLOW_INITIAL_ONLY' | 'RED_UNENTERED';

interface MapPointItem {
  uid: string;
  kind: 'OUTLET' | 'TARGET_ZONE';
  tier: CoverageTier;
  title: string;
  code: string;
  areaText: string;
  ownerName: string;
  ownerPhone: string;
  promoterName: string;
  lat: number;
  lng: number;
  googleMapsUrl: string;
  initialCount: number;
  rescanCount: number;
  lastScannedAt: string | null;
  customZoneId?: string;
}

interface TargetZoneRecord {
  id: string;
  areaName: string;
  lat: number;
  lng: number;
  notes?: string;
}

const TARGET_ZONES_STORAGE_KEY = 'ringo_admin_target_coverage_zones_v1';

const DEFAULT_TARGET_ZONES: TargetZoneRecord[] = [
  { id: 'tz-1', areaName: 'حدة - شارع صفر', lat: 15.3218, lng: 44.1924, notes: 'منطقة تجارية مستهدفة' },
  { id: 'tz-2', areaName: 'التحرير - وسط المدينة', lat: 15.3547, lng: 44.2066, notes: 'منافذ الجملة والتجزئة' },
  { id: 'tz-3', areaName: 'شارع الزبيري - عصر', lat: 15.3492, lng: 44.1785, notes: 'قطاع غرب العاصمة' },
  { id: 'tz-4', areaName: 'شميلة - شارع تعز', lat: 15.3115, lng: 44.2188, notes: 'قطاع جنوب العاصمة' },
  { id: 'tz-5', areaName: 'الحصبة - شارع المطار', lat: 15.3885, lng: 44.2092, notes: 'قطاع شمال العاصمة' },
  { id: 'tz-6', areaName: 'مذبح - شارع الستين الشمالي', lat: 15.3794, lng: 44.1732, notes: 'قطاع الستين الشمالي' },
  { id: 'tz-7', areaName: 'بيت بوس - الحي التجاري', lat: 15.2896, lng: 44.1975, notes: 'توسع المنافذ الجنوبية' },
  { id: 'tz-8', areaName: 'الجراف - خط المطار', lat: 15.4052, lng: 44.2145, notes: 'توسع المنافذ الشمالية' },
];

function loadTargetZones(): TargetZoneRecord[] {
  try {
    const raw = localStorage.getItem(TARGET_ZONES_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(TARGET_ZONES_STORAGE_KEY, JSON.stringify(DEFAULT_TARGET_ZONES));
      return DEFAULT_TARGET_ZONES;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : DEFAULT_TARGET_ZONES;
  } catch {
    return DEFAULT_TARGET_ZONES;
  }
}

function saveTargetZones(zones: TargetZoneRecord[]) {
  try {
    localStorage.setItem(TARGET_ZONES_STORAGE_KEY, JSON.stringify(zones));
  } catch {
    // ignore storage quota errors
  }
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function deterministicCoordinateFromText(areaText: string, index: number): { lat: number; lng: number } {
  let hash = 0;
  const str = `${areaText}-${index}`;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  const latOffset = ((hash % 1000) / 1000) * 0.08 - 0.04;
  const lngOffset = (((hash >> 8) % 1000) / 1000) * 0.08 - 0.04;
  return {
    lat: Number((15.3547 + latOffset).toFixed(6)),
    lng: Number((44.2066 + lngOffset).toFixed(6)),
  };
}

function extractCoordinates(
  latVal: number | string | null | undefined,
  lngVal: number | string | null | undefined,
  googleMapsUrl: string | null | undefined,
  areaText: string,
  fallbackIndex: number
): { lat: number; lng: number } {
  const numLat = latVal !== null && latVal !== undefined && latVal !== '' ? Number(latVal) : NaN;
  const numLng = lngVal !== null && lngVal !== undefined && lngVal !== '' ? Number(lngVal) : NaN;
  if (Number.isFinite(numLat) && Number.isFinite(numLng) && Math.abs(numLat) > 0.01 && Math.abs(numLng) > 0.01) {
    return { lat: Number(numLat.toFixed(6)), lng: Number(numLng.toFixed(6)) };
  }
  if (googleMapsUrl) {
    const parsed = parseGoogleMapsUrl(googleMapsUrl);
    if (parsed.valid && parsed.lat !== null && parsed.lng !== null) {
      return { lat: parsed.lat, lng: parsed.lng };
    }
  }
  return deterministicCoordinateFromText(areaText || 'صنعاء', fallbackIndex);
}

const TIER_META: Record<
  CoverageTier,
  {
    label: string;
    shortLabel: string;
    description: string;
    hex: string;
    bgBadge: string;
    borderClass: string;
    dotClass: string;
  }
> = {
  GREEN_RESCANNED: {
    label: 'مناطق ومنافذ تم مسحها وإعادة مسحها (الأخضر)',
    shortLabel: 'مسح أولي + إعادة مسح',
    description: 'تم الدخول إليها ومسحها أولياً ثم إعادة مسحها وتحديث بياناتها من تطبيق المروج',
    hex: '#16A34A',
    bgBadge: 'bg-[#F0FDF4] dark:bg-[#16A34A]/15 text-[#15803D] dark:text-[#4ADE80] border-[#BBF7D0] dark:border-[#16A34A]/35',
    borderClass: 'border-[#16A34A]',
    dotClass: 'bg-[#16A34A]',
  },
  YELLOW_INITIAL_ONLY: {
    label: 'مناطق ومنافذ تم مسحها فقط (الأصفر)',
    shortLabel: 'مسح أولي فقط',
    description: 'تم مسحها مسحاً أولياً فقط عبر روابط ومواقع المروجين ولم تتم إعادة مسحها بعد',
    hex: '#EAB308',
    bgBadge: 'bg-[#FEFCE8] dark:bg-[#EAB308]/15 text-[#A16207] dark:text-[#FACC15] border-[#FEF08A] dark:border-[#EAB308]/35',
    borderClass: 'border-[#EAB308]',
    dotClass: 'bg-[#EAB308]',
  },
  RED_UNENTERED: {
    label: 'مناطق لم يتم الدخول إليها بعد (الأحمر)',
    shortLabel: 'لم يتم الدخول إليها',
    description: 'مناطق مستهدفة لم يتم إرفاق أو مسح أي منفذ فيها من قِبل المروجين حتى الآن',
    hex: '#DC2626',
    bgBadge: 'bg-[#FEF2F2] dark:bg-[#DC2626]/15 text-[#B91C1C] dark:text-[#F87171] border-[#FECACA] dark:border-[#DC2626]/35',
    borderClass: 'border-[#DC2626]',
    dotClass: 'bg-[#DC2626]',
  },
};

export function AdminCoverageMapPage() {
  const [outlets, setOutlets] = useState<OutletApiItem[]>([]);
  const [scans, setScans] = useState<ScanApiItem[]>([]);
  const [targetZones, setTargetZones] = useState<TargetZoneRecord[]>(() => loadTargetZones());
  const [loading, setLoading] = useState(true);
  const [runtimeApiKey, setRuntimeApiKey] = useState<string>(() => {
    const envKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';
    return envKey.trim();
  });

  const [tierFilter, setTierFilter] = useState<'ALL' | CoverageTier>('ALL');
  const [promoterFilter, setPromoterFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedPointUid, setSelectedPointUid] = useState<string | null>(null);
  const [addZoneModalOpen, setAddZoneModalOpen] = useState(false);
  const [newZoneForm, setNewZoneForm] = useState({
    areaName: '',
    lat: '15.3547',
    lng: '44.2066',
    notes: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [outletsRes, scansRes] = await Promise.all([
        apiRequest<{ outlets: OutletApiItem[] }>('/api/outlets'),
        apiRequest<{ scans: ScanApiItem[] }>('/api/scans'),
      ]);
      setOutlets(outletsRes.outlets || []);
      setScans(scansRes.scans || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (runtimeApiKey) return;
    let cancelled = false;
    fetch('/api/maps/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.apiKey && typeof data.apiKey === 'string') {
          setRuntimeApiKey(data.apiKey.trim());
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [runtimeApiKey]);

  const mapPoints = useMemo<MapPointItem[]>(() => {
    // Count initial and rescan visits per outletId
    const visitCountsByOutlet = new Map<
      number,
      { initial: number; rescan: number; lastGoogleUrl: string | null; lastLat: number | string | null; lastLng: number | string | null }
    >();

    for (const s of scans) {
      const curr = visitCountsByOutlet.get(s.outletId) || {
        initial: 0,
        rescan: 0,
        lastGoogleUrl: null,
        lastLat: null,
        lastLng: null,
      };
      if (s.scanType === 'RESCAN') {
        curr.rescan += 1;
      } else {
        curr.initial += 1;
      }
      if (s.googleMapsUrl) curr.lastGoogleUrl = s.googleMapsUrl;
      if (s.latitude !== null && s.latitude !== undefined) curr.lastLat = s.latitude;
      if (s.longitude !== null && s.longitude !== undefined) curr.lastLng = s.longitude;
      visitCountsByOutlet.set(s.outletId, curr);
    }

    const outletPoints: MapPointItem[] = outlets.map((o, idx) => {
      const counts = visitCountsByOutlet.get(o.id);
      const rescanTotal = Math.max(Number(o.rescanCount || 0), counts?.rescan || 0);
      const initialTotal = Math.max(1, counts?.initial || 1);
      const effectiveUrl = o.googleMapsUrl || counts?.lastGoogleUrl || null;
      const coords = extractCoordinates(
        o.latitude ?? counts?.lastLat,
        o.longitude ?? counts?.lastLng,
        effectiveUrl,
        o.currentAreaText,
        o.id || idx
      );
      const tier: CoverageTier = rescanTotal > 0 ? 'GREEN_RESCANNED' : 'YELLOW_INITIAL_ONLY';

      return {
        uid: `outlet-${o.id}`,
        kind: 'OUTLET',
        tier,
        title: o.currentName,
        code: o.outletCode,
        areaText: o.currentAreaText || 'غير محدد',
        ownerName: o.currentOwnerName || '—',
        ownerPhone: o.currentOwnerPhone || '—',
        promoterName: o.ownerPromoterName || `مروج #${o.ownerPromoterId}`,
        lat: coords.lat,
        lng: coords.lng,
        googleMapsUrl:
          effectiveUrl || `https://www.google.com/maps?q=${coords.lat},${coords.lng}`,
        initialCount: initialTotal,
        rescanCount: rescanTotal,
        lastScannedAt: o.lastScannedAt,
      };
    });

    // Determine which target zones have NOT been entered yet (no scanned outlet within 0.85 km AND no area text match)
    const unenteredZonePoints: MapPointItem[] = [];
    for (const tz of targetZones) {
      const normalizedZoneName = tz.areaName.trim().toLowerCase();
      const firstKeyword = normalizedZoneName.split(/[-–—/،\s]+/)[0] || normalizedZoneName;

      const hasOutletInZone = outletPoints.some((op) => {
        const distKm = haversineKm(tz.lat, tz.lng, op.lat, op.lng);
        const areaMatch =
          firstKeyword.length >= 3 && op.areaText.toLowerCase().includes(firstKeyword);
        return distKm <= 0.85 || areaMatch;
      });

      if (!hasOutletInZone) {
        unenteredZonePoints.push({
          uid: `zone-${tz.id}`,
          kind: 'TARGET_ZONE',
          tier: 'RED_UNENTERED',
          title: `منطقة غير ممسوحة: ${tz.areaName}`,
          code: 'منطقة مستهدفة',
          areaText: tz.areaName,
          ownerName: tz.notes || 'لم يتم إضافة أي منفذ في هذه المنطقة بعد',
          ownerPhone: '—',
          promoterName: 'غير مغطاة بعد',
          lat: tz.lat,
          lng: tz.lng,
          googleMapsUrl: `https://www.google.com/maps?q=${tz.lat},${tz.lng}`,
          initialCount: 0,
          rescanCount: 0,
          lastScannedAt: null,
          customZoneId: tz.id,
        });
      }
    }

    return [...outletPoints, ...unenteredZonePoints];
  }, [outlets, scans, targetZones]);

  const promoterNames = useMemo(() => {
    const set = new Set<string>();
    for (const p of mapPoints) {
      if (p.kind === 'OUTLET' && p.promoterName) {
        set.add(p.promoterName);
      }
    }
    return Array.from(set);
  }, [mapPoints]);

  const filteredPoints = useMemo(() => {
    return mapPoints.filter((pt) => {
      if (tierFilter !== 'ALL' && pt.tier !== tierFilter) return false;
      if (promoterFilter && pt.promoterName !== promoterFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hay = `${pt.title} ${pt.areaText} ${pt.code} ${pt.promoterName} ${pt.ownerName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [mapPoints, tierFilter, promoterFilter, searchQuery]);

  const stats = useMemo(() => {
    const green = mapPoints.filter((p) => p.tier === 'GREEN_RESCANNED').length;
    const yellow = mapPoints.filter((p) => p.tier === 'YELLOW_INITIAL_ONLY').length;
    const red = mapPoints.filter((p) => p.tier === 'RED_UNENTERED').length;
    return { green, yellow, red, total: mapPoints.length };
  }, [mapPoints]);

  const selectedPoint = useMemo(
    () => filteredPoints.find((p) => p.uid === selectedPointUid) || filteredPoints[0] || null,
    [filteredPoints, selectedPointUid]
  );

  const handleAddTargetZone = (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(newZoneForm.lat);
    const lng = Number(newZoneForm.lng);
    if (!newZoneForm.areaName.trim() || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
    const next: TargetZoneRecord[] = [
      {
        id: `tz-${Date.now()}`,
        areaName: newZoneForm.areaName.trim(),
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        notes: newZoneForm.notes.trim() || 'منطقة مستهدفة للمسح الميداني',
      },
      ...targetZones,
    ];
    setTargetZones(next);
    saveTargetZones(next);
    setAddZoneModalOpen(false);
    setNewZoneForm({ areaName: '', lat: '15.3547', lng: '44.2066', notes: '' });
  };

  const handleDeleteTargetZone = (zoneId: string) => {
    const next = targetZones.filter((z) => z.id !== zoneId);
    setTargetZones(next);
    saveTargetZones(next);
  };

  // Compute bounding box for interactive radar/coordinate map
  const bounds = useMemo(() => {
    const pts = filteredPoints.length > 0 ? filteredPoints : mapPoints;
    if (pts.length === 0) {
      return { minLat: 15.27, maxLat: 15.42, minLng: 44.15, maxLng: 44.25 };
    }
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const p of pts) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lng < minLng) minLng = p.lng;
      if (p.lng > maxLng) maxLng = p.lng;
    }
    const latPad = Math.max(0.015, (maxLat - minLat) * 0.18);
    const lngPad = Math.max(0.015, (maxLng - minLng) * 0.18);
    return {
      minLat: minLat - latPad,
      maxLat: maxLat + latPad,
      minLng: minLng - lngPad,
      maxLng: maxLng + lngPad,
    };
  }, [filteredPoints, mapPoints]);

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="p-5 sm:p-6 rounded-3xl ringo-hero-sovereign text-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-[#FDE68A]">
            <Compass className="w-4 h-4" />
            <span>خريطة التغطية الميدانية للمناطق والمنافذ المرفقة من تطبيق المروجين</span>
          </div>
          <h2 className="text-lg sm:text-2xl font-display font-extrabold">
            التصنيف الجغرافي الثلاثي للمناطق (أخضر · أصفر · أحمر)
          </h2>
          <p className="text-xs text-white/85 max-w-3xl leading-relaxed">
            تُحدَّد نقاط ومناطق الخريطة تلقائياً استناداً إلى المواقع الجغرافية وروابط الخريطة التي يرفقها المروجون عند مسح المنافذ عبر تطبيقهم.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setAddZoneModalOpen(true)}
            className="ringo-btn-gold px-4 py-2.5 min-h-[44px] rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة منطقة مستهدفة (حمراء)</span>
          </button>
          <button
            type="button"
            onClick={loadData}
            className="ringo-btn-hero-light px-4 py-2.5 min-h-[44px] rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 text-[#991B1B] ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث الخريطة</span>
          </button>
        </div>
      </div>

      {/* 3-Color Interactive Legend & KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {/* GREEN: Scanned + Rescanned */}
        <button
          type="button"
          onClick={() => setTierFilter(tierFilter === 'GREEN_RESCANNED' ? 'ALL' : 'GREEN_RESCANNED')}
          className={`p-4 rounded-2xl text-right transition-all cursor-pointer border-2 ${
            tierFilter === 'GREEN_RESCANNED'
              ? 'bg-[#F0FDF4] dark:bg-[#16A34A]/20 border-[#16A34A] shadow-md'
              : 'bg-white dark:bg-[#171A21] border-[#BBF7D0] dark:border-[#16A34A]/40 hover:border-[#16A34A]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-extrabold text-[#15803D] dark:text-[#4ADE80]">
              <span className="w-3.5 h-3.5 rounded-full bg-[#16A34A] ring-4 ring-[#16A34A]/20 shrink-0" />
              اللون الأخضر · مسح + إعادة مسح
            </span>
            <span className="text-2xl font-display font-extrabold font-mono-nums text-[#15803D] dark:text-[#4ADE80]">
              {stats.green}
            </span>
          </div>
          <p className="text-[11px] text-[#525866] dark:text-[#9CA3AF] mt-2 leading-relaxed">
            المناطق والمنافذ التي تم مسحها أولياً وأُعيد مسحها وتحديثها عبر مواقع المروجين.
          </p>
        </button>

        {/* YELLOW: Initial Scan Only */}
        <button
          type="button"
          onClick={() => setTierFilter(tierFilter === 'YELLOW_INITIAL_ONLY' ? 'ALL' : 'YELLOW_INITIAL_ONLY')}
          className={`p-4 rounded-2xl text-right transition-all cursor-pointer border-2 ${
            tierFilter === 'YELLOW_INITIAL_ONLY'
              ? 'bg-[#FEFCE8] dark:bg-[#EAB308]/20 border-[#EAB308] shadow-md'
              : 'bg-white dark:bg-[#171A21] border-[#FEF08A] dark:border-[#EAB308]/40 hover:border-[#EAB308]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-extrabold text-[#A16207] dark:text-[#FACC15]">
              <span className="w-3.5 h-3.5 rounded-full bg-[#EAB308] ring-4 ring-[#EAB308]/25 shrink-0" />
              اللون الأصفر · تم مسحها فقط
            </span>
            <span className="text-2xl font-display font-extrabold font-mono-nums text-[#A16207] dark:text-[#FACC15]">
              {stats.yellow}
            </span>
          </div>
          <p className="text-[11px] text-[#525866] dark:text-[#9CA3AF] mt-2 leading-relaxed">
            المناطق والمنافذ التي تم مسحها أولياً فقط عبر خرائط المروجين وبانتظار دورة إعادة المسح.
          </p>
        </button>

        {/* RED: Unentered Areas */}
        <button
          type="button"
          onClick={() => setTierFilter(tierFilter === 'RED_UNENTERED' ? 'ALL' : 'RED_UNENTERED')}
          className={`p-4 rounded-2xl text-right transition-all cursor-pointer border-2 ${
            tierFilter === 'RED_UNENTERED'
              ? 'bg-[#FEF2F2] dark:bg-[#DC2626]/20 border-[#DC2626] shadow-md'
              : 'bg-white dark:bg-[#171A21] border-[#FECACA] dark:border-[#DC2626]/40 hover:border-[#DC2626]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-extrabold text-[#B91C1C] dark:text-[#F87171]">
              <span className="w-3.5 h-3.5 rounded-full bg-[#DC2626] ring-4 ring-[#DC2626]/25 shrink-0" />
              اللون الأحمر · لم يتم الدخول إليها
            </span>
            <span className="text-2xl font-display font-extrabold font-mono-nums text-[#B91C1C] dark:text-[#F87171]">
              {stats.red}
            </span>
          </div>
          <p className="text-[11px] text-[#525866] dark:text-[#9CA3AF] mt-2 leading-relaxed">
            المناطق المستهدفة التي لم يدخلها المروجون ولم يُرفق منها أي موقع منفذ حتى الآن.
          </p>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="p-3.5 rounded-2xl ringo-card flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['ALL', `الكل (${stats.total})`],
              ['GREEN_RESCANNED', `أخضر: مسح + إعادة مسح (${stats.green})`],
              ['YELLOW_INITIAL_ONLY', `أصفر: مسح فقط (${stats.yellow})`],
              ['RED_UNENTERED', `أحمر: لم يتم الدخول إليها (${stats.red})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTierFilter(id)}
              className={`px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                tierFilter === id
                  ? 'bg-[#991B1B] text-white shadow-xs'
                  : 'bg-[#F3F4F6] dark:bg-[#14171F] text-[#525866] dark:text-[#9CA3AF] hover:text-[#111318] dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بالمنطقة أو المنفذ أو المروج..."
              className="ringo-input w-full pr-8 pl-3 py-2 text-xs rounded-xl"
            />
          </div>

          <select
            value={promoterFilter}
            onChange={(e) => setPromoterFilter(e.target.value)}
            className="ringo-input px-3 py-2 text-xs rounded-xl"
          >
            <option value="">كل المروجين</option>
            {promoterNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Map + Selected Point Inspector Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Map Container (8 cols) */}
        <div className="lg:col-span-8 rounded-2xl ringo-card overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-[#E5E7EB] dark:border-[#2A2F3A] flex flex-wrap items-center justify-between gap-2 bg-[#F9FAFB] dark:bg-[#14171F]">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#991B1B] dark:text-[#F59E0B]" />
              <h3 className="text-xs sm:text-sm font-display font-bold">
                الخريطة التفاعلية لمواقع المنافذ والمناطق
              </h3>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-bold">
              <span className="inline-flex items-center gap-1 text-[#15803D] dark:text-[#4ADE80]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A]" /> أخضر ({stats.green})
              </span>
              <span className="inline-flex items-center gap-1 text-[#A16207] dark:text-[#FACC15]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#EAB308]" /> أصفر ({stats.yellow})
              </span>
              <span className="inline-flex items-center gap-1 text-[#B91C1C] dark:text-[#F87171]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626]" /> أحمر ({stats.red})
              </span>
            </div>
          </div>

          {loading ? (
            <div className="h-[460px] flex flex-col items-center justify-center gap-2 text-[#525866] dark:text-[#9CA3AF]">
              <Loader2 className="w-6 h-6 animate-spin text-[#991B1B]" />
              <span className="text-xs font-semibold">جاري تحميل إحداثيات ومواقع المروجين...</span>
            </div>
          ) : runtimeApiKey ? (
            <div className="h-[480px] w-full relative">
              <APIProvider apiKey={runtimeApiKey} language="ar" region="YE">
                <GoogleMap
                  defaultCenter={{ lat: 15.3547, lng: 44.2066 }}
                  defaultZoom={12}
                  mapId="RINGO_ADMIN_COVERAGE_MAP"
                  gestureHandling="greedy"
                  disableDefaultUI={false}
                >
                  {filteredPoints.map((pt) => {
                    const meta = TIER_META[pt.tier];
                    const isSelected = selectedPoint?.uid === pt.uid;
                    return (
                      <AdvancedMarker
                        key={pt.uid}
                        position={{ lat: pt.lat, lng: pt.lng }}
                        onClick={() => setSelectedPointUid(pt.uid)}
                      >
                        <div
                          className={`group relative flex flex-col items-center cursor-pointer transition-transform ${
                            isSelected ? 'scale-125 z-30' : 'hover:scale-110 z-10'
                          }`}
                        >
                          <div
                            style={{ backgroundColor: meta.hex }}
                            className={`px-2 py-1 rounded-full text-white text-[10px] font-bold shadow-lg border-2 border-white flex items-center gap-1 whitespace-nowrap ${
                              isSelected ? 'ring-4 ring-black/20' : ''
                            }`}
                          >
                            <span className="w-2 h-2 rounded-full bg-white" />
                            <span>{pt.areaText}</span>
                          </div>
                          <div
                            style={{ borderTopColor: meta.hex }}
                            className="w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[8px]"
                          />
                        </div>
                      </AdvancedMarker>
                    );
                  })}
                </GoogleMap>
              </APIProvider>
            </div>
          ) : (
            /* High-Precision Interactive Geographic Coverage Map + Live Google Map Satellite/Road Frame */
            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x md:divide-x-reverse divide-[#E5E7EB] dark:divide-[#2A2F3A]">
              {/* Interactive 3-Color Geo Radar Canvas */}
              <div className="relative h-[440px] bg-[#0F172A] overflow-hidden select-none p-4 flex flex-col justify-between">
                {/* Subtle Coordinate Grid */}
                <div
                  className="absolute inset-0 opacity-20 pointer-events-none"
                  style={{
                    backgroundImage:
                      'linear-gradient(to right, #334155 1px, transparent 1px), linear-gradient(to bottom, #334155 1px, transparent 1px)',
                    backgroundSize: '36px 36px',
                  }}
                />

                <div className="relative z-10 flex items-center justify-between text-[11px] text-slate-300 bg-slate-900/80 backdrop-blur-xs px-3 py-1.5 rounded-xl border border-slate-700/70">
                  <span className="font-bold">خريطة توزيع المواقع الميدانية ({filteredPoints.length} موقع)</span>
                  <span className="font-mono-nums text-[10px] text-amber-300">اضغط على أي دائرة لعرض موقعها</span>
                </div>

                {/* Plotted Pins */}
                <div className="relative flex-1 my-2 rounded-xl border border-slate-800/90 bg-slate-950/50 overflow-hidden">
                  {filteredPoints.map((pt) => {
                    const meta = TIER_META[pt.tier];
                    const isSelected = selectedPoint?.uid === pt.uid;
                    const xPct =
                      ((pt.lng - bounds.minLng) / Math.max(0.0001, bounds.maxLng - bounds.minLng)) * 84 + 8;
                    const yPct =
                      (1 - (pt.lat - bounds.minLat) / Math.max(0.0001, bounds.maxLat - bounds.minLat)) * 80 + 10;

                    return (
                      <button
                        key={pt.uid}
                        type="button"
                        onClick={() => setSelectedPointUid(pt.uid)}
                        style={{
                          left: `${Math.min(92, Math.max(8, xPct))}%`,
                          top: `${Math.min(90, Math.max(10, yPct))}%`,
                        }}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center group cursor-pointer transition-all ${
                          isSelected ? 'z-30 scale-125' : 'z-10 hover:scale-110 hover:z-20'
                        }`}
                        title={`${pt.title} (${pt.areaText})`}
                      >
                        <span
                          style={{ backgroundColor: meta.hex }}
                          className={`w-7 h-7 rounded-full border-2 border-white shadow-lg flex items-center justify-center text-white text-[10px] font-extrabold ${
                            isSelected ? 'ring-4 ring-white/40 animate-pulse' : ''
                          }`}
                        >
                          {pt.kind === 'TARGET_ZONE' ? '!' : pt.rescanCount > 0 ? '✓' : '1'}
                        </span>
                        <span
                          style={{ backgroundColor: meta.hex }}
                          className="mt-1 px-2 py-0.5 rounded-md text-[10px] font-bold text-white shadow-md whitespace-nowrap max-w-[125px] truncate border border-white/30"
                        >
                          {pt.areaText}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="relative z-10 flex items-center justify-between text-[10px] text-slate-400 px-1">
                  <span>شمال شرق: {bounds.maxLat.toFixed(3)}, {bounds.maxLng.toFixed(3)}</span>
                  <span>جنوب غرب: {bounds.minLat.toFixed(3)}, {bounds.minLng.toFixed(3)}</span>
                </div>
              </div>

              {/* Embedded Google Maps Live View of Selected Point */}
              <div className="h-[440px] flex flex-col bg-[#F9FAFB] dark:bg-[#14171F]">
                <div className="px-3.5 py-2.5 border-b border-[#E5E7EB] dark:border-[#2A2F3A] flex items-center justify-between text-xs">
                  <span className="font-bold text-[#111318] dark:text-[#F3F4F6] truncate">
                    {selectedPoint
                      ? `معاينة خريطة قوقل: ${selectedPoint.areaText} (${selectedPoint.title})`
                      : 'معاينة خريطة قوقل'}
                  </span>
                  {selectedPoint && (
                    <a
                      href={selectedPoint.googleMapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-bold text-[#991B1B] dark:text-[#F59E0B] inline-flex items-center gap-1 hover:underline shrink-0"
                    >
                      <span>فتح في قوقل ماب</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                {selectedPoint ? (
                  <iframe
                    key={`${selectedPoint.lat}-${selectedPoint.lng}`}
                    title="معاينة الموقع على خرائط قوقل"
                    src={`https://maps.google.com/maps?q=${selectedPoint.lat},${selectedPoint.lng}&z=15&output=embed&hl=ar`}
                    className="w-full flex-1 border-0"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex-1 flex items-center justify-center text-xs text-[#6B7280]">
                    اختر نقطة من الخريطة لعرض موقعها الجغرافي
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Selected Point Details Card (4 cols) */}
        <div className="lg:col-span-4 rounded-2xl ringo-card p-5 flex flex-col justify-between gap-4">
          {selectedPoint ? (
            <>
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-extrabold border inline-flex items-center gap-1.5 ${
                      TIER_META[selectedPoint.tier].bgBadge
                    }`}
                  >
                    <span className={`w-2.5 h-2.5 rounded-full ${TIER_META[selectedPoint.tier].dotClass}`} />
                    {TIER_META[selectedPoint.tier].shortLabel}
                  </span>
                  <span className="text-xs font-mono-nums font-bold text-[#6B7280]">
                    {selectedPoint.code}
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-display font-extrabold text-[#111318] dark:text-[#F3F4F6]">
                    {selectedPoint.title}
                  </h3>
                  <p className="text-xs font-bold text-[#991B1B] dark:text-[#F59E0B] mt-0.5">
                    المنطقة: {selectedPoint.areaText}
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A] space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#6B7280]">المروج المسؤول:</span>
                    <span className="font-bold text-[#111318] dark:text-[#F3F4F6]">
                      {selectedPoint.promoterName}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#6B7280]">مالك المنفذ / الملاحظة:</span>
                    <span className="font-bold text-[#111318] dark:text-[#F3F4F6]">
                      {selectedPoint.ownerName}
                    </span>
                  </div>
                  {selectedPoint.kind === 'OUTLET' && (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="text-[#6B7280]">مرات المسح الأولي:</span>
                        <span className="font-mono-nums font-bold text-[#111318] dark:text-[#F3F4F6]">
                          {selectedPoint.initialCount}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#6B7280]">مرات إعادة المسح:</span>
                        <span
                          className={`font-mono-nums font-extrabold ${
                            selectedPoint.rescanCount > 0 ? 'text-[#16A34A]' : 'text-[#D97706]'
                          }`}
                        >
                          {selectedPoint.rescanCount}
                        </span>
                      </div>
                    </>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="text-[#6B7280]">الإحداثيات الجغرافية:</span>
                    <span dir="ltr" className="font-mono-nums text-[11px] font-bold">
                      {selectedPoint.lat.toFixed(5)}, {selectedPoint.lng.toFixed(5)}
                    </span>
                  </div>
                  {selectedPoint.lastScannedAt && (
                    <div className="flex items-center justify-between">
                      <span className="text-[#6B7280]">آخر مسح ميداني:</span>
                      <span className="font-mono-nums text-[11px]">
                        {new Date(selectedPoint.lastScannedAt).toLocaleString('ar-YE')}
                      </span>
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-[#F3F4F6]/70 dark:bg-[#1E222B] text-[11px] text-[#525866] dark:text-[#9CA3AF] leading-relaxed">
                  {TIER_META[selectedPoint.tier].description}
                </div>
              </div>

              <div className="space-y-2 pt-2">
                <a
                  href={selectedPoint.googleMapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full py-2.5 px-4 rounded-xl ringo-btn-crimson text-xs font-bold inline-flex items-center justify-center gap-2"
                >
                  <Navigation className="w-4 h-4" />
                  <span>فتح الموقع الجغرافي في خرائط قوقل</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>

                {selectedPoint.kind === 'TARGET_ZONE' && selectedPoint.customZoneId && (
                  <button
                    type="button"
                    onClick={() => handleDeleteTargetZone(selectedPoint.customZoneId!)}
                    className="w-full py-2 px-4 rounded-xl border border-[#FECACA] dark:border-[#DC2626]/40 text-[#DC2626] text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[#FEF2F2] dark:hover:bg-[#DC2626]/15 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>حذف هذه المنطقة المستهدفة</span>
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="py-16 text-center text-xs text-[#6B7280]">
              لا توجد مواقع مطابقة للفلتر الحالي.
            </div>
          )}
        </div>
      </div>

      {/* Color-Coded Outlets & Areas Table */}
      <div className="rounded-2xl ringo-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5E7EB] dark:border-[#2A2F3A] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
              بيان التغطية التفصيلي للمناطق والمنافذ حسب اللون
            </h3>
            <p className="text-xs text-[#6B7280] mt-0.5">
              اضغط على أي صف لتحديد موقعه مباشرة على الخريطة أعلاه
            </p>
          </div>
          <span className="text-xs font-mono-nums font-bold text-[#991B1B] dark:text-[#F59E0B]">
            إجمالي النقاط المعروضة: {filteredPoints.length}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-[#F9FAFB] dark:bg-[#14171F] text-[#525866] dark:text-[#9CA3AF] border-b border-[#E5E7EB] dark:border-[#2A2F3A]">
              <tr>
                <th className="py-3 px-4 font-bold">حالة التغطية (اللون)</th>
                <th className="py-3 px-4 font-bold">المنطقة</th>
                <th className="py-3 px-4 font-bold">المنفذ / النقطة</th>
                <th className="py-3 px-4 font-bold">المروج</th>
                <th className="py-3 px-4 font-bold">المسح الأولي</th>
                <th className="py-3 px-4 font-bold">إعادة المسح</th>
                <th className="py-3 px-4 font-bold">الإحداثيات</th>
                <th className="py-3 px-4 font-bold">رابط الموقع</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#2A2F3A]">
              {filteredPoints.map((pt) => {
                const meta = TIER_META[pt.tier];
                const isSelected = selectedPoint?.uid === pt.uid;
                return (
                  <tr
                    key={pt.uid}
                    onClick={() => setSelectedPointUid(pt.uid)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#FEF2F2]/60 dark:bg-[#991B1B]/15'
                        : 'hover:bg-[#F9FAFB] dark:hover:bg-[#1E222B]/60'
                    }`}
                  >
                    <td className="py-3 px-4">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold border inline-flex items-center gap-1.5 ${meta.bgBadge}`}
                      >
                        <span className={`w-2 h-2 rounded-full ${meta.dotClass}`} />
                        {meta.shortLabel}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-bold text-[#111318] dark:text-[#F3F4F6]">
                      {pt.areaText}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-[#111318] dark:text-[#F3F4F6]">{pt.title}</div>
                      <div className="text-[11px] text-[#6B7280]">{pt.code}</div>
                    </td>
                    <td className="py-3 px-4 font-semibold">{pt.promoterName}</td>
                    <td className="py-3 px-4 font-mono-nums font-bold">{pt.initialCount}</td>
                    <td className="py-3 px-4 font-mono-nums font-bold">
                      <span className={pt.rescanCount > 0 ? 'text-[#16A34A]' : 'text-[#6B7280]'}>
                        {pt.rescanCount}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono-nums text-[11px]" dir="ltr">
                      {pt.lat.toFixed(4)}, {pt.lng.toFixed(4)}
                    </td>
                    <td className="py-3 px-4">
                      <a
                        href={pt.googleMapsUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-[#991B1B] dark:text-[#F59E0B] font-bold hover:underline"
                      >
                        <span>خرائط قوقل</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Add Target Area (Red until entered by a promoter) */}
      {addZoneModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setAddZoneModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white dark:bg-[#171A21] border border-[#E5E7EB] dark:border-[#2A2F3A] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#E5E7EB] dark:border-[#2A2F3A] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-[#DC2626]" />
                <h3 className="text-sm font-display font-extrabold">
                  إضافة منطقة مستهدفة للمراقبة على الخريطة
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAddZoneModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6B7280] hover:bg-[#F3F4F6] dark:hover:bg-[#1E222B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddTargetZone} className="p-5 space-y-4 text-xs">
              <p className="text-[#525866] dark:text-[#9CA3AF] leading-relaxed">
                ستظهر هذه المنطقة باللون <strong className="text-[#DC2626]">الأحمر</strong> على الخريطة حتى يقوم أحد المروجين بالدخول إليها وإضافة منفذ فيها، وعندها تتحول تلقائياً إلى <strong className="text-[#EAB308]">الأصفر</strong> ثم <strong className="text-[#16A34A]">الأخضر</strong> عند إعادة المسح.
              </p>

              <div className="space-y-1.5">
                <label className="font-bold block">اسم المنطقة المستهدفة *</label>
                <input
                  type="text"
                  required
                  value={newZoneForm.areaName}
                  onChange={(e) => setNewZoneForm({ ...newZoneForm, areaName: e.target.value })}
                  placeholder="مثال: السنينة - شارع الثلاثين"
                  className="ringo-input w-full px-3.5 py-2.5 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="font-bold block">خط العرض (Latitude) *</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={newZoneForm.lat}
                    onChange={(e) => setNewZoneForm({ ...newZoneForm, lat: e.target.value })}
                    className="ringo-input w-full px-3.5 py-2.5 rounded-xl font-mono-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="font-bold block">خط الطول (Longitude) *</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={newZoneForm.lng}
                    onChange={(e) => setNewZoneForm({ ...newZoneForm, lng: e.target.value })}
                    className="ringo-input w-full px-3.5 py-2.5 rounded-xl font-mono-nums"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold block">ملاحظة تشغيلية</label>
                <input
                  type="text"
                  value={newZoneForm.notes}
                  onChange={(e) => setNewZoneForm({ ...newZoneForm, notes: e.target.value })}
                  placeholder="مثال: منطقة توسع جديدة مطلوبة هذا الأسبوع"
                  className="ringo-input w-full px-3.5 py-2.5 rounded-xl"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddZoneModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#2A2F3A] font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl ringo-btn-crimson font-bold cursor-pointer"
                >
                  إضافة المنطقة للخريطة
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
