import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  ClipboardPlus,
  Loader2,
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
import { apiRequest } from '../lib/api.ts';
import { enqueueOutboxItem } from '../lib/offline-outbox.ts';
import { ARABIC_LABELS } from '../shared/business-rules.ts';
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
  | 'distributorId'
  | 'supervisorId'
  | 'areaText'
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
  onCompleted,
}: {
  refData: RefData;
  evaluation: AttendanceEvaluation | null;
  isOffline: boolean;
  onCompleted: () => void;
}) {
  const { user } = useAuth();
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
    distributorId: activeDistributors[0]?.id || 0,
    supervisorId: user?.supervisorId || activeSupervisors[0]?.id || 0,
    areaText: user?.areaName || '',
  });

  useEffect(() => {
    if (!lastDefaultsRef.current.distributorId && activeDistributors[0]?.id) {
      lastDefaultsRef.current.distributorId = activeDistributors[0].id;
    }
    if (!lastDefaultsRef.current.supervisorId) {
      lastDefaultsRef.current.supervisorId = user?.supervisorId || activeSupervisors[0]?.id || 0;
    }
    if (!lastDefaultsRef.current.areaText && user?.areaName) {
      lastDefaultsRef.current.areaText = user.areaName;
    }
  }, [activeDistributors, activeSupervisors, user?.areaName, user?.supervisorId]);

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
  const [distributorId, setDistributorId] = useState<number>(lastDefaultsRef.current.distributorId);
  const [supervisorId, setSupervisorId] = useState<number>(lastDefaultsRef.current.supervisorId);
  const [areaText, setAreaText] = useState(lastDefaultsRef.current.areaText);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [mapPickerOpen, setMapPickerOpen] = useState(false);
  const [note, setNote] = useState('');
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);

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
    setDistributorId(lastDefaultsRef.current.distributorId || activeDistributors[0]?.id || 0);
    setSupervisorId(
      lastDefaultsRef.current.supervisorId || user?.supervisorId || activeSupervisors[0]?.id || 0,
    );
    setAreaText(lastDefaultsRef.current.areaText || user?.areaName || '');
    setCoords(null);
    setNote('');
    setPhotoBase64(null);
    setError(null);
    setFieldErrors({});
  }, [activeDistributors, activeSupervisors, user?.areaName, user?.supervisorId]);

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
    setDistributorId(outlet.currentDistributorId || activeDistributors[0]?.id || 0);
    setSupervisorId(outlet.currentSupervisorId || user?.supervisorId || activeSupervisors[0]?.id || 0);
    setAreaText(outlet.currentAreaText || '');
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
      Boolean(distributorId) &&
      Boolean(supervisorId) &&
      areaText.trim().length >= 2;
    const s4 = note.trim().length >= 1;
    const doneCount = [s1, s2, s3, s4].filter(Boolean).length;
    return { s1, s2, s3, s4, doneCount, total: 4, allDone: doneCount === 4 };
  }, [
    areaText,
    availabilitySource,
    availabilityStatus,
    competitorName,
    distributorId,
    note,
    outletName,
    ownerName,
    ownerPhone,
    productSizes.length,
    supervisorId,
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
    if (!distributorId) add('distributorId', 'اختر الموزع', secDistRef);
    if (!supervisorId) add('supervisorId', 'اختر المشرف', secDistRef);
    if (areaText.trim().length < 2) add('areaText', 'أدخل اسم المنطقة أو حددها من خرائط جوجل', secDistRef);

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
      distributorId,
      supervisorId,
      areaText: areaText.trim(),
    };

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
      distributorId,
      supervisorId,
      areaText: areaText.trim(),
      latitude: coords ? coords.lat.toFixed(6) : null,
      longitude: coords ? coords.lng.toFixed(6) : null,
      note: note.trim(),
      photoBase64: photoBase64 || null,
      visitedAtDevice: new Date().toISOString(),
    };

    if (isOffline || !navigator.onLine) {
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
        <div className="w-16 h-16 rounded-2xl bg-[#0F7A52]/15 text-[#0F7A52] dark:text-[#34D399] flex items-center justify-center mx-auto border border-[#0F7A52]/25">
          <CheckCircle2 className="w-9 h-9" />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-lg font-display font-bold text-[#171214] dark:text-[#F6F3EE]">
            {successInfo.offline
              ? 'تم حفظ العملية محلياً وتنتظر المزامنة'
              : successInfo.wasRescan
                ? 'تم حفظ إعادة المسح بنجاح'
                : 'تم حفظ المسح الأولي بنجاح'}
          </h3>
          <p className="text-xs text-stone-600 dark:text-stone-300">
            المنفذ: <strong>{successInfo.outletName}</strong>
          </p>
          <p className="text-xs text-[#C69214] dark:text-[#E5B84B] font-mono-nums font-semibold">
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
            className="px-5 py-3 min-h-[46px] rounded-xl border border-stone-200 dark:border-white/10 text-xs font-semibold text-stone-700 dark:text-stone-200 cursor-pointer"
          >
            العودة لقائمة المسح
          </button>
        </div>
      </div>
    );
  }

  // MENU SCREEN
  if (mode === 'MENU') {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => {
              resetForm();
              setMode('INITIAL');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="p-6 rounded-3xl ringo-hero-sovereign text-white text-right transition-transform duration-150 hover:-translate-y-0.5 cursor-pointer space-y-3"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#B91C2E] text-[#F4D37A] flex items-center justify-center border border-[#E5B84B]/40 shadow-md">
              <ClipboardPlus className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-display font-bold text-white">المسح الأولي السريع</h3>
            <p className="text-xs text-stone-300 leading-6">
              تسجيل منفذ جديد في شاشة واحدة مرتبة وسريعة مع تصوير مباشر وربط الملكية الدائمة بحسابك.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setMode('RESCAN_LIST')}
            className="p-6 rounded-3xl ringo-card hover:border-[#C69214]/60 text-right transition-all duration-150 hover:-translate-y-0.5 cursor-pointer space-y-3"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#0F7A52]/15 text-[#0F7A52] dark:text-[#34D399] flex items-center justify-center border border-[#0F7A52]/25">
              <RefreshCcw className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-display font-bold text-[#171214] dark:text-[#F6F3EE]">
              إعادة المسح
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400 leading-6">
              تسجيل زيارة جديدة مستقلة لمنفذ تملكه أو منفذ كلفتك الإدارة بإعادة مسحه دون مسح التاريخ السابق.
            </p>
          </button>
        </div>

        {evaluation && (
          <div className="p-5 rounded-2xl ringo-card grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div>
              <div className="text-[11px] text-stone-500">المسح الأولي اليوم</div>
              <div className="text-xl font-display font-bold text-[#B91C2E] dark:text-[#FB7185] font-mono-nums mt-0.5">
                {evaluation.initialCount}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-stone-500">إعادة المسح اليوم</div>
              <div className="text-xl font-display font-bold text-[#C69214] dark:text-[#E5B84B] font-mono-nums mt-0.5">
                {evaluation.rescanCount}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-stone-500">إجمالي الإنجاز</div>
              <div className="text-xl font-display font-bold text-[#171214] dark:text-[#F6F3EE] font-mono-nums mt-0.5">
                {evaluation.totalAchievement} / {evaluation.target}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-stone-500">المتبقي للهدف</div>
              <div className="text-xl font-display font-bold text-[#0F7A52] dark:text-[#34D399] font-mono-nums mt-0.5">
                {evaluation.remainingToTarget}
              </div>
            </div>
          </div>
        )}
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
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B91C2E] dark:text-[#E5B84B] cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" /> رجوع لمسح المنافذ
          </button>
          <span className="text-xs text-stone-500">منافذك المملوكة والمكلف بها فقط</span>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-stone-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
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
            <Loader2 className="w-6 h-6 animate-spin text-[#C69214]" />
          </div>
        ) : allowedOutlets.length === 0 ? (
          <div className="p-8 rounded-2xl ringo-card text-center space-y-2">
            <Store className="w-8 h-8 text-stone-400 mx-auto" />
            <p className="text-sm font-semibold text-stone-700 dark:text-stone-200">
              لا توجد منافذ متاحة لإعادة المسح
            </p>
            <p className="text-xs text-stone-500">
              ابدأ بتسجيل منفذ جديد عبر «المسح الأولي» ليظهر هنا لاحقاً.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {allowedOutlets.map((o) => (
              <div key={o.id} className="p-4 rounded-2xl ringo-card space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-display font-bold text-[#171214] dark:text-[#F6F3EE]">
                      {o.currentName}
                    </h4>
                    <p className="text-xs text-stone-500 mt-0.5">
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
                <div className="text-[11px] text-stone-500 dark:text-stone-400 flex flex-wrap gap-x-3 gap-y-1">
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
                    className="flex-1 py-2.5 min-h-[44px] rounded-xl border border-stone-200 dark:border-white/10 text-xs font-semibold cursor-pointer"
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
          className="inline-flex items-center gap-1.5 font-semibold text-[#B91C2E] dark:text-[#E5B84B] cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" /> رجوع لقائمة المنافذ
        </button>

        <div className="p-5 rounded-2xl ringo-card space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="text-base font-display font-bold text-[#171214] dark:text-[#F6F3EE]">
                {selectedOutlet.currentName}
              </h3>
              <p className="text-stone-500 mt-0.5">
                المالك الأصلي: <strong>{selectedOutlet.ownerPromoterName}</strong>
                {selectedOutlet.isDelegatedToMe ? ' · بتكليف إداري نشط' : ''}
              </p>
            </div>
            <span className="font-mono-nums text-[#C69214] dark:text-[#E5B84B] font-semibold">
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

          <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#FAF8F4] dark:bg-white/[0.03] border border-stone-200/80 dark:border-white/[0.08]">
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
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B91C2E] dark:text-[#E5B84B] cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" /> رجوع
          </button>
          <div className="text-xs font-display font-bold text-[#171214] dark:text-[#F6F3EE]">
            {isRescan ? 'إعادة مسح المنفذ' : 'المسح الأولي لمنفذ جديد'}
          </div>
          <span
            className={`text-[11px] font-bold font-mono-nums ${
              sectionCompletion.allDone
                ? 'text-[#0F7A52] dark:text-[#34D399]'
                : 'text-[#C69214] dark:text-[#E5B84B]'
            }`}
          >
            {sectionCompletion.doneCount}/{sectionCompletion.total}
          </span>
        </div>

        <div className="h-1.5 rounded-full bg-stone-200/80 dark:bg-white/[0.08] overflow-hidden">
          <div
            className="h-full transition-all duration-300"
            style={{
              width: `${progressPct}%`,
              background: sectionCompletion.allDone
                ? 'linear-gradient(90deg, #0F7A52 0%, #10B981 100%)'
                : 'linear-gradient(90deg, #B91C2E 0%, #D4A024 100%)',
            }}
          />
        </div>
      </div>

      {/* Rescan Context Banner */}
      {isRescan && selectedOutlet && (
        <div className="px-4 py-3 rounded-2xl bg-[#C69214]/10 dark:bg-[#E5B84B]/12 border border-[#C69214]/30 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <span className="font-bold text-[#171214] dark:text-[#F6F3EE]">
              {selectedOutlet.currentName}
            </span>
            <span className="text-stone-600 dark:text-stone-300 mr-2">
              · المالك الأصلي: {selectedOutlet.ownerPromoterName}
            </span>
          </div>
          <span className="font-mono-nums text-[11px] font-semibold text-[#8A6108] dark:text-[#F4D37A]">
            {selectedOutlet.outletCode}
            {selectedOutlet.isDelegatedToMe ? ' · تكليف إداري' : ''}
          </span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-2xl bg-[#B91C2E]/10 dark:bg-[#B91C2E]/25 border border-[#B91C2E]/35 flex items-center gap-2 text-xs text-[#8E1222] dark:text-[#FDA4AF] font-medium">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* SECTION 1: Outlet & Owner Info */}
      <div ref={secOutletRef} className="p-4 sm:p-5 rounded-2xl ringo-card space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#B91C2E]/12 text-[#B91C2E] dark:text-[#FB7185] flex items-center justify-center">
              <Store className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-display font-bold text-[#171214] dark:text-[#F6F3EE]">
              بيانات المنفذ
            </h3>
          </div>
          {sectionCompletion.s1 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F7A52] dark:text-[#34D399]">
              <Check className="w-3.5 h-3.5" /> مكتمل
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="sm:col-span-2">
            <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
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
                fieldErrors.outletName ? '!border-[#B91C2E]' : ''
              }`}
            />
            {fieldErrors.outletName && (
              <p className="text-[11px] text-[#B91C2E] dark:text-[#FB7185] mt-1">{fieldErrors.outletName}</p>
            )}
          </div>

          <div>
            <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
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
                fieldErrors.ownerName ? '!border-[#B91C2E]' : ''
              }`}
            />
            {fieldErrors.ownerName && (
              <p className="text-[11px] text-[#B91C2E] dark:text-[#FB7185] mt-1">{fieldErrors.ownerName}</p>
            )}
          </div>

          <div>
            <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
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
                fieldErrors.ownerPhone ? '!border-[#B91C2E]' : ''
              }`}
            />
            {fieldErrors.ownerPhone && (
              <p className="text-[11px] text-[#B91C2E] dark:text-[#FB7185] mt-1">{fieldErrors.ownerPhone}</p>
            )}
          </div>
        </div>
      </div>

      {/* SECTION 2: Availability, Sizes & Source */}
      <div ref={secAvailRef} className="p-4 sm:p-5 rounded-2xl ringo-card space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#0F7A52]/12 text-[#0F7A52] dark:text-[#34D399] flex items-center justify-center">
              <PackageCheck className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-display font-bold text-[#171214] dark:text-[#F6F3EE]">
              التوفر والأصناف ومصدر التوريد
            </h3>
          </div>
          {sectionCompletion.s2 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F7A52] dark:text-[#34D399]">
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
                        ? 'bg-[#FAF8F4] dark:bg-white/[0.02] border-stone-200/70 dark:border-white/[0.06] text-stone-400 opacity-55'
                        : 'bg-[#FAF8F4] dark:bg-white/[0.03] border-stone-200 dark:border-white/10 text-stone-800 dark:text-stone-200 hover:border-[#0F7A52]'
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
                  : 'bg-[#B91C2E]/6 dark:bg-[#B91C2E]/15 border-[#B91C2E]/25 text-[#B91C2E] dark:text-[#FB7185] hover:bg-[#B91C2E]/12'
              }`}
            >
              غير متوفر
            </button>
          </div>
          {fieldErrors.availability && (
            <p className="text-[11px] text-[#B91C2E] dark:text-[#FB7185]">{fieldErrors.availability}</p>
          )}

          {availabilityStatus === 'AVAILABLE' ? (
            <div className="pt-2.5 border-t border-stone-100 dark:border-white/[0.06] space-y-2">
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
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
                        : 'bg-[#FAF8F4] dark:bg-white/[0.03] border-stone-200 dark:border-white/10 text-stone-700 dark:text-stone-200 hover:border-[#C69214]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {fieldErrors.availabilitySource && (
                <p className="text-[11px] text-[#B91C2E] dark:text-[#FB7185]">
                  {fieldErrors.availabilitySource}
                </p>
              )}
            </div>
          ) : (
            <p className="text-[11px] text-[#B91C2E] dark:text-[#FB7185] font-medium">
              تم تحديد «غير متوفر» — تم إلغاء الأصناف ومصدر التوفر تلقائياً.
            </p>
          )}
        </div>
      </div>

      {/* SECTION 3: Competitor, Distribution & Area */}
      <div ref={secCompRef} className="p-4 sm:p-5 rounded-2xl ringo-card space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#C69214]/15 text-[#9A6F0A] dark:text-[#E5B84B] flex items-center justify-center">
              <Trophy className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-display font-bold text-[#171214] dark:text-[#F6F3EE]">
              المنافس والتوزيع والمنطقة
            </h3>
          </div>
          {sectionCompletion.s3 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F7A52] dark:text-[#34D399]">
              <Check className="w-3.5 h-3.5" /> مكتمل
            </span>
          )}
        </div>

        <div className="space-y-2 text-xs">
          <label className="block font-semibold text-stone-700 dark:text-stone-300">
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
              fieldErrors.competitorName ? '!border-[#B91C2E]' : ''
            }`}
          />
          {fieldErrors.competitorName && (
            <p className="text-[11px] text-[#B91C2E] dark:text-[#FB7185]">{fieldErrors.competitorName}</p>
          )}
        </div>

        <div
          ref={secDistRef}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2.5 border-t border-stone-100 dark:border-white/[0.06] text-xs"
        >
          <div>
            <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
              الموزع *
            </label>
            <select
              value={distributorId}
              onChange={(e) => {
                setDistributorId(Number(e.target.value));
                clearFieldError('distributorId');
              }}
              className="ringo-input w-full px-3 py-2.5 rounded-xl text-xs sm:text-sm"
            >
              <option value={0}>اختر الموزع...</option>
              {activeDistributors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            {fieldErrors.distributorId && (
              <p className="text-[11px] text-[#B91C2E] dark:text-[#FB7185] mt-1">{fieldErrors.distributorId}</p>
            )}
          </div>

          <div>
            <label className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
              المشرف *
            </label>
            <select
              value={supervisorId}
              onChange={(e) => {
                setSupervisorId(Number(e.target.value));
                clearFieldError('supervisorId');
              }}
              className="ringo-input w-full px-3 py-2.5 rounded-xl text-xs sm:text-sm"
            >
              <option value={0}>اختر المشرف...</option>
              {activeSupervisors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            {fieldErrors.supervisorId && (
              <p className="text-[11px] text-[#B91C2E] dark:text-[#FB7185] mt-1">{fieldErrors.supervisorId}</p>
            )}
          </div>

          <div className="sm:col-span-2 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1 font-semibold text-stone-700 dark:text-stone-300">
                <MapPin className="w-3.5 h-3.5 text-[#C69214]" />
                <span>المنطقة (كتابة يدوية أو تحديد عبر خرائط جوجل) *</span>
              </label>
              {coords && (
                <span
                  className="inline-flex items-center gap-1 text-[11px] font-mono-nums text-[#0F7A52] dark:text-[#34D399]"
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
                  fieldErrors.areaText ? '!border-[#B91C2E]' : ''
                }`}
              />
              <button
                type="button"
                onClick={() => setMapPickerOpen(true)}
                className="ringo-btn-gold inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-xs font-extrabold whitespace-nowrap cursor-pointer"
              >
                <MapPin className="w-4 h-4" />
                <span>تحديد من خرائط جوجل</span>
              </button>
            </div>
            {fieldErrors.areaText && (
              <p className="text-[11px] text-[#B91C2E] dark:text-[#FB7185] mt-1">{fieldErrors.areaText}</p>
            )}
          </div>
        </div>
      </div>

      {/* SECTION 4: Notes & Optional Live Visit Photo */}
      <div ref={secPhotoRef} className="p-4 sm:p-5 rounded-2xl ringo-card space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#B91C2E]/12 text-[#B91C2E] dark:text-[#FB7185] flex items-center justify-center">
              <Camera className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-display font-bold text-[#171214] dark:text-[#F6F3EE]">
              الملاحظات وصورة إثبات الزيارة (الصورة اختيارية)
            </h3>
          </div>
          {sectionCompletion.s4 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F7A52] dark:text-[#34D399]">
              <Check className="w-3.5 h-3.5" /> مكتمل
            </span>
          )}
        </div>

        <div className="space-y-2 text-xs">
          <label className="block font-semibold text-stone-700 dark:text-stone-300">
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
                    ? 'bg-[#C69214] text-[#140E05] border-[#C69214]'
                    : 'bg-[#FAF8F4] dark:bg-white/[0.03] border-stone-200 dark:border-white/10 text-stone-600 dark:text-stone-300 hover:border-[#C69214]'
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
              fieldErrors.note ? '!border-[#B91C2E]' : ''
            }`}
          />
          {fieldErrors.note && (
            <p className="text-[11px] text-[#B91C2E] dark:text-[#FB7185]">{fieldErrors.note}</p>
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
            <p className="text-[11px] text-[#B91C2E] dark:text-[#FB7185] mt-1.5">{fieldErrors.photo}</p>
          )}
        </div>
      </div>

      {/* Submit Action Card */}
      <div className="p-4 sm:p-5 rounded-2xl ringo-card flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="text-xs text-stone-600 dark:text-stone-300 text-center sm:text-right">
          {sectionCompletion.allDone ? (
            <span className="inline-flex items-center gap-1.5 font-bold text-[#0F7A52] dark:text-[#34D399]">
              <CheckCircle2 className="w-4 h-4" /> جميع الحقول مكتملة وجاهزة للإرسال
            </span>
          ) : (
            <span>
              أكملت <strong className="font-mono-nums text-[#C69214] dark:text-[#E5B84B]">{sectionCompletion.doneCount}</strong> من{' '}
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
          clearFieldError('areaText');
          setMapPickerOpen(false);
        }}
      />
    </form>
  );
}
