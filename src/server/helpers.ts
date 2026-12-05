import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  attendanceCredentials,
  attendanceRecords,
  auditLogs,
  dailyTargets,
  distributors,
  notifications,
  outletDelegations,
  outlets,
  outletScanVisits,
  promoters,
  scheduleExceptions,
  supervisors,
  systemSettings,
  teams,
  users,
  workSchedules,
} from '../db/schema.ts';
import {
  computeAchievementResult,
  DEFAULT_POLICY_SETTINGS,
  evaluateAttendanceState,
  getOperationalDateAndTime,
  LITERAL_LATE_ABSENCE_MESSAGE,
} from '../shared/business-rules.ts';
import type { AttendanceEvaluation, AuthUser, SystemPolicySettings } from '../shared/types.ts';

export async function getSystemSettings(): Promise<SystemPolicySettings> {
  try {
    const rows = await db.select().from(systemSettings);
    const map = new Map<string, unknown>();
    for (const r of rows) {
      map.set(r.key, r.value);
    }
    return {
      timezone: (map.get('timezone') as string) || DEFAULT_POLICY_SETTINGS.timezone,
      halfDayThreshold:
        typeof map.get('halfDayThreshold') === 'number'
          ? (map.get('halfDayThreshold') as number)
          : DEFAULT_POLICY_SETTINGS.halfDayThreshold,
      fullDayThreshold:
        typeof map.get('fullDayThreshold') === 'number'
          ? (map.get('fullDayThreshold') as number)
          : DEFAULT_POLICY_SETTINGS.fullDayThreshold,
      allowGalleryUpload:
        typeof map.get('allowGalleryUpload') === 'boolean'
          ? (map.get('allowGalleryUpload') as boolean)
          : DEFAULT_POLICY_SETTINGS.allowGalleryUpload,
      offlineAttendancePolicy:
        (map.get('offlineAttendancePolicy') as 'PENDING_VERIFICATION' | 'BLOCK_OFFLINE') ||
        DEFAULT_POLICY_SETTINGS.offlineAttendancePolicy,
      policyVersion:
        (map.get('policyVersion') as string) || DEFAULT_POLICY_SETTINGS.policyVersion,
      competitorsList: Array.isArray(map.get('competitorsList'))
        ? (map.get('competitorsList') as string[])
        : DEFAULT_POLICY_SETTINGS.competitorsList,
      allowManualCompetitor:
        typeof map.get('allowManualCompetitor') === 'boolean'
          ? (map.get('allowManualCompetitor') as boolean)
          : DEFAULT_POLICY_SETTINGS.allowManualCompetitor,
      allowNoNotesShortcut:
        typeof map.get('allowNoNotesShortcut') === 'boolean'
          ? (map.get('allowNoNotesShortcut') as boolean)
          : DEFAULT_POLICY_SETTINGS.allowNoNotesShortcut,
    };
  } catch (error) {
    console.error('Failed to load system settings:', error);
    return { ...DEFAULT_POLICY_SETTINGS };
  }
}

export async function recordAuditLog(params: {
  actor: Pick<AuthUser, 'id' | 'fullName' | 'role'> | null;
  action: string;
  entityType: string;
  entityId: string | number;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  reason?: string | null;
  ipAddress?: string | null;
  deviceId?: string | null;
}) {
  try {
    await db.insert(auditLogs).values({
      actorUserId: params.actor?.id ?? null,
      actorName: params.actor?.fullName ?? 'النظام الآلي',
      actorRole: params.actor?.role ?? 'SYSTEM',
      action: params.action,
      entityType: params.entityType,
      entityId: String(params.entityId),
      oldValues: params.oldValues ?? null,
      newValues: params.newValues ?? null,
      reason: params.reason ?? null,
      ipAddress: params.ipAddress ?? null,
      deviceId: params.deviceId ?? null,
    });
  } catch (error) {
    console.error('Failed to write audit log:', error);
  }
}

export async function createNotification(params: {
  userId: number;
  title: string;
  body: string;
  type?: 'INFO' | 'SUCCESS' | 'WARNING' | 'DANGER' | 'DELEGATION';
  entityType?: string;
  entityId?: string | number;
}) {
  try {
    await db.insert(notifications).values({
      userId: params.userId,
      title: params.title,
      body: params.body,
      type: params.type ?? 'INFO',
      entityType: params.entityType ?? null,
      entityId: params.entityId !== undefined ? String(params.entityId) : null,
    });
  } catch (error) {
    console.error('Failed to create notification:', error);
  }
}

export async function notifyAdmins(params: {
  title: string;
  body: string;
  type?: 'INFO' | 'SUCCESS' | 'WARNING' | 'DANGER' | 'DELEGATION';
  entityType?: string;
  entityId?: string | number;
}) {
  try {
    const adminUsers = await db
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(eq(users.accountStatus, 'ACTIVE'));
    const targets = adminUsers.filter(
      (u) => u.role === 'SUPER_ADMIN' || u.role === 'ADMIN' || u.role === 'SUPERVISOR',
    );
    for (const u of targets) {
      await createNotification({
        userId: u.id,
        title: params.title,
        body: params.body,
        type: params.type,
        entityType: params.entityType,
        entityId: params.entityId,
      });
    }
  } catch (error) {
    console.error('Failed to notify admins:', error);
  }
}

export async function getEffectiveScheduleAndTarget(promoterId: number, workDate: string) {
  const [promoter] = await db
    .select()
    .from(promoters)
    .where(eq(promoters.id, promoterId))
    .limit(1);

  if (!promoter) {
    throw new Error('لم يتم العثور على ملف المروج');
  }

  let schedule = null;
  if (promoter.scheduleId) {
    const [s] = await db
      .select()
      .from(workSchedules)
      .where(eq(workSchedules.id, promoter.scheduleId))
      .limit(1);
    schedule = s ?? null;
  }
  if (!schedule) {
    const [firstSched] = await db
      .select()
      .from(workSchedules)
      .where(eq(workSchedules.status, 'ACTIVE'))
      .limit(1);
    schedule = firstSched ?? {
      id: 0,
      name: 'الجدول الافتراضي',
      timezone: 'Asia/Aden',
      checkInOpenTime: '00:00',
      shiftStartTime: '08:00',
      graceMinutes: 30,
      checkOutAvailableTime: '15:00',
      checkOutCloseTime: '16:00',
      workDays: [0, 1, 2, 3, 4, 6],
      checkInMethod: 'BIOMETRIC_OR_PASSWORD',
      checkOutMethod: 'BIOMETRIC_OR_PASSWORD',
      defaultTarget: 20,
      defaultRescanTarget: 20,
      status: 'ACTIVE',
    };
  }

  // Check daily target override
  const [dailyTarget] = await db
    .select()
    .from(dailyTargets)
    .where(and(eq(dailyTargets.promoterId, promoterId), eq(dailyTargets.workDate, workDate)))
    .limit(1);

  let targetCount = dailyTarget?.targetCount ?? promoter.defaultTarget ?? schedule.defaultTarget ?? 20;
  let rescanTargetCount =
    dailyTarget?.rescanTargetCount ??
    promoter.defaultRescanTarget ??
    schedule.defaultRescanTarget ??
    20;

  // Check schedule exceptions for this promoter or team on workDate
  const exceptions = await db
    .select()
    .from(scheduleExceptions)
    .where(eq(scheduleExceptions.workDate, workDate));

  const matchingEx = exceptions.find(
    (e) => e.promoterId === promoterId || (promoter.teamId && e.teamId === promoter.teamId),
  );

  const effectiveSchedule = {
    checkInOpenTime: schedule.checkInOpenTime,
    shiftStartTime: schedule.shiftStartTime,
    graceMinutes: schedule.graceMinutes,
    checkOutAvailableTime: schedule.checkOutAvailableTime,
    checkOutCloseTime:
      schedule.checkOutCloseTime ||
      (schedule.checkOutAvailableTime === '00:00' ? '23:59' : '16:00'),
    checkInMethod: schedule.checkInMethod,
    checkOutMethod: schedule.checkOutMethod,
    name: schedule.name,
  };

  if (matchingEx?.overrideValues) {
    const ov = matchingEx.overrideValues as Record<string, unknown>;
    if (typeof ov.checkInOpenTime === 'string') effectiveSchedule.checkInOpenTime = ov.checkInOpenTime;
    if (typeof ov.shiftStartTime === 'string') effectiveSchedule.shiftStartTime = ov.shiftStartTime;
    if (typeof ov.graceMinutes === 'number') effectiveSchedule.graceMinutes = ov.graceMinutes;
    if (typeof ov.checkOutAvailableTime === 'string')
      effectiveSchedule.checkOutAvailableTime = ov.checkOutAvailableTime;
    if (typeof ov.checkOutCloseTime === 'string')
      effectiveSchedule.checkOutCloseTime = ov.checkOutCloseTime;
    if (typeof ov.targetCount === 'number') targetCount = ov.targetCount;
    if (typeof ov.rescanTargetCount === 'number') rescanTargetCount = ov.rescanTargetCount;
  }

  return {
    promoter,
    schedule: effectiveSchedule,
    targetCount,
    rescanTargetCount,
    exception: matchingEx ?? null,
  };
}

export async function recalculateAndGetTodayAttendance(promoterId: number): Promise<{
  record: typeof attendanceRecords.$inferSelect | null;
  evaluation: AttendanceEvaluation;
  schedule: {
    name: string;
    checkInOpenTime: string;
    shiftStartTime: string;
    graceMinutes: number;
    checkOutAvailableTime: string;
    checkOutCloseTime: string;
    checkInMethod: string;
    checkOutMethod: string;
  };
}> {
  const settings = await getSystemSettings();
  const { workDate, timeStr } = getOperationalDateAndTime(settings.timezone);
  const { promoter, schedule, targetCount, rescanTargetCount } = await getEffectiveScheduleAndTarget(
    promoterId,
    workDate,
  );

  // Count approved visits performed by this promoter on workDate
  const visitsToday = await db
    .select({
      scanType: outletScanVisits.scanType,
      approvalStatus: outletScanVisits.approvalStatus,
    })
    .from(outletScanVisits)
    .where(
      and(
        eq(outletScanVisits.performedByPromoterId, promoterId),
        eq(outletScanVisits.workDate, workDate),
        eq(outletScanVisits.approvalStatus, 'APPROVED'),
      ),
    );

  const initialCount = visitsToday.filter((v) => v.scanType === 'INITIAL').length;
  const rescanCount = visitsToday.filter((v) => v.scanType === 'RESCAN').length;

  let [record] = await db
    .select()
    .from(attendanceRecords)
    .where(
      and(
        eq(attendanceRecords.promoterId, promoterId),
        eq(attendanceRecords.workDate, workDate),
      ),
    )
    .limit(1);

  const effectiveTarget = record?.targetSnapshot ?? targetCount;
  const effectiveRescanTarget = record?.rescanTargetSnapshot ?? rescanTargetCount;

  const evalBefore = evaluateAttendanceState({
    workDate,
    nowTimeStr: timeStr,
    schedule,
    record: record ?? null,
    target: effectiveTarget,
    rescanTarget: effectiveRescanTarget,
    initialCount,
    rescanCount,
    halfDayThreshold: settings.halfDayThreshold,
    fullDayThreshold: settings.fullDayThreshold,
  });

  // Auto-record absence if past grace window and no record exists yet
  if (evalBefore.windowState === 'MISSED_GRACE' && !record) {
    const [inserted] = await db
      .insert(attendanceRecords)
      .values({
        promoterId,
        workDate,
        checkInStatus: 'ABSENT_AUTO',
        attendanceResult: 'ABSENT',
        targetSnapshot: effectiveTarget,
        rescanTargetSnapshot: effectiveRescanTarget,
        initialCountSnapshot: initialCount,
        rescanCountSnapshot: rescanCount,
        achievementCount: evalBefore.totalAchievement,
        achievementPercentage: Math.round(evalBefore.percentage),
        adminNote: LITERAL_LATE_ABSENCE_MESSAGE,
      })
      .onConflictDoNothing()
      .returning();

    if (inserted) {
      record = inserted;
      await createNotification({
        userId: promoter.userId,
        title: 'تم تسجيل الغياب التلقائي',
        body: LITERAL_LATE_ABSENCE_MESSAGE,
        type: 'DANGER',
        entityType: 'attendance',
        entityId: inserted.id,
      });
      await notifyAdmins({
        title: `غياب تلقائي: ${promoter.fullName}`,
        body: `تأخر المروج ${promoter.fullName} عن مهلة الحضور ليوم ${workDate} وتم تسجيله غياباً آلياً.`,
        type: 'DANGER',
        entityType: 'attendance',
        entityId: inserted.id,
      });
    } else {
      const [refetched] = await db
        .select()
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.promoterId, promoterId),
            eq(attendanceRecords.workDate, workDate),
          ),
        )
        .limit(1);
      record = refetched;
    }
  } else if (record) {
    // Sync achievement counters on existing attendance record
    const ach = computeAchievementResult(
      initialCount,
      rescanCount,
      record.targetSnapshot,
      settings.halfDayThreshold,
      settings.fullDayThreshold,
      record.rescanTargetSnapshot ?? effectiveRescanTarget,
      (record.dailyTaskMode === 'INITIAL' || record.dailyTaskMode === 'RESCAN'
        ? record.dailyTaskMode
        : null),
    );
    const shouldUpdateResult =
      record.checkOutAt &&
      record.attendanceResult !== 'EXCUSED_LEAVE' &&
      record.attendanceResult !== 'FIELD_MISSION';

    const shouldAutoAbsentBelowHalf =
      !record.checkOutAt &&
      Boolean(record.checkInAt) &&
      record.attendanceResult === 'PENDING' &&
      evalBefore.windowState === 'CHECKOUT_CLOSED' &&
      !ach.meetsCheckoutMinimum;

    const nextResult = shouldUpdateResult
      ? ach.result
      : shouldAutoAbsentBelowHalf
        ? 'ABSENT'
        : record.attendanceResult;

    const autoAbsentNote = shouldAutoAbsentBelowHalf
      ? `غياب تلقائي: لم يبلغ ${settings.halfDayThreshold}% من عدد المنافذ المطلوب (${Math.round(ach.percentage)}%) حتى إغلاق بصمة المغادرة (${schedule.checkOutCloseTime}).`
      : record.adminNote;

    const [updated] = await db
      .update(attendanceRecords)
      .set({
        initialCountSnapshot: initialCount,
        rescanCountSnapshot: rescanCount,
        achievementCount: ach.totalAchievement,
        achievementPercentage: Math.round(ach.percentage),
        attendanceResult: nextResult,
        adminNote: autoAbsentNote,
        updatedAt: new Date(),
      })
      .where(eq(attendanceRecords.id, record.id))
      .returning();
    if (updated) record = updated;

    if (shouldAutoAbsentBelowHalf && updated) {
      await createNotification({
        userId: promoter.userId,
        title: 'تم تسجيلك غياب لعدم بلوغ 50% من المنافذ',
        body: `أُغلقت بصمة المغادرة الساعة ${schedule.checkOutCloseTime} ولم تبلغ نسبة ${settings.halfDayThreshold}% من المنافذ المطلوبة (إنجازك ${Math.round(ach.percentage)}%) فتم تسجيل اليوم غياباً.`,
        type: 'DANGER',
        entityType: 'attendance',
        entityId: updated.id,
      });
      await notifyAdmins({
        title: `غياب تلقائي (أقل من 50%): ${promoter.fullName}`,
        body: `أُغلقت بصمة المغادرة للمروج ${promoter.fullName} بنسبة إنجاز ${Math.round(ach.percentage)}% (أقل من ${settings.halfDayThreshold}%) وتم تسجيله غياباً تلقائياً.`,
        type: 'DANGER',
        entityType: 'attendance',
        entityId: updated.id,
      });
    }
  }

  const evaluation = evaluateAttendanceState({
    workDate,
    nowTimeStr: timeStr,
    schedule,
    record: record ?? null,
    target: record?.targetSnapshot ?? targetCount,
    rescanTarget: record?.rescanTargetSnapshot ?? rescanTargetCount,
    initialCount,
    rescanCount,
    halfDayThreshold: settings.halfDayThreshold,
    fullDayThreshold: settings.fullDayThreshold,
  });

  return { record: record ?? null, evaluation, schedule };
}

export async function ensureBaseReferenceData() {
  try {
    const existingTeams = await db.select().from(teams).limit(1);
    if (existingTeams.length > 0) return;

    // Seed initial operational reference data (Sana'a, Yemen)
    const [teamCentral, teamNorth, teamSouth] = await db
      .insert(teams)
      .values([
        { name: 'فريق حدة والستين الميداني', areaName: 'صنعاء — حدة والستين', status: 'ACTIVE' },
        { name: 'فريق التحرير والسبعين الميداني', areaName: 'صنعاء — التحرير والسبعين', status: 'ACTIVE' },
        { name: 'فريق شعوب والروضة الميداني', areaName: 'صنعاء — شعوب والروضة', status: 'ACTIVE' },
      ])
      .returning();

    const [sup1, sup2, sup3] = await db
      .insert(supervisors)
      .values([
        { name: 'م. خالد الحميري', phone: '777100201', teamId: teamCentral.id, status: 'ACTIVE' },
        { name: 'أ. سامي الأهدل', phone: '777100202', teamId: teamNorth.id, status: 'ACTIVE' },
        { name: 'أ. فهد الصنعاني', phone: '777100203', teamId: teamSouth.id, status: 'ACTIVE' },
      ])
      .returning();

    await db.insert(distributors).values([
      {
        name: 'موزع شركة RINGO — قطاع حدة والستين',
        phone: '777220301',
        areaName: 'صنعاء — حدة والستين',
        supervisorId: sup1.id,
        status: 'ACTIVE',
      },
      {
        name: 'شركة الرواد للتوزيع — صنعاء',
        phone: '777220302',
        areaName: 'صنعاء — التحرير والسبعين',
        supervisorId: sup2.id,
        status: 'ACTIVE',
      },
      {
        name: 'مؤسسة أمانة العاصمة للتوريد والتوزيع',
        phone: '777220303',
        areaName: 'صنعاء — شعوب والروضة',
        supervisorId: sup3.id,
        status: 'ACTIVE',
      },
    ]);

    await db.insert(workSchedules).values([
      {
        name: 'الدوام الميداني المرن (تجريبي مفتوح)',
        timezone: 'Asia/Aden',
        checkInOpenTime: '00:00',
        shiftStartTime: '23:00',
        graceMinutes: 55,
        checkOutAvailableTime: '00:00',
        checkOutCloseTime: '23:59',
        workDays: [0, 1, 2, 3, 4, 5, 6],
        checkInMethod: 'BIOMETRIC_OR_PASSWORD',
        checkOutMethod: 'BIOMETRIC_OR_PASSWORD',
        defaultTarget: 20,
        defaultRescanTarget: 20,
        status: 'ACTIVE',
      },
      {
        name: 'الدوام الصباحي القياسي (08:00 - 15:00)',
        timezone: 'Asia/Aden',
        checkInOpenTime: '07:30',
        shiftStartTime: '08:00',
        graceMinutes: 30,
        checkOutAvailableTime: '15:00',
        checkOutCloseTime: '16:00',
        workDays: [0, 1, 2, 3, 4, 6],
        checkInMethod: 'BIOMETRIC_OR_PASSWORD',
        checkOutMethod: 'BIOMETRIC_OR_PASSWORD',
        defaultTarget: 20,
        defaultRescanTarget: 20,
        status: 'ACTIVE',
      },
    ]);

    // Seed default system settings
    const defaults: Array<[string, unknown]> = Object.entries(DEFAULT_POLICY_SETTINGS);
    for (const [key, value] of defaults) {
      await db
        .insert(systemSettings)
        .values({ key, value })
        .onConflictDoNothing();
    }
  } catch (error) {
    console.error('Failed to ensure base reference data:', error);
  }
}

export async function expireOutdatedDelegations() {
  try {
    const now = new Date();
    await db
      .update(outletDelegations)
      .set({ status: 'EXPIRED' })
      .where(
        and(
          eq(outletDelegations.status, 'ACTIVE'),
          lte(outletDelegations.validUntil, now),
        ),
      );
    await db
      .update(outletDelegations)
      .set({ status: 'ACTIVE' })
      .where(
        and(
          eq(outletDelegations.status, 'SCHEDULED'),
          lte(outletDelegations.validFrom, now),
          gte(outletDelegations.validUntil, now),
        ),
      );
  } catch (error) {
    console.error('Failed to expire delegations:', error);
  }
}

export {
  attendanceCredentials,
  attendanceRecords,
  auditLogs,
  dailyTargets,
  distributors,
  notifications,
  outletDelegations,
  outlets,
  outletScanVisits,
  promoters,
  scheduleExceptions,
  supervisors,
  systemSettings,
  teams,
  users,
  workSchedules,
  desc,
};
