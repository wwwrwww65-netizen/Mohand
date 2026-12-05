import { z } from 'zod';
import type {
  AttendanceEvaluation,
  AttendanceResult,
  ProductSize,
  SystemPolicySettings,
  UserRole,
} from './types.ts';

export const LITERAL_LATE_ABSENCE_MESSAGE =
  'عذرًا، لقد تأخرت عن الوقت المسموح للحضور، وقد تم تسجيلك غياب';

export const DEFAULT_POLICY_SETTINGS: SystemPolicySettings = {
  timezone: 'Asia/Aden',
  halfDayThreshold: 50,
  fullDayThreshold: 100,
  allowGalleryUpload: false,
  offlineAttendancePolicy: 'PENDING_VERIFICATION',
  policyVersion: '1.0',
  competitorsList: [],
  allowManualCompetitor: true,
  allowNoNotesShortcut: true,
};

export const ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  SUPER_ADMIN: [
    'dashboard:view',
    'promoters:manage',
    'attendance:view',
    'attendance:adjust',
    'schedules:manage',
    'targets:manage',
    'outlets:view',
    'outlets:edit',
    'scans:view',
    'scans:void',
    'delegations:manage',
    'reference:manage',
    'reports:all',
    'users:manage',
    'audit:view',
    'settings:manage',
  ],
  ADMIN: [
    'dashboard:view',
    'promoters:manage',
    'attendance:view',
    'attendance:adjust',
    'schedules:manage',
    'targets:manage',
    'outlets:view',
    'outlets:edit',
    'scans:view',
    'scans:void',
    'delegations:manage',
    'reference:manage',
    'reports:all',
    'audit:view',
  ],
  SUPERVISOR: [
    'dashboard:view',
    'promoters:view_team',
    'attendance:view_team',
    'outlets:view_team',
    'scans:view_team',
    'reports:team',
  ],
  AUDITOR: [
    'dashboard:view',
    'attendance:view',
    'outlets:view',
    'scans:view',
    'reports:all',
    'audit:view',
  ],
  PROMOTER: [
    'promoter:home',
    'promoter:attendance',
    'promoter:scan_initial',
    'promoter:rescan_allowed',
    'promoter:history_self',
    'promoter:reports_self',
  ],
};

export function hasPermission(role: UserRole, permission: string): boolean {
  return (ROLE_PERMISSIONS[role] || []).includes(permission);
}

export function isAdminPortalRole(role: UserRole): boolean {
  return role !== 'PROMOTER';
}

export function timeToMinutes(hhmm: string): number {
  const parts = hhmm.split(':').map((n) => parseInt(n, 10));
  if (parts.length < 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) {
    return 0;
  }
  return parts[0] * 60 + parts[1];
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getOperationalDateAndTime(
  timezone: string = 'Asia/Aden',
  date: Date = new Date(),
): { workDate: string; timeStr: string; minutes: number; dayOfWeek: number } {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      weekday: 'short',
    });
    const parts = formatter.formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
    const year = get('year');
    const month = get('month');
    const day = get('day');
    let hour = parseInt(get('hour'), 10);
    if (hour === 24) hour = 0;
    const minute = parseInt(get('minute'), 10);
    const weekdayMap: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    const dayOfWeek = weekdayMap[get('weekday')] ?? date.getDay();
    return {
      workDate: `${year}-${month}-${day}`,
      timeStr: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
      minutes: hour * 60 + minute,
      dayOfWeek,
    };
  } catch {
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    const hour = date.getUTCHours();
    const minute = date.getUTCMinutes();
    return {
      workDate: `${year}-${month}-${day}`,
      timeStr: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
      minutes: hour * 60 + minute,
      dayOfWeek: date.getUTCDay(),
    };
  }
}

export function computeAchievementResult(
  initialCount: number,
  rescanCount: number,
  initialTarget: number,
  halfDayThreshold: number = 50,
  fullDayThreshold: number = 100,
  _rescanTarget?: number,
  dailyTaskMode?: 'INITIAL' | 'RESCAN' | null,
): {
  initialTarget: number;
  initialPercentage: number;
  initialRemaining: number;
  rescanTarget: number;
  rescanPercentage: number;
  rescanRemaining: number;
  activeTaskTarget: number;
  activeTaskCount: number;
  totalAchievement: number;
  percentage: number;
  remainingToTarget: number;
  result: AttendanceResult;
  meetsCheckoutMinimum: boolean;
} {
  const safeInitCount = Math.max(0, initialCount);
  const safeRescanCount = Math.max(0, rescanCount);
  // Unified daily outlet target — every scanned or rescanned outlet counts as 1 completed outlet toward the same target.
  const safeTarget = Math.max(1, initialTarget);
  const totalAchievement = safeInitCount + safeRescanCount;

  const initialPercentage = Math.round((safeInitCount / safeTarget) * 1000) / 10;
  const rescanPercentage = Math.round((safeRescanCount / safeTarget) * 1000) / 10;
  const initialRemaining = Math.max(0, safeTarget - safeInitCount);
  const rescanRemaining = Math.max(0, safeTarget - safeRescanCount);

  let activeTaskCount: number;
  if (dailyTaskMode === 'INITIAL') {
    activeTaskCount = safeInitCount;
  } else if (dailyTaskMode === 'RESCAN') {
    activeTaskCount = safeRescanCount;
  } else {
    activeTaskCount = totalAchievement;
  }

  const activeTaskTarget = safeTarget;
  const percentage = Math.round((activeTaskCount / safeTarget) * 1000) / 10;
  const remainingToTarget = Math.max(0, safeTarget - activeTaskCount);

  let result: AttendanceResult = 'ABSENT';
  let meetsCheckoutMinimum = false;
  if (percentage >= fullDayThreshold) {
    result = 'FULL_DAY';
    meetsCheckoutMinimum = true;
  } else if (percentage >= halfDayThreshold) {
    result = 'HALF_DAY';
    meetsCheckoutMinimum = true;
  } else {
    result = 'ABSENT';
    meetsCheckoutMinimum = false;
  }

  return {
    initialTarget: safeTarget,
    initialPercentage,
    initialRemaining,
    rescanTarget: safeTarget,
    rescanPercentage,
    rescanRemaining,
    activeTaskTarget,
    activeTaskCount,
    totalAchievement,
    percentage,
    remainingToTarget,
    result,
    meetsCheckoutMinimum,
  };
}

export function evaluateAttendanceState(params: {
  workDate: string;
  nowTimeStr: string;
  schedule: {
    checkInOpenTime: string;
    shiftStartTime: string;
    graceMinutes: number;
    checkOutAvailableTime: string;
    checkOutCloseTime?: string;
  };
  record: {
    checkInAt: Date | string | null;
    checkInStatus: string;
    checkOutAt: Date | string | null;
    attendanceResult: string;
    dailyTaskMode?: string | null;
  } | null;
  target: number;
  rescanTarget?: number;
  initialCount: number;
  rescanCount: number;
  halfDayThreshold?: number;
  fullDayThreshold?: number;
}): AttendanceEvaluation {
  const {
    workDate,
    nowTimeStr,
    schedule,
    record,
    target,
    rescanTarget,
    initialCount,
    rescanCount,
    halfDayThreshold = 50,
    fullDayThreshold = 100,
  } = params;

  const nowMin = timeToMinutes(nowTimeStr);
  const openMin = timeToMinutes(schedule.checkInOpenTime);
  const startMin = timeToMinutes(schedule.shiftStartTime);
  const lastAllowedMin = startMin + schedule.graceMinutes;
  const lastAllowedTime = minutesToTime(lastAllowedMin);
  const checkOutMin = timeToMinutes(schedule.checkOutAvailableTime);
  const checkOutCloseTime =
    schedule.checkOutCloseTime ||
    (schedule.checkOutAvailableTime === '00:00' ? '23:59' : minutesToTime(checkOutMin + 60));
  const checkOutCloseMin = timeToMinutes(checkOutCloseTime);

  const rawMode = record?.dailyTaskMode;
  const resolvedDailyTaskMode: 'INITIAL' | 'RESCAN' | null =
    rawMode === 'INITIAL' || rawMode === 'RESCAN'
      ? rawMode
      : initialCount > 0 && rescanCount === 0
        ? 'INITIAL'
        : rescanCount > 0 && initialCount === 0
          ? 'RESCAN'
          : null;

  const canChangeDailyTaskMode = Boolean(
    record?.checkInAt &&
      !record.checkOutAt &&
      record.checkInStatus !== 'NOT_STARTED' &&
      record.checkInStatus !== 'ABSENT_AUTO' &&
      record.attendanceResult === 'PENDING' &&
      initialCount === 0 &&
      rescanCount === 0,
  );

  const ach = computeAchievementResult(
    initialCount,
    rescanCount,
    target,
    halfDayThreshold,
    fullDayThreshold,
    rescanTarget ?? target,
    resolvedDailyTaskMode,
  );

  const baseMetrics = {
    workDate,
    nowTimeStr,
    checkInOpenTime: schedule.checkInOpenTime,
    shiftStartTime: schedule.shiftStartTime,
    graceMinutes: schedule.graceMinutes,
    lastAllowedTime,
    checkOutAvailableTime: schedule.checkOutAvailableTime,
    checkOutCloseTime,
    dailyTaskMode: resolvedDailyTaskMode,
    canChangeDailyTaskMode,
    activeTaskTarget: ach.activeTaskTarget,
    activeTaskCount: ach.activeTaskCount,
    target: ach.initialTarget,
    initialTarget: ach.initialTarget,
    initialCount,
    initialPercentage: ach.initialPercentage,
    initialRemaining: ach.initialRemaining,
    rescanTarget: ach.rescanTarget,
    rescanCount,
    rescanPercentage: ach.rescanPercentage,
    rescanRemaining: ach.rescanRemaining,
    totalAchievement: ach.totalAchievement,
    percentage: ach.percentage,
    remainingToTarget: ach.remainingToTarget,
  };

  // Admin excused states
  if (
    record &&
    (record.attendanceResult === 'EXCUSED_LEAVE' || record.attendanceResult === 'FIELD_MISSION')
  ) {
    return {
      ...baseMetrics,
      windowState: 'EXCUSED',
      canCheckIn: false,
      canCheckOut: false,
      checkInBlockedReason: 'تم اعتماد حالة إدارية خاصة لهذا اليوم',
      checkOutBlockedReason: 'تم اعتماد حالة إدارية خاصة لهذا اليوم',
      lateAbsenceLiteralMessage: null,
      expectedResult: record.attendanceResult as AttendanceResult,
    };
  }

  // Already checked out
  if (record?.checkOutAt) {
    return {
      ...baseMetrics,
      windowState: 'CHECKED_OUT',
      canCheckIn: false,
      canCheckOut: false,
      checkInBlockedReason: 'تم تسجيل الحضور والمغادرة لهذا اليوم',
      checkOutBlockedReason: 'تم تسجيل المغادرة مسبقاً',
      lateAbsenceLiteralMessage: null,
      expectedResult: (record.attendanceResult as AttendanceResult) || ach.result,
    };
  }

  // Already marked absent automatically or manually
  if (record?.checkInStatus === 'ABSENT_AUTO' || record?.attendanceResult === 'ABSENT') {
    const isLateAuto = record.checkInStatus === 'ABSENT_AUTO';
    const isBelowTargetAbsence = Boolean(record.checkInAt) && !isLateAuto;
    return {
      ...baseMetrics,
      windowState: 'ABSENT',
      canCheckIn: false,
      canCheckOut: false,
      checkInBlockedReason: isLateAuto
        ? LITERAL_LATE_ABSENCE_MESSAGE
        : 'تم تسجيل هذا اليوم غياباً لعدم بلوغ 50% من المنافذ المطلوبة قبل إغلاق بصمة المغادرة',
      checkOutBlockedReason: isBelowTargetAbsence
        ? `تم تسجيلك غياب لعدم الوصول إلى ${halfDayThreshold}% من عدد المنافذ المطلوب (إنجازك ${ach.percentage}%) رغم إضافة منافذ، وأُغلقت بصمة المغادرة.`
        : 'لا يمكن تسجيل المغادرة لوجود حالة غياب مسجلة',
      lateAbsenceLiteralMessage: isLateAuto ? LITERAL_LATE_ABSENCE_MESSAGE : null,
      expectedResult: 'ABSENT',
    };
  }

  // Checked in -> evaluate checkout biometric availability (strict >= 50% threshold + open/close time window)
  if (record?.checkInAt && record.checkInStatus !== 'NOT_STARTED') {
    const isBeforeCheckoutOpen = nowMin < checkOutMin;
    const isAfterCheckoutClose = nowMin > checkOutCloseMin;
    const isWithinCheckoutWindow = !isBeforeCheckoutOpen && !isAfterCheckoutClose;
    const canCheckOut = isWithinCheckoutWindow && ach.meetsCheckoutMinimum;

    let checkOutBlockedReason: string | null = null;
    if (!ach.meetsCheckoutMinimum && isAfterCheckoutClose) {
      checkOutBlockedReason = `انتهت مهلة بصمة المغادرة (${checkOutCloseTime}) ولم تصل إلى ${halfDayThreshold}% من المنافذ المطلوبة (إنجازك ${ach.percentage}%) — تم احتساب اليوم غياباً.`;
    } else if (!ach.meetsCheckoutMinimum) {
      checkOutBlockedReason = `بصمة المغادرة مغلقة: لم تصل بعد إلى ${halfDayThreshold}% من عدد المنافذ المطلوب (إنجازك الحالي ${ach.percentage}%). عند عدم بلوغ ${halfDayThreshold}% لا تُفتح البصمة ويُسجل اليوم غياباً.`;
    } else if (isBeforeCheckoutOpen) {
      checkOutBlockedReason = `تم استيفاء شرط ${halfDayThreshold}% من المنافذ (${ach.percentage >= fullDayThreshold ? 'دوام كامل' : 'نصف دوام / نصف راتب'}) — تُفتح بصمة المغادرة في وقتها المحدد الساعة ${schedule.checkOutAvailableTime} وتُغلق الساعة ${checkOutCloseTime}.`;
    } else if (isAfterCheckoutClose) {
      checkOutBlockedReason = `أُغلقت بصمة المغادرة تلقائياً لانتهاء المهلة المحددة الساعة ${checkOutCloseTime}.`;
    }

    return {
      ...baseMetrics,
      windowState: canCheckOut
        ? 'READY_CHECKOUT'
        : isAfterCheckoutClose
          ? 'CHECKOUT_CLOSED'
          : 'CHECKED_IN',
      canCheckIn: false,
      canCheckOut,
      checkInBlockedReason: 'تم تسجيل الحضور لهذا اليوم بالفعل',
      checkOutBlockedReason,
      lateAbsenceLiteralMessage: null,
      expectedResult: ach.result,
    };
  }

  // Not checked in yet -> check check-in window
  if (nowMin < openMin) {
    return {
      ...baseMetrics,
      windowState: 'NOT_OPEN',
      canCheckIn: false,
      canCheckOut: false,
      checkInBlockedReason: `تفتح نافذة تسجيل الحضور الساعة ${schedule.checkInOpenTime}`,
      checkOutBlockedReason: 'يجب تسجيل الحضور أولاً',
      lateAbsenceLiteralMessage: null,
      expectedResult: 'PENDING',
    };
  }

  if (nowMin <= lastAllowedMin) {
    return {
      ...baseMetrics,
      windowState: nowMin <= startMin ? 'OPEN_ON_TIME' : 'OPEN_LATE_GRACE',
      canCheckIn: true,
      canCheckOut: false,
      checkInBlockedReason: null,
      checkOutBlockedReason: 'يجب تسجيل الحضور أولاً',
      lateAbsenceLiteralMessage: null,
      expectedResult: 'PENDING',
    };
  }

  // Past grace period without check-in -> automatic absence!
  return {
    ...baseMetrics,
    windowState: 'MISSED_GRACE',
    canCheckIn: false,
    canCheckOut: false,
    checkInBlockedReason: LITERAL_LATE_ABSENCE_MESSAGE,
    checkOutBlockedReason: 'انتهت مهلة الحضور وتم تسجيل الغياب تلقائياً',
    lateAbsenceLiteralMessage: LITERAL_LATE_ABSENCE_MESSAGE,
    expectedResult: 'ABSENT',
  };
}

/**
 * Parse and validate a Google Maps URL pasted by the promoter.
 * Extracts lat/lng when present (supports @lat,lng, ?q=lat,lng, ll=lat,lng, !3dlat!4dlng)
 * and accepts short maps.app.goo.gl / goo.gl/maps links directly.
 */
export function parseGoogleMapsUrl(raw: string | null | undefined): {
  valid: boolean;
  normalizedUrl: string | null;
  lat: number | null;
  lng: number | null;
} {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return { valid: true, normalizedUrl: null, lat: null, lng: null };
  }
  const urlMatch = trimmed.match(/https?:\/\/[^\s]+/i);
  const candidate = urlMatch ? urlMatch[0] : trimmed;

  const isMapsDomain =
    /^https?:\/\/(www\.)?(google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(
      candidate,
    );

  // Extract coordinates from common Google Maps URL formats
  let lat: number | null = null;
  let lng: number | null = null;
  const patterns = [
    /@(-?\d+\.\d+),(-?\d+\.\d+)/,
    /[?&](?:q|ll|query|center)=(-?\d+\.\d+),(-?\d+\.\d+)/,
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,
    /^(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)$/,
  ];
  for (const re of patterns) {
    const m = candidate.match(re);
    if (m) {
      const parsedLat = Number(m[1]);
      const parsedLng = Number(m[2]);
      if (
        Number.isFinite(parsedLat) &&
        Number.isFinite(parsedLng) &&
        parsedLat >= -90 &&
        parsedLat <= 90 &&
        parsedLng >= -180 &&
        parsedLng <= 180
      ) {
        lat = parsedLat;
        lng = parsedLng;
        break;
      }
    }
  }

  if (lat !== null && lng !== null && !isMapsDomain) {
    return {
      valid: true,
      normalizedUrl: `https://www.google.com/maps?q=${lat},${lng}`,
      lat,
      lng,
    };
  }

  if (!isMapsDomain) {
    return { valid: false, normalizedUrl: null, lat: null, lng: null };
  }

  return { valid: true, normalizedUrl: candidate, lat, lng };
}

export function buildGoogleMapsLink(
  googleMapsUrl?: string | null,
  latitude?: string | number | null,
  longitude?: string | number | null,
): string | null {
  const cleaned = String(googleMapsUrl || '').trim();
  if (cleaned) return cleaned;
  const lat = latitude !== null && latitude !== undefined ? Number(latitude) : NaN;
  const lng = longitude !== null && longitude !== undefined ? Number(longitude) : NaN;
  if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
    return `https://www.google.com/maps?q=${lat},${lng}`;
  }
  return null;
}

// Zod validation schemas shared across frontend and backend
export const phoneSchema = z
  .string()
  .trim()
  .min(7, 'رقم الهاتف يجب أن لا يقل عن 7 أرقام')
  .max(20, 'رقم الهاتف غير صالح')
  .regex(/^[+0-9\s-]+$/, 'صيغة رقم الهاتف غير صحيحة');

export const scanSubmissionSchema = z
  .object({
    uuid: z.string().min(8),
    idempotencyKey: z.string().min(8),
    outletName: z.string().trim().min(2, 'اسم المنفذ إلزامي'),
    ownerName: z.string().trim().min(2, 'اسم المالك إلزامي'),
    ownerPhone: phoneSchema,
    availabilityStatus: z.enum(['AVAILABLE', 'UNAVAILABLE']),
    productSizes: z.array(z.enum(['SMALL', 'MEDIUM', 'LARGE'])),
    availabilitySource: z.enum(['COMPANY_DISTRIBUTOR', 'OTHER_SOURCE']).nullable(),
    competitorName: z.string().trim().min(1, 'اسم المنافس الأكثر تواجداً إلزامي'),
    distributorId: z.number().int().positive().nullable().optional(),
    supervisorId: z.number().int().positive().nullable().optional(),
    distributorName: z.string().trim().min(2, 'كتابة اسم الموزع إلزامية').optional(),
    supervisorName: z.string().trim().min(2, 'كتابة اسم المشرف إلزامية').optional(),
    areaText: z.string().trim().min(2, 'إدخال المنطقة إلزامي'),
    googleMapsUrl: z.string().trim().max(1000, 'رابط الموقع طويل جداً').nullable().optional(),
    note: z.string().trim().min(1, 'حقل الملاحظات إلزامي ولا يجوز تركه فارغاً'),
    photoBase64: z
      .string()
      .refine((v) => v === '' || v.startsWith('data:image/'), 'صيغة الصورة غير صالحة')
      .nullable()
      .optional(),
    latitude: z.union([z.number(), z.string()]).nullable().optional(),
    longitude: z.union([z.number(), z.string()]).nullable().optional(),
    visitedAtDevice: z.string().optional(),
    offlineSubmitted: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.distributorName && !data.distributorId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'كتابة اسم الموزع إلزامية',
        path: ['distributorName'],
      });
    }
    if (!data.supervisorName && !data.supervisorId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'كتابة اسم المشرف إلزامية',
        path: ['supervisorName'],
      });
    }
    if (data.googleMapsUrl && data.googleMapsUrl.trim()) {
      const parsed = parseGoogleMapsUrl(data.googleMapsUrl);
      if (!parsed.valid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'يرجى لصق رابط موقع صحيح من خرائط جوجل (Google Maps)',
          path: ['googleMapsUrl'],
        });
      }
    }
    if (data.availabilityStatus === 'UNAVAILABLE') {
      if (data.productSizes.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'عند اختيار غير متوفر يجب إلغاء جميع الأصناف',
          path: ['productSizes'],
        });
      }
      if (data.availabilitySource !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'مصدر التوفر يجب أن يكون فارغاً عند اختيار غير متوفر',
          path: ['availabilitySource'],
        });
      }
    } else {
      if (data.productSizes.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'يجب اختيار صنف واحد على الأقل (صغير / وسط / كبير) أو اختيار غير متوفر',
          path: ['productSizes'],
        });
      }
      if (!data.availabilitySource) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'مصدر التوفر إلزامي عند توفر أي صنف',
          path: ['availabilitySource'],
        });
      }
    }
  });

export function generateReportInsights(params: {
  reportType?: string;
  uniqueOutletsCount: number;
  initialScansCount: number;
  rescanVisitsCount: number;
  totalVisitsCount: number;
  availableUniqueOutlets: number;
  unavailableUniqueOutlets: number;
  sizeSmallCount: number;
  sizeMediumCount: number;
  sizeLargeCount: number;
  companyDistributorCount: number;
  otherSourceCount: number;
  topCompetitors?: Array<{ name: string; count: number }>;
  byArea?: Array<{ area: string; visits: number; uniqueOutlets: number }>;
}): { executiveSummary: string; recommendations: string[] } {
  const {
    reportType = 'COMPREHENSIVE',
    uniqueOutletsCount,
    initialScansCount,
    rescanVisitsCount,
    availableUniqueOutlets,
    unavailableUniqueOutlets,
    sizeSmallCount,
    sizeMediumCount,
    sizeLargeCount,
    companyDistributorCount,
    otherSourceCount,
    topCompetitors = [],
    byArea = [],
  } = params;

  const isInitialOnly = reportType === 'INITIAL';
  const isRescanOnly = reportType === 'RESCAN';

  if (uniqueOutletsCount === 0) {
    const scopeLabel = isInitialOnly
      ? 'عمليات مسح أولي معتمدة'
      : isRescanOnly
        ? 'عمليات إعادة مسح معتمدة'
        : 'عمليات مسح معتمدة';
    return {
      executiveSummary: `لم تُسجّل ${scopeLabel} خلال الفترة المحددة في هذا التقرير.`,
      recommendations: [
        'التحقق من نطاق التاريخ المختار أو متابعة التزام المروجين بتنفيذ خطة المسح اليومية.',
      ],
    };
  }

  const availPct = Math.round((availableUniqueOutlets / uniqueOutletsCount) * 100);
  const unavailPct = 100 - availPct;
  const topArea = byArea.length > 0 ? [...byArea].sort((a, b) => b.uniqueOutlets - a.uniqueOutlets)[0] : null;
  const topComp = topCompetitors.length > 0 ? topCompetitors[0] : null;

  const headlineSentence = isInitialOnly
    ? `غطّى تقرير المسح الأولي (المنفصل) ${uniqueOutletsCount} منفذاً تجارياً فريداً (${initialScansCount} عملية مسح أولي معتمدة)، حيث بلغت نسبة توفر منتجات RINGO في المنافذ ${availPct}% (${availableUniqueOutlets} منفذ متوفر مقابل ${unavailableUniqueOutlets} منفذ غير متوفر بنسبة ${unavailPct}%).`
    : isRescanOnly
      ? `غطّى تقرير إعادة المسح (المنفصل) ${uniqueOutletsCount} منفذاً تجارياً فريداً (${rescanVisitsCount} زيارة إعادة مسح معتمدة)، حيث بلغت نسبة توفر منتجات RINGO في المنافذ ${availPct}% (${availableUniqueOutlets} منفذ متوفر مقابل ${unavailableUniqueOutlets} منفذ غير متوفر بنسبة ${unavailPct}%).`
      : `غطّى التقرير الشامل ${uniqueOutletsCount} منفذاً تجارياً فريداً (${initialScansCount} مسح أولي و${rescanVisitsCount} إعادة مسح)، حيث بلغت نسبة توفر منتجات RINGO في المنافذ ${availPct}% (${availableUniqueOutlets} منفذ متوفر مقابل ${unavailableUniqueOutlets} منفذ غير متوفر بنسبة ${unavailPct}%).`;

  const summaryParts: string[] = [headlineSentence];

  if (availableUniqueOutlets > 0) {
    summaryParts.push(
      `توزيع الأصناف المتوفرة: الصغير (${sizeSmallCount})، الوسط (${sizeMediumCount})، الكبير (${sizeLargeCount})؛ بينما بلغت نسبة التوريد المباشر عبر موزع الشركة ${companyDistributorCount} منفذاً مقابل ${otherSourceCount} منفذاً عبر جهات أخرى.`,
    );
  }
  if (topArea) {
    summaryParts.push(`أعلى كثافة ميدانية سُجلت في منطقة «${topArea.area}» بواقع ${topArea.uniqueOutlets} منفذ فريد.`);
  }
  if (topComp) {
    summaryParts.push(`المنافس الأكثر ظهوراً في نطاق هذا التقرير هو «${topComp.name}» (${topComp.count} منفذ).`);
  }

  const recommendations: string[] = [];

  if (unavailableUniqueOutlets > 0) {
    if (availPct < 55) {
      recommendations.push(
        `أولوية عاجلة لتغطية الفجوة البيعية: يوجد ${unavailableUniqueOutlets} منفذاً غير متوفر (${unavailPct}%) — يُوصى بتوجيه خط سير الموزع المباشر فوراً لإعادة تزويد هذه المنافذ وتفعيل المتابعة الميدانية خلال 48 ساعة.`,
      );
    } else {
      recommendations.push(
        `استكمال التغطية الميدانية: متابعة ${unavailableUniqueOutlets} منفذاً غير متوفر وإدراجها في جدول الزيارات القادمة لرفع نسبة التوفر إلى فوق 90%.`,
      );
    }
  } else {
    recommendations.push(
      `أداء توفر ممتاز (100%): المحافظة على وتيرة التوريد المنتظمة وتثبيت عرض الأصناف في الواجهة الأمامية للمنافذ.`,
    );
  }

  if (otherSourceCount > 0) {
    recommendations.push(
      `تحويل التوريد للموزع الرسمي: تم رصد ${otherSourceCount} منفذاً يحصل على المنتج عبر جهات أخرى — يُوصى بربط أصحاب هذه المنافذ مباشرةً بموزع الشركة لضمان السعر الرسمي واستمرارية التوفر.`,
    );
  }

  if (availableUniqueOutlets > 0) {
    const sizes = [
      { label: 'الصغير', count: sizeSmallCount },
      { label: 'الوسط', count: sizeMediumCount },
      { label: 'الكبير', count: sizeLargeCount },
    ].sort((a, b) => a.count - b.count);
    const weakest = sizes[0];
    if (weakest.count < Math.ceil(availableUniqueOutlets * 0.5)) {
      recommendations.push(
        `تعزيز تواجد الصنف «${weakest.label}»: تواجده منخفض (${weakest.count} من أصل ${availableUniqueOutlets} منفذ متوفر) — يُقترح عمل عروض ترويجية مركّزة لزيادة انتشار هذا الحجم.`,
      );
    }
  }

  if (topComp) {
    recommendations.push(
      `مواجهة المنافسة («${topComp.name}»): رصد نقاط قوة المنافس في المناطق الممسوحة وتحسين سرعة الاستجابة والزيارات الدورية للمحافظة على الحصة السوقية لـ RINGO.`,
    );
  }

  if (!isInitialOnly && !isRescanOnly && rescanVisitsCount === 0 && initialScansCount > 0) {
    recommendations.push(
      `تفعيل دورة إعادة المسح: جدولة زيارات إعادة مسح مستقلة للمنافذ التي شملها المسح الأولي لقياس تحسن التوفر وتنفيذ توصيات التوزيع.`,
    );
  }

  return {
    executiveSummary: summaryParts.join(' '),
    recommendations,
  };
}

export function buildCopyReadyReportText(params: {
  reportType?: string;
  title: string;
  dateRangeLabel: string;
  promoterName?: string;
  uniqueOutletsCount: number;
  initialScansCount: number;
  rescanVisitsCount: number;
  totalVisitsCount: number;
  availableUniqueOutlets: number;
  unavailableUniqueOutlets: number;
  sizeSmallCount: number;
  sizeMediumCount: number;
  sizeLargeCount: number;
  companyDistributorCount: number;
  otherSourceCount: number;
  executiveSummary?: string;
  recommendations?: string[];
  topCompetitors?: Array<{ name: string; count: number }>;
}): string {
  const isInitialOnly = params.reportType === 'INITIAL';
  const isRescanOnly = params.reportType === 'RESCAN';
  const headerLine = params.promoterName
    ? `${params.title} – المروج: ${params.promoterName}`
    : `${params.title} – فريق RINGO`;
  const availPct =
    params.uniqueOutletsCount > 0
      ? Math.round((params.availableUniqueOutlets / params.uniqueOutletsCount) * 100)
      : 0;

  const insights =
    params.executiveSummary && params.recommendations
      ? { executiveSummary: params.executiveSummary, recommendations: params.recommendations }
      : generateReportInsights(params);

  const countLines: string[] = isInitialOnly
    ? [
        `• المنافذ الفريدة في المسح الأولي: ${params.uniqueOutletsCount}`,
        `• عمليات المسح الأولي المعتمدة: ${params.initialScansCount}`,
      ]
    : isRescanOnly
      ? [
          `• المنافذ الفريدة في إعادة المسح: ${params.uniqueOutletsCount}`,
          `• عمليات إعادة المسح المعتمدة: ${params.rescanVisitsCount}`,
        ]
      : [
          `• المنافذ الفريدة (دون تكرار): ${params.uniqueOutletsCount}`,
          `• عمليات المسح الأولي: ${params.initialScansCount}`,
          `• عمليات إعادة المسح: ${params.rescanVisitsCount}`,
          `• إجمالي الزيارات المعتمدة: ${params.totalVisitsCount}`,
        ];

  const lines: string[] = [
    `📊 ${headerLine}`,
    `📅 الفترة: ${params.dateRangeLabel}`,
    ``,
    `📌 الأرقام الرئيسية للتقرير:`,
    ...countLines,
    `• المنافذ المتوفرة: ${params.availableUniqueOutlets} منفذ (${availPct}%)`,
    `• المنافذ غير المتوفرة: ${params.unavailableUniqueOutlets} منفذ`,
    `• توزيع الأصناف: صغير (${params.sizeSmallCount}) | وسط (${params.sizeMediumCount}) | كبير (${params.sizeLargeCount})`,
    `• مصادر التوريد: موزع الشركة (${params.companyDistributorCount}) | جهة أخرى (${params.otherSourceCount})`,
  ];

  if (params.topCompetitors && params.topCompetitors.length > 0) {
    lines.push(
      `• أبرز المنافسين: ${params.topCompetitors
        .slice(0, 3)
        .map((c) => `${c.name} (${c.count})`)
        .join('، ')}`,
    );
  }

  lines.push(``, `📝 ملخص التقرير:`, insights.executiveSummary);

  if (insights.recommendations.length > 0) {
    lines.push(``, `💡 التوصيات والحلول المقترحة:`);
    insights.recommendations.forEach((rec, i) => {
      lines.push(`${i + 1}. ${rec}`);
    });
  }

  lines.push(``, `تم إعداد التقرير عبر منظومة RINGO للمسح الميداني.`);
  return lines.join('\n');
}

export const ARABIC_LABELS = {
  roles: {
    SUPER_ADMIN: 'مدير النظام الأعلى',
    ADMIN: 'مسؤول إدارة',
    SUPERVISOR: 'مشرف ميداني',
    AUDITOR: 'مراجع ومدقق بيانات',
    PROMOTER: 'مروج ميداني',
  } as Record<UserRole, string>,
  sizes: {
    SMALL: 'صغير',
    MEDIUM: 'وسط',
    LARGE: 'كبير',
  } as Record<ProductSize, string>,
  availabilitySource: {
    COMPANY_DISTRIBUTOR: 'متوفر عبر موزع الشركة',
    OTHER_SOURCE: 'متوفر عبر جهة أخرى',
  } as Record<string, string>,
  scanType: {
    INITIAL: 'مسح أولي',
    RESCAN: 'إعادة مسح',
  } as Record<string, string>,
  checkInStatus: {
    NOT_STARTED: 'لم يسجل الحضور',
    ON_TIME: 'حضور في الوقت',
    LATE_IN_GRACE: 'حضور متأخر ضمن المهلة',
    ABSENT_AUTO: 'غياب تلقائي',
    PENDING_VERIFICATION: 'بانتظار التحقق (أوفلاين)',
  } as Record<string, string>,
  attendanceResult: {
    PENDING: 'قيد التنفيذ',
    FULL_DAY: 'دوام كامل',
    HALF_DAY: 'نصف دوام (نصف راتب)',
    ABSENT: 'غياب',
    EXCUSED_LEAVE: 'إجازة معتمدة',
    FIELD_MISSION: 'مهمة ميدانية',
  } as Record<string, string>,
  delegationStatus: {
    SCHEDULED: 'مجدول',
    ACTIVE: 'نشط',
    COMPLETED: 'مكتمل',
    EXPIRED: 'منتهي',
    CANCELLED: 'ملغى',
  } as Record<string, string>,
  approvalStatus: {
    APPROVED: 'معتمد',
    PENDING_REVIEW: 'يحتاج مراجعة',
    REJECTED: 'مرفوض',
    VOIDED: 'مبطل إدارياً',
  } as Record<string, string>,
  permissions: {
    'dashboard:view': 'عرض لوحة القيادة والإحصائيات',
    'promoters:manage': 'إدارة المروجين والرواتب والإجازات والملفات الوظيفية',
    'promoters:view_team': 'عرض بيانات المروجين',
    'attendance:view': 'عرض سجلات الحضور والانصراف',
    'attendance:view_team': 'متابعة الحضور والانصراف الميداني',
    'attendance:adjust': 'معالجة وتعديل استثناءات الدوام والحضور',
    'schedules:manage': 'إدارة وتحرير وحذف جداول وأوقات الدوام والمهل',
    'targets:manage': 'تحديد وتعديل أهداف المنافذ اليومية للمروجين',
    'outlets:view': 'عرض سجل المنافذ التجارية وخريطة التغطية',
    'outlets:view_team': 'استعراض المنافذ الميدانية',
    'outlets:edit': 'تعديل بيانات المنافذ التجارية المعتمدة',
    'scans:view': 'عرض ومراجعة عمليات المسح الأولي وإعادة المسح',
    'scans:view_team': 'متابعة عمليات المسح الميداني',
    'scans:void': 'اعتماد أو رفض أو إبطال عمليات المسح',
    'delegations:manage': 'إدارة وإصدار تكليفات إعادة المسح للمروجين',
    'reference:manage': 'إدارة قوائم الموزعين والمشرفين الميدانيين',
    'reports:all': 'إصدار وتصدير التقارير الشاملة وتقارير المروجين',
    'reports:team': 'عرض التقارير الميدانية',
    'users:manage': 'إدارة المستخدمين والأدوار وتخصيص الصلاحيات',
    'audit:view': 'عرض سجل التدقيق والنشاط الرقابي',
    'settings:manage': 'إدارة السياسات والإعدادات العامة للنظام',
    'promoter:home': 'الدخول لواجهة تطبيق المروج الرئيسية',
    'promoter:attendance': 'تسجيل بصمة الحضور والانصراف اليومية',
    'promoter:scan_initial': 'إجراء المسح الأولي وإضافة المنافذ الجديدة',
    'promoter:rescan_allowed': 'إجراء إعادة المسح للمنافذ المسموحة والمكلفة',
    'promoter:history_self': 'عرض سجل العمليات الشخصي للمروج',
    'promoter:reports_self': 'عرض التقارير اليومية والشهرية للمروج',
  } as Record<string, string>,
};

