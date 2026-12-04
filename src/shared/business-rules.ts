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
  target: number,
  halfDayThreshold: number = 50,
  fullDayThreshold: number = 100,
): {
  totalAchievement: number;
  percentage: number;
  remainingToTarget: number;
  result: AttendanceResult;
  meetsCheckoutMinimum: boolean;
} {
  const totalAchievement = Math.max(0, initialCount) + Math.max(0, rescanCount);
  const safeTarget = Math.max(1, target);
  const percentage = Math.round((totalAchievement / safeTarget) * 1000) / 10;
  const remainingToTarget = Math.max(0, safeTarget - totalAchievement);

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
  };
  record: {
    checkInAt: Date | string | null;
    checkInStatus: string;
    checkOutAt: Date | string | null;
    attendanceResult: string;
  } | null;
  target: number;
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

  const ach = computeAchievementResult(
    initialCount,
    rescanCount,
    target,
    halfDayThreshold,
    fullDayThreshold,
  );

  // Admin excused states
  if (
    record &&
    (record.attendanceResult === 'EXCUSED_LEAVE' || record.attendanceResult === 'FIELD_MISSION')
  ) {
    return {
      workDate,
      nowTimeStr,
      checkInOpenTime: schedule.checkInOpenTime,
      shiftStartTime: schedule.shiftStartTime,
      graceMinutes: schedule.graceMinutes,
      lastAllowedTime,
      checkOutAvailableTime: schedule.checkOutAvailableTime,
      windowState: 'EXCUSED',
      canCheckIn: false,
      canCheckOut: false,
      checkInBlockedReason: 'تم اعتماد حالة إدارية خاصة لهذا اليوم',
      checkOutBlockedReason: 'تم اعتماد حالة إدارية خاصة لهذا اليوم',
      lateAbsenceLiteralMessage: null,
      expectedResult: record.attendanceResult as AttendanceResult,
      target,
      initialCount,
      rescanCount,
      totalAchievement: ach.totalAchievement,
      percentage: ach.percentage,
      remainingToTarget: ach.remainingToTarget,
    };
  }

  // Already checked out
  if (record?.checkOutAt) {
    return {
      workDate,
      nowTimeStr,
      checkInOpenTime: schedule.checkInOpenTime,
      shiftStartTime: schedule.shiftStartTime,
      graceMinutes: schedule.graceMinutes,
      lastAllowedTime,
      checkOutAvailableTime: schedule.checkOutAvailableTime,
      windowState: 'CHECKED_OUT',
      canCheckIn: false,
      canCheckOut: false,
      checkInBlockedReason: 'تم تسجيل الحضور والمغادرة لهذا اليوم',
      checkOutBlockedReason: 'تم تسجيل المغادرة مسبقاً',
      lateAbsenceLiteralMessage: null,
      expectedResult: (record.attendanceResult as AttendanceResult) || ach.result,
      target,
      initialCount,
      rescanCount,
      totalAchievement: ach.totalAchievement,
      percentage: ach.percentage,
      remainingToTarget: ach.remainingToTarget,
    };
  }

  // Already marked absent automatically or manually
  if (record?.checkInStatus === 'ABSENT_AUTO' || record?.attendanceResult === 'ABSENT') {
    return {
      workDate,
      nowTimeStr,
      checkInOpenTime: schedule.checkInOpenTime,
      shiftStartTime: schedule.shiftStartTime,
      graceMinutes: schedule.graceMinutes,
      lastAllowedTime,
      checkOutAvailableTime: schedule.checkOutAvailableTime,
      windowState: 'ABSENT',
      canCheckIn: false,
      canCheckOut: false,
      checkInBlockedReason: LITERAL_LATE_ABSENCE_MESSAGE,
      checkOutBlockedReason: 'لا يمكن تسجيل المغادرة لوجود حالة غياب مسجلة',
      lateAbsenceLiteralMessage:
        record.checkInStatus === 'ABSENT_AUTO' ? LITERAL_LATE_ABSENCE_MESSAGE : null,
      expectedResult: 'ABSENT',
      target,
      initialCount,
      rescanCount,
      totalAchievement: ach.totalAchievement,
      percentage: ach.percentage,
      remainingToTarget: ach.remainingToTarget,
    };
  }

  // Checked in -> evaluate checkout availability
  if (record?.checkInAt && record.checkInStatus !== 'NOT_STARTED') {
    const isAfterCheckoutTime = nowMin >= checkOutMin;
    const canCheckOut = isAfterCheckoutTime && ach.meetsCheckoutMinimum;

    let checkOutBlockedReason: string | null = null;
    if (!isAfterCheckoutTime) {
      checkOutBlockedReason = `تُتاح المغادرة ابتداءً من الساعة ${schedule.checkOutAvailableTime}`;
    } else if (!ach.meetsCheckoutMinimum) {
      checkOutBlockedReason = `لم تبلغ الحد الأدنى للإنجاز (${halfDayThreshold}%) — نسبتك الحالية ${ach.percentage}% (غياب بسبب عدم بلوغ الحد الأدنى)`;
    }

    return {
      workDate,
      nowTimeStr,
      checkInOpenTime: schedule.checkInOpenTime,
      shiftStartTime: schedule.shiftStartTime,
      graceMinutes: schedule.graceMinutes,
      lastAllowedTime,
      checkOutAvailableTime: schedule.checkOutAvailableTime,
      windowState: canCheckOut ? 'READY_CHECKOUT' : 'CHECKED_IN',
      canCheckIn: false,
      canCheckOut,
      checkInBlockedReason: 'تم تسجيل الحضور لهذا اليوم بالفعل',
      checkOutBlockedReason,
      lateAbsenceLiteralMessage: null,
      expectedResult: ach.result,
      target,
      initialCount,
      rescanCount,
      totalAchievement: ach.totalAchievement,
      percentage: ach.percentage,
      remainingToTarget: ach.remainingToTarget,
    };
  }

  // Not checked in yet -> check check-in window
  if (nowMin < openMin) {
    return {
      workDate,
      nowTimeStr,
      checkInOpenTime: schedule.checkInOpenTime,
      shiftStartTime: schedule.shiftStartTime,
      graceMinutes: schedule.graceMinutes,
      lastAllowedTime,
      checkOutAvailableTime: schedule.checkOutAvailableTime,
      windowState: 'NOT_OPEN',
      canCheckIn: false,
      canCheckOut: false,
      checkInBlockedReason: `تفتح نافذة تسجيل الحضور الساعة ${schedule.checkInOpenTime}`,
      checkOutBlockedReason: 'يجب تسجيل الحضور أولاً',
      lateAbsenceLiteralMessage: null,
      expectedResult: 'PENDING',
      target,
      initialCount,
      rescanCount,
      totalAchievement: ach.totalAchievement,
      percentage: ach.percentage,
      remainingToTarget: ach.remainingToTarget,
    };
  }

  if (nowMin <= lastAllowedMin) {
    return {
      workDate,
      nowTimeStr,
      checkInOpenTime: schedule.checkInOpenTime,
      shiftStartTime: schedule.shiftStartTime,
      graceMinutes: schedule.graceMinutes,
      lastAllowedTime,
      checkOutAvailableTime: schedule.checkOutAvailableTime,
      windowState: nowMin <= startMin ? 'OPEN_ON_TIME' : 'OPEN_LATE_GRACE',
      canCheckIn: true,
      canCheckOut: false,
      checkInBlockedReason: null,
      checkOutBlockedReason: 'يجب تسجيل الحضور أولاً',
      lateAbsenceLiteralMessage: null,
      expectedResult: 'PENDING',
      target,
      initialCount,
      rescanCount,
      totalAchievement: ach.totalAchievement,
      percentage: ach.percentage,
      remainingToTarget: ach.remainingToTarget,
    };
  }

  // Past grace period without check-in -> automatic absence!
  return {
    workDate,
    nowTimeStr,
    checkInOpenTime: schedule.checkInOpenTime,
    shiftStartTime: schedule.shiftStartTime,
    graceMinutes: schedule.graceMinutes,
    lastAllowedTime,
    checkOutAvailableTime: schedule.checkOutAvailableTime,
    windowState: 'MISSED_GRACE',
    canCheckIn: false,
    canCheckOut: false,
    checkInBlockedReason: LITERAL_LATE_ABSENCE_MESSAGE,
    checkOutBlockedReason: 'انتهت مهلة الحضور وتم تسجيل الغياب تلقائياً',
    lateAbsenceLiteralMessage: LITERAL_LATE_ABSENCE_MESSAGE,
    expectedResult: 'ABSENT',
    target,
    initialCount,
    rescanCount,
    totalAchievement: ach.totalAchievement,
    percentage: ach.percentage,
    remainingToTarget: ach.remainingToTarget,
  };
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
    distributorId: z.number().int().positive('اختيار الموزع إلزامي'),
    supervisorId: z.number().int().positive('اختيار المشرف إلزامي'),
    areaText: z.string().trim().min(2, 'إدخال المنطقة إلزامي'),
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

export function buildCopyReadyReportText(params: {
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
}): string {
  const headerLine = params.promoterName
    ? `${params.title} – المروج: ${params.promoterName}`
    : `${params.title} – فريق RINGO`;

  return [
    headerLine,
    `الفترة: ${params.dateRangeLabel}`,
    ``,
    `• المنافذ الفريدة: ${params.uniqueOutletsCount}`,
    `• عمليات المسح الأولي: ${params.initialScansCount}`,
    `• عمليات إعادة المسح: ${params.rescanVisitsCount}`,
    `• إجمالي الزيارات المعتمدة: ${params.totalVisitsCount}`,
    `• متوفر: ${params.availableUniqueOutlets} منفذ (وفق آخر حالة مسجلة)`,
    `• غير متوفر: ${params.unavailableUniqueOutlets} منفذ`,
    `• صغير: ${params.sizeSmallCount} | وسط: ${params.sizeMediumCount} | كبير: ${params.sizeLargeCount}`,
    `• التوفر عبر موزع الشركة: ${params.companyDistributorCount} | عبر جهة أخرى: ${params.otherSourceCount}`,
    ``,
    `تم إرفاق التقرير التفصيلي للمنافذ وبيانات الزيارات.`,
  ].join('\n');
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
    HALF_DAY: 'نصف يوم',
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
};
