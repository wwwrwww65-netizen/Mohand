import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  ClipboardPaste,
  ClipboardPlus,
  ExternalLink,
  Link2,
  Loader2,
  Lock,
  MapPin,
  PackageCheck,
  Plus,
  RefreshCcw,
  Search,
  Send,
  Store,
  Trophy,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest, isLocalBackendMode } from '../lib/api.ts';
import { enqueueOutboxItem } from '../lib/offline-outbox.ts';
import { ARABIC_LABELS, parseGoogleMapsUrl } from '../shared/business-rules.ts';
import type {
  AttendanceEvaluation,
  AvailabilitySource,
  AvailabilityStatus,
  ProductSize,
  SystemPolicySettings,
} from '../shared/types.ts';
import { ProtectedVisitPhoto, StatusText } from '../components/CommonUI.tsx';
import { CameraCapture } from './CameraCapture.tsx';
import { GoogleMapAreaPickerModal } from './GoogleMapAreaPicker.tsx';

interface RefData {
  distributors: Array<{ id: number; name: string; status: string }>;
  supervisors: Array<{ id: number; name: string; status: string }>;
  settings: SystemPolicySettings;
}

interface AllowedOutlet {
  id: number;
  outletCode: string;
  currentName: string;
  currentOwnerName: string;
  currentOwnerPhone: string;
  currentDistributorId: number | null;
  currentSupervisorId: number | null;
  currentAreaText: string;
  currentAvailabilityStatus: AvailabilityStatus;
  currentProductSizes: ProductSize[];
  currentAvailabilitySource: AvailabilitySource | null;
  currentCompetitorName: string;
  currentNote: string;
  ownerPromoterName: string;
  distributorName: string;
  supervisorName: string;
  lastScannedAt: string | null;
  googleMapsUrl?: string | null;
  latitude?: string | null;
  longitude?: string | null;
  isOwnedByMe: boolean;
  isDelegatedToMe: boolean;
  activeDelegation: { id: number; delegationCode: string; reason: string; validUntil: string } | null;
}

type FieldKey =
  | 'outletName'
  | 'ownerName'
  | 'ownerPhone'
  | 'availability'
  | 'availabilitySource'
  | 'competitorName'
  | 'distributorName'
  | 'supervisorName'
  | 'areaText'
  | 'googleMapsUrl'
  | 'note'
  | 'photo';

const QUICK_NOTES = [
  'لا توجد ملاحظات',
  'طلب إعادة تعبئة وتوريد',
  'المنفذ مهتم بالعروض الجديدة',
  'الرف يحتاج ترتيب وتحديث عرض',
];

export function PromoterScanFlow({
  refData,
  evaluation,
  isOffline,
  isCheckedIn = true,
  requestedMode,
  onModeConsumed,
  onOpenTaskSelector,
  onOpenCheckIn,
  onCompleted,
}: {
  refData: RefData;
  evaluation: AttendanceEvaluation | null;
  isOffline: boolean;
  isCheckedIn?: boolean;
  requestedMode?: 'MENU' | 'INITIAL' | 'RESCAN' | null;
  onModeConsumed?: () => void;
  onOpenTaskSelector?: () => void;
  onOpenCheckIn?: () => void;
  onCompleted: () => void;
}) {
  const { user } = useAuth();
  const dailyTaskMode = evaluation?.dailyTaskMode ?? null;
  const canChangeDailyTask = Boolean(evaluation?.canChangeDailyTaskMode);
  const [mode, setMode] = useState<'MENU' | 'INITIAL' | 'RESCAN_LIST' | 'RESCAN_DETAIL' | 'RESCAN_FORM'>('MENU');
  const [selectedOutlet, setSelectedOutlet] = useState<AllowedOutlet | null>(null);
  const [outletDetailData, setOutletDetailData] = useState<Record<string, unknown> | null>(null);
  const [allowedOutlets, setAllowedOutlets] = useState<AllowedOutlet[]>([]);
  const [loadingOutlets, setLoadingOutlets] = useState(false);
  const [search, setSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [successInfo, setSuccessInfo] = useState<{
    code: string;
    offline: boolean;
    wasRescan: boolean;
    outletName: string;
  } | null>(null);

  const activeDistributors = useMemo(
    () => refData.distributors.filter((d) => d.status === 'ACTIVE'),
    [refData.distributors],
  );
  const activeSupervisors = useMemo(
    () => refData.supervisors.filter((s) => s.status === 'ACTIVE'),
    [refData.supervisors],
  );

  const lastDefaultsRef = useRef({
    distributorName: '',
    supervisorName: '',
    areaText: user?.areaName || '',
  });

  useEffect(() => {
    if (!lastDefaultsRef.current.areaText && user?.areaName) {
      lastDefaultsRef.current.areaText = user.areaName;
    }
  }, [user?.areaName]);

  const secOutletRef = useRef<HTMLDivElement | null>(null);
  const secAvailRef = useRef<HTMLDivElement | null>(null);
  const secCompRef = useRef<HTMLDivElement | null>(null);
  const secDistRef = useRef<HTMLDivElement | null>(null);
  const secPhotoRef = useRef<HTMLDivElement | null>(null);

  const [outletName, setOutletName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [availabilityStatus, setAvailabilityStatus] = useState<AvailabilityStatus>('AVAILABLE');
  const [productSizes, setProductSizes] = useState<ProductSize[]>([]);
  const [availabilitySource, setAvailabilitySource] = useState<AvailabilitySource | null>(null);
  const [competitorName, setCompetitorName] = useState('');
  const [distributorName, setDistributorName] = useState(lastDefaultsRef.current.distributorName);
  const [supervisorName, setSupervisorName] = useState(lastDefaultsRef.current.supervisorName);
  const [areaText, setAreaText] = useState(lastDefaultsRef.current.areaText);
  const [googleMapsUrl, setGoogleMapsUrl] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [mapPickerOpen, setMapPickerOpen] = useState(false);
  const [note, setNote] = useState('');
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);

  const parsedMapPreview = useMemo(() => parseGoogleMapsUrl(googleMapsUrl), [googleMapsUrl]);

  const handleMapsUrlChange = (val: string) => {
    setGoogleMapsUrl(val);
    clearFieldError('googleMapsUrl');
    const parsed = parseGoogleMapsUrl(val);
    if (parsed.valid && parsed.lat !== null && parsed.lng !== null) {
      setCoords({ lat: parsed.lat, lng: parsed.lng });
    }
  };

  const handlePasteMapsUrl = async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (txt) handleMapsUrlChange(txt.trim());
    } catch {
      // ignore if clipboard permission blocked
    }
  };

  const clearFieldError = (key: FieldKey) => {
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const resetForm = useCallback(() => {
    setOutletName('');
    setOwnerName('');
    setOwnerPhone('');
    setAvailabilityStatus('AVAILABLE');
    setProductSizes([]);
    setAvailabilitySource(null);
    setCompetitorName('');
    setDistributorName(lastDefaultsRef.current.distributorName || '');
    setSupervisorName(lastDefaultsRef.current.supervisorName || '');
    setAreaText(lastDefaultsRef.current.areaText || user?.areaName || '');
    setGoogleMapsUrl('');
    setCoords(null);
    setNote('');
    setPhotoBase64(null);
    setError(null);
    setFieldErrors({});
  }, [user?.areaName]);

  const loadAllowedOutlets = useCallback(async () => {
    setLoadingOutlets(true);
    try {
      const q = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const res = await apiRequest<{ outlets: AllowedOutlet[] }>(`/api/outlets${q}`);
      setAllowedOutlets(res.outlets);
      localStorage.setItem('ringo_cached_outlets', JSON.stringify(res.outlets));
    } catch {
      const cached = localStorage.getItem('ringo_cached_outlets');
      if (cached) {
        try {
          setAllowedOutlets(JSON.parse(cached));
        } catch {
          setAllowedOutlets([]);
        }
      }
    } finally {
      setLoadingOutlets(false);
    }
  }, [search]);

  useEffect(() => {
    if (mode === 'RESCAN_LIST') {
      loadAllowedOutlets();
    }
  }, [mode, loadAllowedOutlets]);

  useEffect(() => {
    if (!requestedMode) return;
    setSuccessInfo(null);
    if (!isCheckedIn || !dailyTaskMode) {
      setMode('MENU');
      onModeConsumed?.();
      return;
    }
    if (requestedMode === 'INITIAL' && dailyTaskMode === 'INITIAL') {
      resetForm();
      setMode('INITIAL');
    } else if (requestedMode === 'RESCAN' && dailyTaskMode === 'RESCAN') {
      setMode('RESCAN_LIST');
    } else {
      setMode('MENU');
    }
    onModeConsumed?.();
  }, [requestedMode, isCheckedIn, dailyTaskMode, resetForm, onModeConsumed]);

  // If the promoter changes their daily task (before first scan), reset mode if mismatched
  useEffect(() => {
    if (dailyTaskMode === 'INITIAL' && (mode === 'RESCAN_LIST' || mode === 'RESCAN_DETAIL' || mode === 'RESCAN_FORM')) {
      setMode('MENU');
    } else if (dailyTaskMode === 'RESCAN' && mode === 'INITIAL') {
      setMode('MENU');
    }
  }, [dailyTaskMode, mode]);

  const openRescanDetail = async (outlet: AllowedOutlet) => {
    setSelectedOutlet(outlet);
    setMode('RESCAN_DETAIL');
    setOutletDetailData(null);
    try {
      const res = await apiRequest<Record<string, unknown>>(`/api/outlets/${outlet.id}`);
      setOutletDetailData(res);
    } catch {
      // offline fallback
    }
  };

  const startRescanForm = (outlet: AllowedOutlet) => {
    setSelectedOutlet(outlet);
    setOutletName(outlet.currentName);
    setOwnerName(outlet.currentOwnerName);
    setOwnerPhone(outlet.currentOwnerPhone);
    setAvailabilityStatus(outlet.currentAvailabilityStatus);
    setProductSizes(Array.isArray(outlet.currentProductSizes) ? outlet.currentProductSizes : []);
    setAvailabilitySource(outlet.currentAvailabilitySource);
    setCompetitorName(outlet.currentCompetitorName || '');
    setDistributorName(outlet.distributorName && outlet.distributorName !== '—' ? outlet.distributorName : '');
    setSupervisorName(outlet.supervisorName && outlet.supervisorName !== '—' ? outlet.supervisorName : '');
    setAreaText(outlet.currentAreaText || '');
    setGoogleMapsUrl(outlet.googleMapsUrl || '');
    const parsedLat = outlet.latitude ? Number(outlet.latitude) : NaN;
    const parsedLng = outlet.longitude ? Number(outlet.longitude) : NaN;
    setCoords(
      Number.isFinite(parsedLat) && Number.isFinite(parsedLng)
        ? { lat: parsedLat, lng: parsedLng }
        : null,
    );
    setNote('');
    setPhotoBase64(null);
    setError(null);
    setFieldErrors({});
    setMode('RESCAN_FORM');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toggleSize = (size: ProductSize) => {
    clearFieldError('availability');
    if (availabilityStatus === 'UNAVAILABLE') {
      setAvailabilityStatus('AVAILABLE');
      setProductSizes([size]);
      return;
    }
    setProductSizes((prev) =>
      prev.includes(size) ? prev.filter((s) => s !== size) : [...prev, size],
    );
  };

  const toggleUnavailable = () => {
    clearFieldError('availability');
    clearFieldError('availabilitySource');
    if (availabilityStatus === 'UNAVAILABLE') {
      setAvailabilityStatus('AVAILABLE');
    } else {
      setAvailabilityStatus('UNAVAILABLE');
      setProductSizes([]);
      setAvailabilitySource(null);
    }
  };

  const sectionCompletion = useMemo(() => {
    const s1 =
      outletName.trim().length >= 2 &&
      ownerName.trim().length >= 2 &&
      ownerPhone.trim().length >= 7;
    const s2 =
      availabilityStatus === 'UNAVAILABLE' ||
      (productSizes.length > 0 && Boolean(availabilitySource));
    const s3 =
      competitorName.trim().length >= 1 &&
      distributorName.trim().length >= 2 &&
      supervisorName.trim().length >= 2 &&
      areaText.trim().length >= 2 &&
      (!googleMapsUrl.trim() || parsedMapPreview.valid);
    const s4 = note.trim().length >= 1;
    const doneCount = [s1, s2, s3, s4].filter(Boolean).length;
    return { s1, s2, s3, s4, doneCount, total: 4, allDone: doneCount === 4 };
  }, [
    areaText,
    availabilitySource,
    availabilityStatus,
    competitorName,
    distributorName,
    googleMapsUrl,
    note,
    outletName,
    ownerName,
    ownerPhone,
    parsedMapPreview.valid,
    productSizes.length,
    supervisorName,
  ]);

  const validateAll = (): {
    errors: Partial<Record<FieldKey, string>>;
    firstRef: React.RefObject<HTMLDivElement | null> | null;
    firstMsg: string | null;
  } => {
    const errs: Partial<Record<FieldKey, string>> = {};
    let firstRef: React.RefObject<HTMLDivElement | null> | null = null;
    let firstMsg: string | null = null;

    const add = (key: FieldKey, msg: string, ref: React.RefObject<HTMLDivElement | null>) => {
      errs[key] = msg;
      if (!firstMsg) {
        firstMsg = msg;
        firstRef = ref;
      }
    };

    if (outletName.trim().length < 2) add('outletName', 'أدخل اسم المنفذ التجاري', secOutletRef);
    if (ownerName.trim().length < 2) add('ownerName', 'أدخل اسم مالك المنفذ', secOutletRef);
    if (ownerPhone.trim().length < 7) add('ownerPhone', 'أدخل رقم هاتف صحيح للمالك', secOutletRef);

    if (availabilityStatus === 'AVAILABLE' && productSizes.length === 0) {
      add('availability', 'اختر صنفاً واحداً على الأقل أو اضغط «غير متوفر»', secAvailRef);
    }
    if (availabilityStatus === 'AVAILABLE' && !availabilitySource) {
      add('availabilitySource', 'اختر مصدر التوفر (موزع الشركة أو جهة أخرى)', secAvailRef);
    }

    if (competitorName.trim().length < 1) {
      add('competitorName', 'اكتب اسم المنافس الأكثر كمية في المنفذ', secCompRef);
    }
    if (distributorName.trim().length < 2) add('distributorName', 'اكتب اسم الموزع يدوياً', secDistRef);
    if (supervisorName.trim().length < 2) add('supervisorName', 'اكتب اسم المشرف يدوياً', secDistRef);
    if (areaText.trim().length < 2) add('areaText', 'أدخل اسم المنطقة أو حددها من خرائط جوجل', secDistRef);
    if (googleMapsUrl.trim() && !parsedMapPreview.valid) {
      add('googleMapsUrl', 'الرابط غير صالح — يرجى لصق رابط صحيح من خرائط جوجل', secDistRef);
    }

    if (note.trim().length < 1) add('note', 'أدخل الملاحظات أو اضغط «لا توجد ملاحظات»', secPhotoRef);

    return { errors: errs, firstRef, firstMsg };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { errors, firstRef, firstMsg } = validateAll();
    if (firstMsg) {
      setFieldErrors(errors);
      setError(firstMsg);
      firstRef?.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    setSubmitting(true);
    setError(null);
    setFieldErrors({});

    lastDefaultsRef.current = {
      distributorName: distributorName.trim(),
      supervisorName: supervisorName.trim(),
      areaText: areaText.trim(),
    };

    const matchedDist = activeDistributors.find(
      (d) => d.name.trim().toLowerCase() === distributorName.trim().toLowerCase(),
    );
    const matchedSup = activeSupervisors.find(
      (s) => s.name.trim().toLowerCase() === supervisorName.trim().toLowerCase(),
    );
    const effectiveCoords =
      coords ||
      (parsedMapPreview.lat !== null && parsedMapPreview.lng !== null
        ? { lat: parsedMapPreview.lat, lng: parsedMapPreview.lng }
        : null);

    const uuid = crypto.randomUUID ? crypto.randomUUID() : `scan-${Date.now()}-${Math.random()}`;
    const isRescan = mode === 'RESCAN_FORM' && Boolean(selectedOutlet);
    const payload = {
      uuid,
      idempotencyKey: uuid,
      ...(isRescan && selectedOutlet ? { outletId: selectedOutlet.id } : {}),
      outletName: outletName.trim(),
      ownerName: ownerName.trim(),
      ownerPhone: ownerPhone.trim(),
      availabilityStatus,
      productSizes: availabilityStatus === 'UNAVAILABLE' ? [] : productSizes,
      availabilitySource: availabilityStatus === 'UNAVAILABLE' ? null : availabilitySource,
      competitorName: competitorName.trim(),
      distributorId: matchedDist?.id ?? null,
      supervisorId: matchedSup?.id ?? null,
      distributorName: distributorName.trim(),
      supervisorName: supervisorName.trim(),
      areaText: areaText.trim(),
      googleMapsUrl: parsedMapPreview.normalizedUrl || (effectiveCoords ? `https://www.google.com/maps?q=${effectiveCoords.lat.toFixed(6)},${effectiveCoords.lng.toFixed(6)}` : null),
      latitude: effectiveCoords ? effectiveCoords.lat.toFixed(6) : null,
      longitude: effectiveCoords ? effectiveCoords.lng.toFixed(6) : null,
      note: note.trim(),
      photoBase64: photoBase64 || null,
      visitedAtDevice: new Date().toISOString(),
    };

    if ((isOffline || !navigator.onLine) && !isLocalBackendMode()) {
      enqueueOutboxItem({
        id: uuid,
        idempotencyKey: uuid,
        type: isRescan ? 'RESCAN' : 'INITIAL_SCAN',
        createdAtDevice: new Date().toISOString(),
        payload,
        summaryLabel: `${isRescan ? 'إعادة مسح' : 'مسح أولي'}: ${outletName.trim()}`,
      });
      setSubmitting(false);
      setSuccessInfo({
        code: 'محفوظ محلياً للمزامنة',
        offline: true,
        wasRescan: isRescan,
        outletName: outletName.trim(),
      });
      onCompleted();
      return;
    }

    try {
      const endpoint = isRescan ? '/api/scans/rescan' : '/api/scans/initial';
      const res = await apiRequest<{ visit: { visitCode: string } }>(endpoint, {
        method: 'POST',
        body: payload,
      });
      setSuccessInfo({
        code: res.visit.visitCode,
        offline: false,
        wasRescan: isRescan,
        outletName: outletName.trim(),
      });
      onCompleted();
    } catch (err) {
      const msg = (err as Error).message;
      if (msg.includes('الاتصال بالخادم')) {
        enqueueOutboxItem({
          id: uuid,
          idempotencyKey: uuid,
          type: isRescan ? 'RESCAN' : 'INITIAL_SCAN',
          createdAtDevice: new Date().toISOString(),
          payload,
          summaryLabel: `${isRescan ? 'إعادة مسح' : 'مسح أولي'}: ${outletName.trim()}`,
        });
        setSuccessInfo({
          code: 'محفوظ محلياً للمزامنة',
          offline: true,
          wasRescan: isRescan,
          outletName: outletName.trim(),
        });
        onCompleted();
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (successInfo) {
    return (
      <div className="p-6 sm:p-8 rounded-3xl ringo-card text-center space-y-5 max-w-lg mx-auto">
        <div className="w-16 h-16 rounded-2xl bg-[#15803D]/15 text-[#15803D] dark:text-[#22C55E] flex items-center justify-center mx-auto border border-[#15803D]/25">
          <CheckCircle2 className="w-9 h-9" />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-lg font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
            {successInfo.offline
              ? 'تم حفظ العملية محلياً وتنتظر المزامنة'
              : successInfo.wasRescan
                ? 'تم حفظ إعادة المسح بنجاح'
                : 'تم حفظ المسح الأولي بنجاح'}
          </h3>
          <p className="text-xs text-[#525866] dark:text-[#D1D5DB]">
            المنفذ: <strong>{successInfo.outletName}</strong>
          </p>
          <p className="text-xs text-[#D97706] dark:text-[#F59E0B] font-mono-nums font-semibold">
            رقم العملية: {successInfo.code}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row justify-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => {
              const goRescan = successInfo.wasRescan;
              setSuccessInfo(null);
              resetForm();
              setMode(goRescan ? 'RESCAN_LIST' : 'INITIAL');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="ringo-btn-crimson inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-xl text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{successInfo.wasRescan ? 'إعادة مسح منفذ آخر' : 'مسح منفذ جديد فوراً'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSuccessInfo(null);
              resetForm();
              setMode('MENU');
            }}
            className="px-5 py-3 min-h-[46px] rounded-xl border border-[#E5E7EB] dark:border-[#2A2F3A] text-xs font-semibold text-[#374151] dark:text-[#E5E7EB] cursor-pointer"
          >
            العودة لقائمة المسح
          </button>
        </div>
      </div>
    );
  }

  // GATE 1: Must check in first
  if (!isCheckedIn) {
    return (
      <div className="p-6 sm:p-8 rounded-3xl ringo-card text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-[#FEF2F2] dark:bg-[#991B1B]/20 text-[#991B1B] dark:text-[#F87171] border border-[#FECACA] dark:border-[#991B1B]/35 mx-auto flex items-center justify-center">
          <Lock className="w-7 h-7" />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-lg font-display font-extrabold text-[#111318] dark:text-[#F3F4F6]">
            سجّل بصمة الحضور أولاً
          </h3>
          <p className="text-xs text-[#525866] dark:text-[#9CA3AF] max-w-md mx-auto leading-6">
            يجب تسجيل الحضور أولاً، ثم اختيار مهمتك اليومية (المسح الأولي أو إعادة المسح) قبل البدء بمسح المنافذ.
          </p>
        </div>
        {onOpenCheckIn && (
          <button
            type="button"
            onClick={onOpenCheckIn}
            className="ringo-btn-gold px-6 py-3 rounded-xl text-sm font-bold cursor-pointer"
          >
            الانتقال لتسجيل الحضور
          </button>
        )}
      </div>
    );
  }

  // GATE 2: Must select today's exclusive mission (Initial Scan OR Rescan)
  if (!dailyTaskMode) {
    return (
      <div className="p-6 sm:p-8 rounded-3xl ringo-card text-center space-y-4 border-2 border-[#FDE68A] dark:border-[#D97706]/40">
        <div className="w-14 h-14 rounded-2xl bg-[#FFFBEB] dark:bg-[#D97706]/20 text-[#D97706] dark:text-[#F59E0B] border border-[#FDE68A] dark:border-[#D97706]/35 mx-auto flex items-center justify-center">
          <ClipboardPlus className="w-7 h-7" />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-lg font-display font-extrabold text-[#111318] dark:text-[#F3F4F6]">
            حدد مهمتك اليومية أولاً
          </h3>
          <p className="text-xs text-[#525866] dark:text-[#9CA3AF] max-w-md mx-auto leading-6">
            اختر ما إذا كانت مهمة اليوم بالكامل هي <strong>المسح الأولي</strong> أم <strong>إعادة المسح</strong>. يمكنك تعديل اختيارك فقط قبل إضافة أو مسح أي منفذ.
          </p>
        </div>
        {onOpenTaskSelector && (
          <button
            type="button"
            onClick={onOpenTaskSelector}
            className="ringo-btn-crimson px-6 py-3 rounded-xl text-sm font-bold cursor-pointer"
          >
            تحديد المهمة اليومية الآن
          </button>
        )}
      </div>
    );
  }

  // MENU SCREEN — Exclusive Daily Task Mode (Only the selected task is unlocked today)
  if (mode === 'MENU') {
    const initialLocked = dailyTaskMode === 'RESCAN';
    const rescanLocked = dailyTaskMode === 'INITIAL';

    return (
      <div className="space-y-4">
        <div
          className={`p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
            canChangeDailyTask
              ? 'bg-[#FFFBEB] dark:bg-[#D97706]/10 border-[#FDE68A] dark:border-[#D97706]/35 text-[#92400E] dark:text-[#FCD34D]'
              : 'bg-[#FEF2F2] dark:bg-[#991B1B]/12 border-[#FECACA] dark:border-[#991B1B]/35 text-[#7F1D1D] dark:text-[#FCA5A5]'
          }`}
        >
          <div className="flex items-center gap-2 font-bold">
            {canChangeDailyTask ? (
              <RefreshCcw className="w-4 h-4 text-[#D97706] shrink-0" />
            ) : (
              <Lock className="w-4 h-4 text-[#991B1B] dark:text-[#F87171] shrink-0" />
            )}
            <span>
              {canChangeDailyTask
                ? `مهمتك المحددة اليوم: ${dailyTaskMode === 'INITIAL' ? 'المسح الأولي' : 'إعادة المسح'} — يمكنك التعديل فقط قبل مسح أول منفذ.`
                : `تم قفل مهمة اليوم نهائياً (${dailyTaskMode === 'INITIAL' ? 'المسح الأولي' : 'إعادة المسح'}) بعد تسجيل أول منفذ.`}
            </span>
          </div>
          {canChangeDailyTask && onOpenTaskSelector && (
            <button
              type="button"
              onClick={onOpenTaskSelector}
              className="px-3.5 py-1.5 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white font-bold cursor-pointer shrink-0"
            >
              تعديل المهمة
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            disabled={initialLocked}
            onClick={() => {
              if (initialLocked) return;
              resetForm();
              setMode('INITIAL');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`p-6 rounded-3xl text-right space-y-4 transition-all ${
              initialLocked
                ? 'bg-[#F3F4F6] dark:bg-[#1E222B] text-[#6B7280] border border-[#E5E7EB] dark:border-[#2A2F3A] opacity-60 cursor-not-allowed'
                : 'ringo-hero-sovereign text-white hover:-translate-y-0.5 cursor-pointer'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center border shadow-sm ${
                  initialLocked
                    ? 'bg-[#E5E7EB] dark:bg-[#2A2F3A] text-[#6B7280] border-[#D1D5DB] dark:border-[#374151]'
                    : 'bg-white/12 text-[#FDE68A] border-[#FDE68A]/40'
                }`}
              >
                {initialLocked ? <Lock className="w-6 h-6" /> : <ClipboardPlus className="w-6 h-6" />}
              </div>
              {evaluation && (
                <div
                  className={`text-left font-mono-nums px-3 py-1.5 rounded-xl border ${
                    initialLocked
                      ? 'bg-[#E5E7EB]/60 dark:bg-[#111318] border-[#D1D5DB] dark:border-[#2A2F3A]'
                      : 'bg-black/20 border-white/15'
                  }`}
                >
                  <div className={`text-base font-extrabold ${initialLocked ? 'text-[#6B7280]' : 'text-white'}`}>
                    {evaluation.initialCount} / {evaluation.initialTarget}
                  </div>
                  <div className={`text-[11px] font-bold ${initialLocked ? 'text-[#6B7280]' : 'text-[#FDE68A]'}`}>
                    {initialLocked ? 'مغلق اليوم' : `${evaluation.initialPercentage}% · متبقي ${evaluation.initialRemaining}`}
                  </div>
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <h3 className={`text-lg font-display font-extrabold ${initialLocked ? 'text-[#4B5563] dark:text-[#9CA3AF]' : 'text-white'}`}>
                مهمة المسح الأولي {initialLocked ? '(مغلقة اليوم)' : '(مهمتك اليوم)'}
              </h3>
              <p className={`text-xs leading-6 ${initialLocked ? 'text-[#6B7280]' : 'text-white/85'}`}>
                {initialLocked
                  ? 'لقد اخترت «إعادة المسح» كمهمة اليوم — لا يمكن تنفيذ المسح الأولي في نفس اليوم.'
                  : 'تسجيل منفذ جديد بالكامل في شاشة واحدة مرتبة مع تصوير مباشر وتوثيق موقع المنفذ، بهدف وتقرير مستقلين.'}
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={rescanLocked}
            onClick={() => {
              if (rescanLocked) return;
              setMode('RESCAN_LIST');
            }}
            className={`p-6 rounded-3xl text-right space-y-4 transition-all ${
              rescanLocked
                ? 'bg-[#F3F4F6] dark:bg-[#1E222B] text-[#6B7280] border border-[#E5E7EB] dark:border-[#2A2F3A] opacity-60 cursor-not-allowed'
                : 'ringo-hero-emerald text-white hover:-translate-y-0.5 cursor-pointer'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center border shadow-sm ${
                  rescanLocked
                    ? 'bg-[#E5E7EB] dark:bg-[#2A2F3A] text-[#6B7280] border-[#D1D5DB] dark:border-[#374151]'
                    : 'bg-white/12 text-[#FDE68A] border-[#FDE68A]/40'
                }`}
              >
                {rescanLocked ? <Lock className="w-6 h-6" /> : <RefreshCcw className="w-6 h-6" />}
              </div>
              {evaluation && (
                <div
                  className={`text-left font-mono-nums px-3 py-1.5 rounded-xl border ${
                    rescanLocked
                      ? 'bg-[#E5E7EB]/60 dark:bg-[#111318] border-[#D1D5DB] dark:border-[#2A2F3A]'
                      : 'bg-black/20 border-white/15'
                  }`}
                >
                  <div className={`text-base font-extrabold ${rescanLocked ? 'text-[#6B7280]' : 'text-white'}`}>
                    {evaluation.rescanCount} / {evaluation.rescanTarget}
                  </div>
                  <div className={`text-[11px] font-bold ${rescanLocked ? 'text-[#6B7280]' : 'text-[#FDE68A]'}`}>
                    {rescanLocked ? 'مغلق اليوم' : `${evaluation.rescanPercentage}% · متبقي ${evaluation.rescanRemaining}`}
                  </div>
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <h3 className={`text-lg font-display font-extrabold ${rescanLocked ? 'text-[#4B5563] dark:text-[#9CA3AF]' : 'text-white'}`}>
                مهمة إعادة المسح {rescanLocked ? '(مغلقة اليوم)' : '(مهمتك اليوم)'}
              </h3>
              <p className={`text-xs leading-6 ${rescanLocked ? 'text-[#6B7280]' : 'text-white/85'}`}>
                {rescanLocked
                  ? 'لقد اخترت «المسح الأولي» كمهمة اليوم — لا يمكن تنفيذ إعادة المسح في نفس اليوم.'
                  : 'زيارة متابعة مستقلة لمنفذ تملكه أو منفذ كلفتك الإدارة بإعادة مسحه دون مسح التاريخ السابق، بهدف وتقرير مستقلين.'}
              </p>
            </div>
          </button>
        </div>
      </div>
    );
  }

  // RESCAN LIST
  if (mode === 'RESCAN_LIST') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setMode('MENU')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C81E1E] dark:text-[#F59E0B] cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" /> رجوع لمسح المنافذ
          </button>
          <span className="text-xs text-[#525866]">منافذك المملوكة والمكلف بها فقط</span>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute right-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث باسم المنفذ أو اسم المالك أو رقم الهاتف..."
            className="ringo-input w-full pr-10 pl-4 py-3 text-xs rounded-xl"
          />
        </div>

        {loadingOutlets ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#D97706]" />
          </div>
        ) : allowedOutlets.length === 0 ? (
          <div className="p-8 rounded-2xl ringo-card text-center space-y-2">
            <Store className="w-8 h-8 text-[#9CA3AF] mx-auto" />
            <p className="text-sm font-semibold text-[#374151] dark:text-[#E5E7EB]">
              لا توجد منافذ متاحة لإعادة المسح
            </p>
            <p className="text-xs text-[#525866]">
              ابدأ بتسجيل منفذ جديد عبر «المسح الأولي» ليظهر هنا لاحقاً.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {allowedOutlets.map((o) => (
              <div key={o.id} className="p-4 rounded-2xl ringo-card space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
                      {o.currentName}
                    </h4>
                    <p className="text-xs text-[#525866] mt-0.5">
                      {o.currentOwnerName} ·{' '}
                      <span dir="ltr" className="font-mono-nums">
                        {o.currentOwnerPhone}
                      </span>
                    </p>
                  </div>
                  <StatusText
                    tone={o.isDelegatedToMe ? 'warning' : 'success'}
                    label={o.isDelegatedToMe ? 'تكليف إداري' : 'منفذ مملوك لك'}
                  />
                </div>
                <div className="text-[11px] text-[#525866] dark:text-[#9CA3AF] flex flex-wrap gap-x-3 gap-y-1">
                  <span>المنطقة: {o.currentAreaText}</span>
                  <span>المالك الأصلي: {o.ownerPromoterName}</span>
                  {o.lastScannedAt && (
                    <span className="font-mono-nums">
                      آخر مسح: {new Date(o.lastScannedAt).toLocaleDateString('ar-YE')}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openRescanDetail(o)}
                    className="flex-1 py-2.5 min-h-[44px] rounded-xl border border-[#E5E7EB] dark:border-[#2A2F3A] text-xs font-semibold cursor-pointer"
                  >
                    عرض التفاصيل
                  </button>
                  <button
                    type="button"
                    onClick={() => startRescanForm(o)}
                    className="ringo-btn-crimson flex-1 py-2.5 min-h-[44px] rounded-xl text-xs font-bold cursor-pointer"
                  >
                    بدء إعادة المسح
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // RESCAN DETAIL
  if (mode === 'RESCAN_DETAIL' && selectedOutlet) {
    const history = (outletDetailData?.history as Array<Record<string, unknown>>) || [];
    const lastVisit = history[0];
    return (
      <div className="space-y-4 text-xs">
        <button
          type="button"
          onClick={() => setMode('RESCAN_LIST')}
          className="inline-flex items-center gap-1.5 font-semibold text-[#C81E1E] dark:text-[#F59E0B] cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" /> رجوع لقائمة المنافذ
        </button>

        <div className="p-5 rounded-2xl ringo-card space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="text-base font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
                {selectedOutlet.currentName}
              </h3>
              <p className="text-[#525866] mt-0.5">
                المالك الأصلي: <strong>{selectedOutlet.ownerPromoterName}</strong>
                {selectedOutlet.isDelegatedToMe ? ' · بتكليف إداري نشط' : ''}
              </p>
            </div>
            <span className="font-mono-nums text-[#D97706] dark:text-[#F59E0B] font-semibold">
              {selectedOutlet.outletCode}
            </span>
          </div>

          {lastVisit?.photoId ? (
            <ProtectedVisitPhoto
              photoId={lastVisit.photoId as number}
              alt="آخر صورة للمنفذ"
              className="w-full h-52 object-cover rounded-xl"
            />
          ) : null}

          <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#F9FAFB] dark:bg-[#14171F] border border-[#E5E7EB] dark:border-[#2A2F3A]">
            <div>المالك: <strong>{selectedOutlet.currentOwnerName}</strong></div>
            <div>الهاتف: <strong dir="ltr">{selectedOutlet.currentOwnerPhone}</strong></div>
            <div>الموزع: <strong>{selectedOutlet.distributorName}</strong></div>
            <div>المشرف: <strong>{selectedOutlet.supervisorName}</strong></div>
            <div>المنطقة: <strong>{selectedOutlet.currentAreaText}</strong></div>
            <div>
              آخر توفر:{' '}
              <strong>
                {selectedOutlet.currentAvailabilityStatus === 'AVAILABLE' ? 'متوفر' : 'غير متوفر'}
              </strong>
            </div>
            <div className="col-span-2">آخر ملاحظة: <strong>{selectedOutlet.currentNote || '—'}</strong></div>
          </div>

          <button
            type="button"
            onClick={() => startRescanForm(selectedOutlet)}
            className="ringo-btn-crimson w-full py-3.5 min-h-[48px] rounded-xl text-sm font-bold cursor-pointer"
          >
            بدء إعادة المسح الآن
          </button>
        </div>
      </div>
    );
  }

  // UNIFIED SINGLE-SCREEN INITIAL / RESCAN FORM (2027 Sovereign Design)
  const isRescan = mode === 'RESCAN_FORM';
  const progressPct = Math.round((sectionCompletion.doneCount / sectionCompletion.total) * 100);

  return (
    <form onSubmit={handleSubmit} className="space-y-4 pb-6">
      {/* Frosted Sticky Header with Live Completion Bar */}
      <div className="sticky top-16 z-20 px-4 py-3 rounded-2xl ringo-glass border shadow-sm space-y-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setMode(isRescan ? 'RESCAN_LIST' : 'MENU')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C81E1E] dark:text-[#F59E0B] cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" /> رجوع
          </button>
          <div className="text-xs font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
            {isRescan ? 'إعادة مسح المنفذ' : 'المسح الأولي لمنفذ جديد'}
          </div>
          <span
            className={`text-[11px] font-bold font-mono-nums ${
              sectionCompletion.allDone
                ? 'text-[#15803D] dark:text-[#22C55E]'
                : 'text-[#D97706] dark:text-[#F59E0B]'
            }`}
          >
            {sectionCompletion.doneCount}/{sectionCompletion.total}
          </span>
        </div>

        <div className="h-1.5 rounded-full bg-[#E5E7EB] dark:bg-white/[0.08] overflow-hidden">
          <div
            className="h-full transition-all duration-300"
            style={{
              width: `${progressPct}%`,
              background: sectionCompletion.allDone
                ? 'linear-gradient(90deg, #15803D 0%, #10B981 100%)'
                : 'linear-gradient(90deg, #C81E1E 0%, #D97706 100%)',
            }}
          />
        </div>
      </div>

      {/* Rescan Context Banner */}
      {isRescan && selectedOutlet && (
        <div className="px-4 py-3 rounded-2xl bg-[#D97706]/10 dark:bg-[#F59E0B]/12 border border-[#D97706]/30 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <span className="font-bold text-[#111318] dark:text-[#F3F4F6]">
              {selectedOutlet.currentName}
            </span>
            <span className="text-[#525866] dark:text-[#D1D5DB] mr-2">
              · المالك الأصلي: {selectedOutlet.ownerPromoterName}
            </span>
          </div>
          <span className="font-mono-nums text-[11px] font-semibold text-[#B45309] dark:text-[#F59E0B]">
            {selectedOutlet.outletCode}
            {selectedOutlet.isDelegatedToMe ? ' · تكليف إداري' : ''}
          </span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-2xl bg-[#C81E1E]/10 dark:bg-[#C81E1E]/25 border border-[#C81E1E]/35 flex items-center gap-2 text-xs text-[#A51717] dark:text-[#FCA5A5] font-medium">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* SECTION 1: Outlet & Owner Info */}
      <div ref={secOutletRef} className="p-4 sm:p-5 rounded-2xl ringo-card space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#C81E1E]/12 text-[#C81E1E] dark:text-[#F87171] flex items-center justify-center">
              <Store className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
              بيانات المنفذ
            </h3>
          </div>
          {sectionCompletion.s1 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#15803D] dark:text-[#22C55E]">
              <Check className="w-3.5 h-3.5" /> مكتمل
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="sm:col-span-2">
            <label className="block font-semibold text-[#374151] dark:text-[#D1D5DB] mb-1">
              اسم المنفذ التجاري *
            </label>
            <input
              type="text"
              value={outletName}
              onChange={(e) => {
                setOutletName(e.target.value);
                clearFieldError('outletName');
              }}
              placeholder="مثال: تموينات الأفق الحديثة"
              className={`ringo-input w-full px-3.5 py-2.5 rounded-xl text-sm ${
                fieldErrors.outletName ? '!border-[#C81E1E]' : ''
              }`}
            />
            {fieldErrors.outletName && (
              <p className="text-[11px] text-[#C81E1E] dark:text-[#F87171] mt-1">{fieldErrors.outletName}</p>
            )}
          </div>

          <div>
            <label className="block font-semibold text-[#374151] dark:text-[#D1D5DB] mb-1">
              اسم المالك *
            </label>
            <input
              type="text"
              value={ownerName}
              onChange={(e) => {
                setOwnerName(e.target.value);
                clearFieldError('ownerName');
              }}
              placeholder="اسم صاحب المنفذ"
              className={`ringo-input w-full px-3.5 py-2.5 rounded-xl text-sm ${
                fieldErrors.ownerName ? '!border-[#C81E1E]' : ''
              }`}
            />
            {fieldErrors.ownerName && (
              <p className="text-[11px] text-[#C81E1E] dark:text-[#F87171] mt-1">{fieldErrors.ownerName}</p>
            )}
          </div>

          <div>
            <label className="block font-semibold text-[#374151] dark:text-[#D1D5DB] mb-1">
              رقم هاتف المالك *
            </label>
            <input
              type="tel"
              inputMode="tel"
              dir="ltr"
              value={ownerPhone}
              onChange={(e) => {
                setOwnerPhone(e.target.value);
                clearFieldError('ownerPhone');
              }}
              placeholder="777123456"
              className={`ringo-input w-full px-3.5 py-2.5 rounded-xl text-sm text-left font-mono-nums ${
                fieldErrors.ownerPhone ? '!border-[#C81E1E]' : ''
              }`}
            />
            {fieldErrors.ownerPhone && (
              <p className="text-[11px] text-[#C81E1E] dark:text-[#F87171] mt-1">{fieldErrors.ownerPhone}</p>
            )}
          </div>
        </div>
      </div>

      {/* SECTION 2: Availability, Sizes & Source */}
      <div ref={secAvailRef} className="p-4 sm:p-5 rounded-2xl ringo-card space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#15803D]/12 text-[#15803D] dark:text-[#22C55E] flex items-center justify-center">
              <PackageCheck className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
              التوفر والأصناف ومصدر التوريد
            </h3>
          </div>
          {sectionCompletion.s2 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#15803D] dark:text-[#22C55E]">
              <Check className="w-3.5 h-3.5" /> مكتمل
            </span>
          )}
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-4 gap-2">
            {(['SMALL', 'MEDIUM', 'LARGE'] as ProductSize[]).map((sz) => {
              const selected = availabilityStatus === 'AVAILABLE' && productSizes.includes(sz);
              return (
                <button
                  key={sz}
                  type="button"
                  onClick={() => toggleSize(sz)}
                  className={`py-3 min-h-[48px] rounded-xl border text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    selected
                      ? 'ringo-btn-emerald border-transparent'
                      : availabilityStatus === 'UNAVAILABLE'
                        ? 'bg-[#F9FAFB] dark:bg-[#14171F] border-[#E5E7EB] dark:border-[#2A2F3A] text-[#9CA3AF] opacity-55'
                        : 'bg-[#F9FAFB] dark:bg-[#14171F] border-[#E5E7EB] dark:border-[#2A2F3A] text-[#111318] dark:text-[#E5E7EB] hover:border-[#15803D]'
                  }`}
                >
                  {ARABIC_LABELS.sizes[sz]}
                </button>
              );
            })}

            <button
              type="button"
              onClick={toggleUnavailable}
              className={`py-3 min-h-[48px] rounded-xl border text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                availabilityStatus === 'UNAVAILABLE'
                  ? 'ringo-btn-crimson border-transparent'
                  : 'bg-[#C81E1E]/6 dark:bg-[#C81E1E]/15 border-[#C81E1E]/25 text-[#C81E1E] dark:text-[#F87171] hover:bg-[#C81E1E]/12'
              }`}
            >
              غير متوفر
            </button>
          </div>
          {fieldErrors.availability && (
            <p className="text-[11px] text-[#C81E1E] dark:text-[#F87171]">{fieldErrors.availability}</p>
          )}

          {availabilityStatus === 'AVAILABLE' ? (
            <div className="pt-2.5 border-t border-[#F3F4F6] dark:border-[#2A2F3A] space-y-2">
              <label className="block text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
                مصدر التوفر *
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                {(
                  [
                    ['COMPANY_DISTRIBUTOR', 'عبر موزع الشركة'],
                    ['OTHER_SOURCE', 'عبر جهة أخرى'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setAvailabilitySource(val);
                      clearFieldError('availabilitySource');
                    }}
                    className={`py-2.5 px-3 min-h-[44px] rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      availabilitySource === val
                        ? 'ringo-btn-gold border-transparent'
                        : 'bg-[#F9FAFB] dark:bg-[#14171F] border-[#E5E7EB] dark:border-[#2A2F3A] text-[#374151] dark:text-[#E5E7EB] hover:border-[#D97706]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {fieldErrors.availabilitySource && (
                <p className="text-[11px] text-[#C81E1E] dark:text-[#F87171]">
                  {fieldErrors.availabilitySource}
                </p>
              )}
            </div>
          ) : (
            <p className="text-[11px] text-[#C81E1E] dark:text-[#F87171] font-medium">
              تم تحديد «غير متوفر» — تم إلغاء الأصناف ومصدر التوفر تلقائياً.
            </p>
          )}
        </div>
      </div>

      {/* SECTION 3: Competitor, Distribution & Area */}
      <div ref={secCompRef} className="p-4 sm:p-5 rounded-2xl ringo-card space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#D97706]/15 text-[#B45309] dark:text-[#F59E0B] flex items-center justify-center">
              <Trophy className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
              المنافس والتوزيع والمنطقة
            </h3>
          </div>
          {sectionCompletion.s3 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#15803D] dark:text-[#22C55E]">
              <Check className="w-3.5 h-3.5" /> مكتمل
            </span>
          )}
        </div>

        <div className="space-y-2 text-xs">
          <label className="block font-semibold text-[#374151] dark:text-[#D1D5DB]">
            المنافس الأكثر كمية في المنفذ *
          </label>
          <input
            type="text"
            value={competitorName}
            onChange={(e) => {
              setCompetitorName(e.target.value);
              clearFieldError('competitorName');
            }}
            placeholder="اكتب اسم المنافس الأكثر كمية في المنفذ..."
            className={`ringo-input w-full px-3.5 py-2.5 rounded-xl text-sm ${
              fieldErrors.competitorName ? '!border-[#C81E1E]' : ''
            }`}
          />
          {fieldErrors.competitorName && (
            <p className="text-[11px] text-[#C81E1E] dark:text-[#F87171]">{fieldErrors.competitorName}</p>
          )}
        </div>

        <div
          ref={secDistRef}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2.5 border-t border-[#F3F4F6] dark:border-[#2A2F3A] text-xs"
        >
          <div>
            <label className="block font-semibold text-[#374151] dark:text-[#D1D5DB] mb-1">
              اسم الموزع (كتابة يدوية) *
            </label>
            <input
              type="text"
              list="ringo-distributors-datalist"
              value={distributorName}
              onChange={(e) => {
                setDistributorName(e.target.value);
                clearFieldError('distributorName');
              }}
              placeholder="اكتب اسم الموزع يدوياً..."
              className={`ringo-input w-full px-3.5 py-2.5 rounded-xl text-sm ${
                fieldErrors.distributorName ? '!border-[#991B1B]' : ''
              }`}
            />
            <datalist id="ringo-distributors-datalist">
              {activeDistributors.map((d) => (
                <option key={d.id} value={d.name} />
              ))}
            </datalist>
            {fieldErrors.distributorName && (
              <p className="text-[11px] text-[#991B1B] dark:text-[#F87171] mt-1">{fieldErrors.distributorName}</p>
            )}
          </div>

          <div>
            <label className="block font-semibold text-[#374151] dark:text-[#D1D5DB] mb-1">
              اسم المشرف (كتابة يدوية) *
            </label>
            <input
              type="text"
              list="ringo-supervisors-datalist"
              value={supervisorName}
              onChange={(e) => {
                setSupervisorName(e.target.value);
                clearFieldError('supervisorName');
              }}
              placeholder="اكتب اسم المشرف يدوياً..."
              className={`ringo-input w-full px-3.5 py-2.5 rounded-xl text-sm ${
                fieldErrors.supervisorName ? '!border-[#991B1B]' : ''
              }`}
            />
            <datalist id="ringo-supervisors-datalist">
              {activeSupervisors.map((s) => (
                <option key={s.id} value={s.name} />
              ))}
            </datalist>
            {fieldErrors.supervisorName && (
              <p className="text-[11px] text-[#991B1B] dark:text-[#F87171] mt-1">{fieldErrors.supervisorName}</p>
            )}
          </div>

          <div className="sm:col-span-2 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1 font-semibold text-[#374151] dark:text-[#D1D5DB]">
                <MapPin className="w-3.5 h-3.5 text-[#D97706]" />
                <span>المنطقة (كتابة يدوية أو تحديد عبر خرائط جوجل) *</span>
              </label>
              {coords && (
                <span
                  className="inline-flex items-center gap-1 text-[11px] font-mono-nums text-[#15803D] dark:text-[#22C55E]"
                  dir="ltr"
                >
                  GPS: {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
                </span>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={areaText}
                onChange={(e) => {
                  setAreaText(e.target.value);
                  clearFieldError('areaText');
                }}
                placeholder="مثال: صنعاء — حدة — شارع الستين"
                className={`ringo-input flex-1 px-3.5 py-2.5 rounded-xl text-sm ${
                  fieldErrors.areaText ? '!border-[#991B1B]' : ''
                }`}
              />
              <button
                type="button"
                onClick={() => setMapPickerOpen(true)}
                className="ringo-btn-gold inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-xs font-extrabold whitespace-nowrap cursor-pointer"
              >
                <MapPin className="w-4 h-4" />
                <span>تحديد من الخريطة</span>
              </button>
            </div>
            {fieldErrors.areaText && (
              <p className="text-[11px] text-[#991B1B] dark:text-[#F87171] mt-1">{fieldErrors.areaText}</p>
            )}
          </div>

          {/* Google Maps URL Paste Input for Admin Panel Location Lookup (Item #4) */}
          <div className="sm:col-span-2 space-y-2 pt-2 border-t border-[#F3F4F6] dark:border-[#2A2F3A]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 font-semibold text-[#374151] dark:text-[#D1D5DB]">
                <Link2 className="w-3.5 h-3.5 text-[#15803D] dark:text-[#22C55E]" />
                <span>رابط موقع المنفذ من خرائط جوجل (انسخ من خرائط جوجل والصقه هنا)</span>
              </label>
              {parsedMapPreview.valid && parsedMapPreview.normalizedUrl && (
                <a
                  href={parsedMapPreview.normalizedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#15803D] dark:text-[#22C55E] hover:underline"
                >
                  <span>معاينة الرابط</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                dir="ltr"
                value={googleMapsUrl}
                onChange={(e) => handleMapsUrlChange(e.target.value)}
                placeholder="https://maps.app.goo.gl/... أو https://www.google.com/maps?q=15.3318,44.1910"
                className={`ringo-input flex-1 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-left font-mono-nums ${
                  fieldErrors.googleMapsUrl ? '!border-[#991B1B]' : ''
                }`}
              />
              <button
                type="button"
                onClick={handlePasteMapsUrl}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-xl border border-[#15803D]/40 bg-[#ECFDF5] dark:bg-[#15803D]/15 text-[#15803D] dark:text-[#4ADE80] text-xs font-bold whitespace-nowrap cursor-pointer hover:bg-[#DCFCE7] transition-colors"
              >
                <ClipboardPaste className="w-4 h-4" />
                <span>لصق الرابط</span>
              </button>
            </div>
            {googleMapsUrl.trim() && (
              parsedMapPreview.valid ? (
                <p className="text-[11px] text-[#15803D] dark:text-[#22C55E] font-semibold">
                  {parsedMapPreview.lat !== null && parsedMapPreview.lng !== null
                    ? `✓ تم التحقق من الرابط واستخراج الإحداثيات (${parsedMapPreview.lat.toFixed(5)}, ${parsedMapPreview.lng.toFixed(5)}) — سيظهر مباشرة في لوحة الإدارة.`
                    : '✓ رابط خرائط جوجل صالح وسيتم ربطه بالمنفذ لتحديد الموقع من لوحة الإدارة.'}
                </p>
              ) : (
                <p className="text-[11px] text-[#991B1B] dark:text-[#F87171] font-semibold">
                  يرجى التأكد من لصق رابط صحيح من خرائط جوجل (maps.app.goo.gl أو google.com/maps)
                </p>
              )
            )}
            {fieldErrors.googleMapsUrl && (
              <p className="text-[11px] text-[#991B1B] dark:text-[#F87171]">{fieldErrors.googleMapsUrl}</p>
            )}
          </div>
        </div>
      </div>

      {/* SECTION 4: Notes & Optional Live Visit Photo */}
      <div ref={secPhotoRef} className="p-4 sm:p-5 rounded-2xl ringo-card space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#C81E1E]/12 text-[#C81E1E] dark:text-[#F87171] flex items-center justify-center">
              <Camera className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-display font-bold text-[#111318] dark:text-[#F3F4F6]">
              الملاحظات وصورة إثبات الزيارة (الصورة اختيارية)
            </h3>
          </div>
          {sectionCompletion.s4 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#15803D] dark:text-[#22C55E]">
              <Check className="w-3.5 h-3.5" /> مكتمل
            </span>
          )}
        </div>

        <div className="space-y-2 text-xs">
          <label className="block font-semibold text-[#374151] dark:text-[#D1D5DB]">
            الملاحظات الميدانية *
          </label>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_NOTES.filter(
              (n) => n !== 'لا توجد ملاحظات' || refData.settings?.allowNoNotesShortcut !== false,
            ).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setNote(preset);
                  clearFieldError('note');
                }}
                className={`px-3 py-1.5 rounded-xl border text-[11px] font-semibold transition-colors cursor-pointer ${
                  note === preset
                    ? 'bg-[#D97706] text-white border-[#D97706]'
                    : 'bg-[#F9FAFB] dark:bg-[#14171F] border-[#E5E7EB] dark:border-[#2A2F3A] text-[#525866] dark:text-[#D1D5DB] hover:border-[#D97706]'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              clearFieldError('note');
            }}
            placeholder="أضف أي ملاحظة ميدانية حول المنفذ أو التوفر..."
            className={`ringo-input w-full px-3.5 py-2.5 rounded-xl text-sm ${
              fieldErrors.note ? '!border-[#C81E1E]' : ''
            }`}
          />
          {fieldErrors.note && (
            <p className="text-[11px] text-[#C81E1E] dark:text-[#F87171]">{fieldErrors.note}</p>
          )}
        </div>

        <div>
          <CameraCapture
            value={photoBase64}
            onChange={(val) => {
              setPhotoBase64(val);
              clearFieldError('photo');
            }}
            allowGalleryUpload={Boolean(refData.settings?.allowGalleryUpload)}
          />
          {fieldErrors.photo && (
            <p className="text-[11px] text-[#C81E1E] dark:text-[#F87171] mt-1.5">{fieldErrors.photo}</p>
          )}
        </div>
      </div>

      {/* Submit Action Card */}
      <div className="p-4 sm:p-5 rounded-2xl ringo-card flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="text-xs text-[#525866] dark:text-[#D1D5DB] text-center sm:text-right">
          {sectionCompletion.allDone ? (
            <span className="inline-flex items-center gap-1.5 font-bold text-[#15803D] dark:text-[#22C55E]">
              <CheckCircle2 className="w-4 h-4" /> جميع الحقول مكتملة وجاهزة للإرسال
            </span>
          ) : (
            <span>
              أكملت <strong className="font-mono-nums text-[#D97706] dark:text-[#F59E0B]">{sectionCompletion.doneCount}</strong> من{' '}
              <strong className="font-mono-nums">{sectionCompletion.total}</strong> أقسام — أتمم الحقول
              المتبقية ثم اضغط حفظ
            </span>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className={`${
            sectionCompletion.allDone ? 'ringo-btn-emerald' : 'ringo-btn-crimson'
          } w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 min-h-[50px] rounded-xl text-sm font-bold cursor-pointer disabled:opacity-50`}
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>جاري الحفظ والإرسال...</span>
            </>
          ) : (
            <>
              <Send className="w-4 h-4" />
              <span>{isRescan ? 'حفظ وإرسال إعادة المسح' : 'حفظ وإرسال المسح الأولي'}</span>
            </>
          )}
        </button>
      </div>

      {/* Interactive Google Maps Area Picker Modal */}
      <GoogleMapAreaPickerModal
        open={mapPickerOpen}
        initialCoords={coords}
        initialAreaText={areaText}
        onClose={() => setMapPickerOpen(false)}
        onConfirm={({ areaText: pickedArea, lat, lng }) => {
          setAreaText(pickedArea);
          setCoords({ lat, lng });
          if (!googleMapsUrl.trim()) {
            setGoogleMapsUrl(`https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`);
          }
          clearFieldError('areaText');
          clearFieldError('googleMapsUrl');
          setMapPickerOpen(false);
        }}
      />
    </form>
  );
}
