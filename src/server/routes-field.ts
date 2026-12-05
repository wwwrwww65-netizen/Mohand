import { Router } from 'express';
import { and, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  attendanceCredentials,
  attendanceRecords,
  distributors,
  outletDelegations,
  outlets,
  outletScanVisits,
  promoters,
  supervisors,
  visitPhotos,
} from '../db/schema.ts';
import { generateShortCode, hashPassword, verifyPassword } from '../lib/security.ts';
import {
  requireAuth,
  requirePermission,
  requireRoles,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  buildCopyReadyReportText,
  computeAchievementResult,
  generateReportInsights,
  getOperationalDateAndTime,
  LITERAL_LATE_ABSENCE_MESSAGE,
  parseGoogleMapsUrl,
  scanSubmissionSchema,
  timeToMinutes,
} from '../shared/business-rules.ts';
import {
  createNotification,
  expireOutdatedDelegations,
  getSystemSettings,
  notifyAdmins,
  recalculateAndGetTodayAttendance,
  recordAuditLog,
} from './helpers.ts';

export const fieldRouter = Router();

const MAX_ATTENDANCE_FAILS = 5;
const ATT_LOCK_MS = 10 * 60 * 1000;

async function verifyAttendanceMethod(
  promoterId: number,
  method: string,
  attendancePassword?: string,
  systemBiometricCode?: string,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (method === 'SYSTEM_BIOMETRIC') {
    const [cred] = await db
      .select()
      .from(attendanceCredentials)
      .where(eq(attendanceCredentials.promoterId, promoterId))
      .limit(1);
    if (!cred?.systemBiometricCodeHash) {
      return {
        ok: false,
        status: 400,
        error: 'لم تقم بإنشاء بصمة حضور مسجلة في النظام بعد — يمكنك إنشاؤها من إعدادات حسابك',
      };
    }
    if (cred.lockedUntil && cred.lockedUntil.getTime() > Date.now()) {
      const mins = Math.ceil((cred.lockedUntil.getTime() - Date.now()) / 60000);
      return {
        ok: false,
        status: 429,
        error: `تم قفل محاولات التحقق مؤقتاً لمدة ${mins} دقيقة`,
      };
    }
    if (!systemBiometricCode || !verifyPassword(systemBiometricCode, cred.systemBiometricCodeHash)) {
      const fails = cred.failedAttempts + 1;
      const shouldLock = fails >= MAX_ATTENDANCE_FAILS;
      await db
        .update(attendanceCredentials)
        .set({
          failedAttempts: shouldLock ? 0 : fails,
          lockedUntil: shouldLock ? new Date(Date.now() + ATT_LOCK_MS) : null,
        })
        .where(eq(attendanceCredentials.id, cred.id));
      return { ok: false, status: 401, error: 'رمز تأكيد بصمة الحضور المسجلة في النظام غير صحيح' };
    }
    if (cred.failedAttempts > 0) {
      await db
        .update(attendanceCredentials)
        .set({ failedAttempts: 0, lockedUntil: null })
        .where(eq(attendanceCredentials.id, cred.id));
    }
    return { ok: true };
  }
  if (method === 'BIOMETRIC') {
    return { ok: true };
  }
  if (method === 'ATTENDANCE_PASSWORD') {
    const [cred] = await db
      .select()
      .from(attendanceCredentials)
      .where(eq(attendanceCredentials.promoterId, promoterId))
      .limit(1);
    if (!cred) {
      return {
        ok: false,
        status: 400,
        error: 'لم يتم تعيين كلمة مرور حضور لهذا الحساب، يرجى مراجعة الإدارة',
      };
    }
    if (cred.lockedUntil && cred.lockedUntil.getTime() > Date.now()) {
      const mins = Math.ceil((cred.lockedUntil.getTime() - Date.now()) / 60000);
      return {
        ok: false,
        status: 429,
        error: `تم قفل محاولات كلمة مرور الحضور مؤقتاً لمدة ${mins} دقيقة`,
      };
    }
    if (!attendancePassword || !verifyPassword(attendancePassword, cred.attendancePasswordHash)) {
      const fails = cred.failedAttempts + 1;
      const shouldLock = fails >= MAX_ATTENDANCE_FAILS;
      await db
        .update(attendanceCredentials)
        .set({
          failedAttempts: shouldLock ? 0 : fails,
          lockedUntil: shouldLock ? new Date(Date.now() + ATT_LOCK_MS) : null,
        })
        .where(eq(attendanceCredentials.id, cred.id));
      return { ok: false, status: 401, error: 'كلمة مرور الحضور غير صحيحة' };
    }
    if (cred.failedAttempts > 0) {
      await db
        .update(attendanceCredentials)
        .set({ failedAttempts: 0, lockedUntil: null })
        .where(eq(attendanceCredentials.id, cred.id));
    }
    return { ok: true };
  }
  return { ok: false, status: 400, error: 'وسيلة تأكيد الحضور غير معتمدة' };
}

// ======================== SYSTEM ATTENDANCE BIOMETRIC (ACCOUNT-BOUND, PHONE-INDEPENDENT) ========================
fieldRouter.get('/attendance/system-biometric', requireAuth, async (req: AuthRequest, res) => {
  try {
    const promoterId = req.authUser!.promoterId;
    if (!promoterId) {
      return res.status(403).json({ error: 'هذه الخدمة مخصصة لحسابات المروجين فقط' });
    }
    const [cred] = await db
      .select()
      .from(attendanceCredentials)
      .where(eq(attendanceCredentials.promoterId, promoterId))
      .limit(1);
    return res.json({
      registered: Boolean(cred?.systemBiometricCodeHash),
      label: cred?.systemBiometricLabel ?? null,
      registeredAt: cred?.systemBiometricRegisteredAt
        ? cred.systemBiometricRegisteredAt.toISOString()
        : null,
    });
  } catch (error) {
    console.error('Get system biometric status error:', error);
    return res.status(500).json({ error: 'تعذر فحص حالة بصمة الحضور المسجلة في النظام' });
  }
});

fieldRouter.post('/attendance/system-biometric', requireAuth, async (req: AuthRequest, res) => {
  try {
    const promoterId = req.authUser!.promoterId;
    if (!promoterId) {
      return res.status(403).json({ error: 'هذه الخدمة مخصصة لحسابات المروجين فقط' });
    }
    const biometricCode = String(req.body.biometricCode || '').trim();
    const label = String(req.body.label || 'بصمة الحضور السحابية بالنظام').trim();
    if (biometricCode.length < 4 || biometricCode.length > 32) {
      return res.status(400).json({
        error: 'رمز تأكيد بصمة الحضور في النظام يجب أن يتكون من 4 إلى 32 حرفاً أو رقماً',
      });
    }

    const now = new Date();
    const codeHash = hashPassword(biometricCode);
    const [existing] = await db
      .select()
      .from(attendanceCredentials)
      .where(eq(attendanceCredentials.promoterId, promoterId))
      .limit(1);

    if (existing) {
      await db
        .update(attendanceCredentials)
        .set({
          systemBiometricCodeHash: codeHash,
          systemBiometricLabel: label,
          systemBiometricRegisteredAt: now,
          failedAttempts: 0,
          lockedUntil: null,
          updatedAt: now,
        })
        .where(eq(attendanceCredentials.id, existing.id));
    } else {
      await db.insert(attendanceCredentials).values({
        promoterId,
        attendancePasswordHash: codeHash,
        systemBiometricCodeHash: codeHash,
        systemBiometricLabel: label,
        systemBiometricRegisteredAt: now,
        updatedAt: now,
      });
    }

    await recordAuditLog({
      actor: req.authUser!,
      action: 'REGISTER_SYSTEM_ATTENDANCE_BIOMETRIC',
      entityType: 'promoter',
      entityId: promoterId,
      newValues: { label, registeredAt: now.toISOString() },
      reason: 'إنشاء وتوثيق بصمة حضور مستقلة في النظام تعمل على أي هاتف',
    });

    return res.json({
      registered: true,
      label,
      registeredAt: now.toISOString(),
      message: 'تم إنشاء وتوثيق بصمة الحضور في النظام بنجاح — يمكنك استخدامها الآن من أي هاتف.',
    });
  } catch (error) {
    console.error('Register system biometric error:', error);
    return res.status(500).json({ error: 'تعذر حفظ بصمة الحضور في النظام' });
  }
});

fieldRouter.delete('/attendance/system-biometric', requireAuth, async (req: AuthRequest, res) => {
  try {
    const promoterId = req.authUser!.promoterId;
    if (!promoterId) {
      return res.status(403).json({ error: 'هذه الخدمة مخصصة لحسابات المروجين فقط' });
    }
    await db
      .update(attendanceCredentials)
      .set({
        systemBiometricCodeHash: null,
        systemBiometricLabel: null,
        systemBiometricRegisteredAt: null,
        updatedAt: new Date(),
      })
      .where(eq(attendanceCredentials.promoterId, promoterId));

    await recordAuditLog({
      actor: req.authUser!,
      action: 'REMOVE_SYSTEM_ATTENDANCE_BIOMETRIC',
      entityType: 'promoter',
      entityId: promoterId,
      reason: 'إلغاء بصمة الحضور المسجلة في النظام من الإعدادات',
    });

    return res.json({ registered: false, label: null, registeredAt: null });
  } catch (error) {
    console.error('Remove system biometric error:', error);
    return res.status(500).json({ error: 'تعذر إلغاء بصمة الحضور من النظام' });
  }
});

// ======================== PROMOTER ATTENDANCE ========================
fieldRouter.get('/attendance/me/today', requireAuth, async (req: AuthRequest, res) => {
  try {
    const promoterId = req.authUser!.promoterId;
    if (!promoterId) {
      return res.status(403).json({ error: 'هذه الخدمة مخصصة لحسابات المروجين فقط' });
    }
    const result = await recalculateAndGetTodayAttendance(promoterId);
    return res.json(result);
  } catch (error) {
    console.error('Get my attendance today error:', error);
    return res.status(500).json({ error: 'تعذر جلب حالة الدوام اليوم' });
  }
});

fieldRouter.get('/attendance/me/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    const promoterId = req.authUser!.promoterId;
    if (!promoterId) {
      return res.status(403).json({ error: 'هذه الخدمة مخصصة لحسابات المروجين فقط' });
    }
    const rows = await db
      .select()
      .from(attendanceRecords)
      .where(eq(attendanceRecords.promoterId, promoterId))
      .orderBy(desc(attendanceRecords.workDate))
      .limit(60);
    return res.json({ history: rows });
  } catch (error) {
    console.error('Get my attendance history error:', error);
    return res.status(500).json({ error: 'تعذر جلب سجل الحضور الشخصي' });
  }
});

fieldRouter.post('/attendance/check-in', requireAuth, async (req: AuthRequest, res) => {
  try {
    const promoterId = req.authUser!.promoterId;
    if (!promoterId) {
      return res.status(403).json({ error: 'تسجيل الحضور متاح للمروجين فقط' });
    }

    const { method, attendancePassword, systemBiometricCode, offlineSubmitted, deviceRecordedAt } =
      req.body;
    const verification = await verifyAttendanceMethod(
      promoterId,
      method,
      attendancePassword,
      systemBiometricCode,
    );
    if (!verification.ok) {
      return res.status(verification.status).json({ error: verification.error });
    }

    const settings = await getSystemSettings();
    const { record, evaluation, schedule } = await recalculateAndGetTodayAttendance(promoterId);

    if (record?.checkInAt && record.checkInStatus !== 'NOT_STARTED') {
      return res.status(409).json({ error: 'تم تسجيل حضورك لهذا اليوم مسبقاً' });
    }

    // Handle offline check-in policy explicitly (Section 31.4 & 45.10)
    if (offlineSubmitted) {
      if (settings.offlineAttendancePolicy === 'BLOCK_OFFLINE') {
        return res.status(400).json({ error: 'سياسة الإدارة لا تسمح بتسجيل الحضور دون اتصال' });
      }
      const [saved] = await db
        .insert(attendanceRecords)
        .values({
          promoterId,
          workDate: evaluation.workDate,
          checkInAt: new Date(),
          checkInMethod: method,
          checkInStatus: 'PENDING_VERIFICATION',
          attendanceResult: 'PENDING',
          targetSnapshot: evaluation.initialTarget,
          rescanTargetSnapshot: evaluation.rescanTarget,
          initialCountSnapshot: evaluation.initialCount,
          rescanCountSnapshot: evaluation.rescanCount,
          achievementCount: evaluation.totalAchievement,
          achievementPercentage: Math.round(evaluation.percentage),
          sourceDeviceId: req.deviceId || 'field-device',
          offlineSubmitted: true,
          deviceRecordedAt: deviceRecordedAt ? new Date(deviceRecordedAt) : new Date(),
        })
        .onConflictDoNothing()
        .returning();

      await notifyAdmins({
        title: `حضور أوفلاين بانتظار التحقق: ${req.authUser!.fullName}`,
        body: `سجل المروج ${req.authUser!.fullName} محاولة حضور دون اتصال بتاريخ ${evaluation.workDate} وتحتاج لمراجعة الإدارة.`,
        type: 'WARNING',
        entityType: 'attendance',
        entityId: saved?.id ?? promoterId,
      });

      const refreshed = await recalculateAndGetTodayAttendance(promoterId);
      return res.status(201).json({
        ...refreshed,
        message: 'تم تسجيل محاولة الحضور دون اتصال بحالة «بانتظار التحقق من الإدارة»',
      });
    }

    // Server-authoritative window verification
    if (!evaluation.canCheckIn) {
      return res.status(400).json({
        error: evaluation.lateAbsenceLiteralMessage || evaluation.checkInBlockedReason || 'نافذة الحضور غير متاحة حالياً',
      });
    }

    const nowMin = timeToMinutes(evaluation.nowTimeStr);
    const startMin = timeToMinutes(schedule.shiftStartTime);
    const status = nowMin <= startMin ? 'ON_TIME' : 'LATE_IN_GRACE';

    const [saved] = await db
      .insert(attendanceRecords)
      .values({
        promoterId,
        workDate: evaluation.workDate,
        checkInAt: new Date(),
        checkInMethod: method,
        checkInStatus: status,
        attendanceResult: 'PENDING',
        targetSnapshot: evaluation.initialTarget,
        rescanTargetSnapshot: evaluation.rescanTarget,
        initialCountSnapshot: evaluation.initialCount,
        rescanCountSnapshot: evaluation.rescanCount,
        achievementCount: evaluation.totalAchievement,
        achievementPercentage: Math.round(evaluation.percentage),
        sourceDeviceId: req.deviceId || 'field-device',
        offlineSubmitted: false,
      })
      .returning();

    await createNotification({
      userId: req.authUser!.id,
      title: status === 'ON_TIME' ? 'تم تسجيل الحضور بنجاح' : 'تم تسجيل الحضور (متأخر ضمن المهلة)',
      body: `تم إثبات حضورك ليوم ${evaluation.workDate} الساعة ${evaluation.nowTimeStr}.`,
      type: status === 'ON_TIME' ? 'SUCCESS' : 'WARNING',
      entityType: 'attendance',
      entityId: saved.id,
    });

    await notifyAdmins({
      title:
        status === 'ON_TIME'
          ? `حضور مروج: ${req.authUser!.fullName}`
          : `حضور متأخر ضمن المهلة: ${req.authUser!.fullName}`,
      body: `سجل المروج ${req.authUser!.fullName} الحضور الساعة ${evaluation.nowTimeStr}.`,
      type: status === 'ON_TIME' ? 'INFO' : 'WARNING',
      entityType: 'attendance',
      entityId: saved.id,
    });

    const refreshed = await recalculateAndGetTodayAttendance(promoterId);
    return res.status(201).json(refreshed);
  } catch (error) {
    console.error('Check-in error:', error);
    return res.status(500).json({ error: 'تعذر إتمام تسجيل الحضور' });
  }
});

fieldRouter.post('/attendance/check-out', requireAuth, async (req: AuthRequest, res) => {
  try {
    const promoterId = req.authUser!.promoterId;
    if (!promoterId) {
      return res.status(403).json({ error: 'تسجيل المغادرة متاح للمروجين فقط' });
    }

    const { method, attendancePassword, systemBiometricCode } = req.body;
    const verification = await verifyAttendanceMethod(
      promoterId,
      method,
      attendancePassword,
      systemBiometricCode,
    );
    if (!verification.ok) {
      return res.status(verification.status).json({ error: verification.error });
    }

    const { record, evaluation } = await recalculateAndGetTodayAttendance(promoterId);
    if (!record) {
      return res.status(400).json({ error: 'لا يوجد سجل حضور لهذا اليوم' });
    }
    if (!evaluation.canCheckOut) {
      return res.status(400).json({
        error: evaluation.checkOutBlockedReason || 'لم تستوفِ شروط المغادرة بعد',
      });
    }

    const settings = await getSystemSettings();
    const calc = computeAchievementResult(
      evaluation.initialCount,
      evaluation.rescanCount,
      record.targetSnapshot,
      settings.halfDayThreshold,
      settings.fullDayThreshold,
      record.rescanTargetSnapshot ?? evaluation.rescanTarget,
      evaluation.dailyTaskMode,
    );

    await db
      .update(attendanceRecords)
      .set({
        checkOutAt: new Date(),
        checkOutMethod: method,
        attendanceResult: calc.result,
        achievementCount: calc.totalAchievement,
        achievementPercentage: Math.round(calc.percentage),
        updatedAt: new Date(),
      })
      .where(eq(attendanceRecords.id, record.id));

    await createNotification({
      userId: req.authUser!.id,
      title: 'تم تسجيل المغادرة بنجاح',
      body: `اكتمل دوامك ليوم ${evaluation.workDate} بنسبة إنجاز ${calc.percentage}% (${calc.result === 'FULL_DAY' ? 'دوام كامل' : 'نصف دوام (نصف راتب)'}).`,
      type: 'SUCCESS',
      entityType: 'attendance',
      entityId: record.id,
    });

    const refreshed = await recalculateAndGetTodayAttendance(promoterId);
    return res.json(refreshed);
  } catch (error) {
    console.error('Check-out error:', error);
    return res.status(500).json({ error: 'تعذر إتمام تسجيل المغادرة' });
  }
});

// Exclusive daily task selection (INITIAL or RESCAN) — editable ONLY before any outlet is scanned
fieldRouter.post('/attendance/task-mode', requireAuth, async (req: AuthRequest, res) => {
  try {
    const promoterId = req.authUser!.promoterId;
    if (!promoterId) {
      return res.status(403).json({ error: 'تحديد المهمة اليومية متاح للمروجين فقط' });
    }

    const taskMode = String(req.body.taskMode || '').trim();
    if (taskMode !== 'INITIAL' && taskMode !== 'RESCAN') {
      return res.status(400).json({ error: 'يرجى اختيار مهمة صالحة: المسح الأولي أو إعادة المسح' });
    }

    const { record, evaluation } = await recalculateAndGetTodayAttendance(promoterId);
    if (!record || !record.checkInAt || record.checkInStatus === 'NOT_STARTED') {
      return res.status(400).json({ error: 'يجب تسجيل بصمة الحضور أولاً قبل تحديد المهمة اليومية' });
    }
    if (record.checkOutAt || record.attendanceResult !== 'PENDING') {
      return res.status(400).json({ error: 'لا يمكن تعديل المهمة اليومية بعد انتهاء الدوام أو اعتماد حالة اليوم' });
    }
    if (evaluation.initialCount > 0 || evaluation.rescanCount > 0) {
      return res.status(400).json({
        error: 'لا يمكن تعديل المهمة اليومية إطلاقاً بعد إضافة أو مسح أي منفذ في هذا اليوم',
      });
    }

    await db
      .update(attendanceRecords)
      .set({
        dailyTaskMode: taskMode,
        updatedAt: new Date(),
      })
      .where(eq(attendanceRecords.id, record.id));

    await recordAuditLog({
      actor: req.authUser!,
      action: 'SET_DAILY_TASK_MODE',
      entityType: 'attendance',
      entityId: record.id,
      oldValues: { dailyTaskMode: record.dailyTaskMode ?? null },
      newValues: { dailyTaskMode: taskMode },
    });

    const refreshed = await recalculateAndGetTodayAttendance(promoterId);
    return res.json({
      ...refreshed,
      message:
        taskMode === 'INITIAL'
          ? `تم تحديد مهمتك اليومية: المسح الأولي (المطلوب ${refreshed.evaluation.target} منفذ)`
          : `تم تحديد مهمتك اليومية: إعادة المسح (المطلوب ${refreshed.evaluation.target} منفذ)`,
    });
  } catch (error) {
    console.error('Set daily task mode error:', error);
    return res.status(500).json({ error: 'تعذر حفظ المهمة اليومية' });
  }
});

// ======================== OUTLETS (RBAC-ISOLATED) ========================
fieldRouter.get('/outlets', requireAuth, async (req: AuthRequest, res) => {
  try {
    await expireOutdatedDelegations();
    const user = req.authUser!;
    const search = String(req.query.search || '').trim().toLowerCase();
    const areaFilter = String(req.query.area || '').trim().toLowerCase();
    const availabilityFilter = String(req.query.availability || '').trim();
    const ownerFilter = req.query.ownerPromoterId ? Number(req.query.ownerPromoterId) : null;

    const [allPromoters, allDistributors, allSupervisors, activeDelegations] = await Promise.all([
      db.select().from(promoters),
      db.select().from(distributors),
      db.select().from(supervisors),
      db.select().from(outletDelegations).where(eq(outletDelegations.status, 'ACTIVE')),
    ]);

    const promoterMap = new Map(allPromoters.map((p) => [p.id, p.fullName]));
    const distMap = new Map(allDistributors.map((d) => [d.id, d.name]));
    const supMap = new Map(allSupervisors.map((s) => [s.id, s.name]));

    let outletRows: Array<typeof outlets.$inferSelect>;
    const delegatedMap = new Map<number, typeof outletDelegations.$inferSelect>();

    if (user.role === 'PROMOTER') {
      const pid = user.promoterId!;
      const myDelegations = activeDelegations.filter((d) => d.assignedPromoterId === pid);
      for (const d of myDelegations) delegatedMap.set(d.outletId, d);

      const delegatedOutletIds = myDelegations.map((d) => d.outletId);
      const owned = await db
        .select()
        .from(outlets)
        .where(eq(outlets.ownerPromoterId, pid))
        .orderBy(desc(outlets.updatedAt));

      let delegatedOutlets: Array<typeof outlets.$inferSelect> = [];
      if (delegatedOutletIds.length > 0) {
        delegatedOutlets = await db
          .select()
          .from(outlets)
          .where(inArray(outlets.id, delegatedOutletIds));
      }

      const combinedMap = new Map<number, typeof outlets.$inferSelect>();
      for (const o of owned) combinedMap.set(o.id, o);
      for (const o of delegatedOutlets) combinedMap.set(o.id, o);
      outletRows = Array.from(combinedMap.values());
    } else {
      outletRows = await db.select().from(outlets).orderBy(desc(outlets.updatedAt));
    }

    const allRescanRows = await db
      .select({ outletId: outletScanVisits.outletId, approvalStatus: outletScanVisits.approvalStatus })
      .from(outletScanVisits)
      .where(eq(outletScanVisits.scanType, 'RESCAN'));
    const rescanCountMap = new Map<number, number>();
    for (const r of allRescanRows) {
      if (r.approvalStatus !== 'VOIDED') {
        rescanCountMap.set(r.outletId, (rescanCountMap.get(r.outletId) || 0) + 1);
      }
    }

    let enriched = outletRows.map((o) => {
      const del = delegatedMap.get(o.id);
      const isOwnedByMe = user.role === 'PROMOTER' ? o.ownerPromoterId === user.promoterId : false;
      const isDelegatedToMe = user.role === 'PROMOTER' ? Boolean(del) && !isOwnedByMe : false;
      return {
        ...o,
        ownerPromoterName: promoterMap.get(o.ownerPromoterId) || '—',
        lastScannedByName: o.lastScannedByPromoterId
          ? promoterMap.get(o.lastScannedByPromoterId) || '—'
          : '—',
        distributorName:
          o.currentDistributorName ||
          (o.currentDistributorId ? distMap.get(o.currentDistributorId) || '—' : '—'),
        supervisorName:
          o.currentSupervisorName ||
          (o.currentSupervisorId ? supMap.get(o.currentSupervisorId) || '—' : '—'),
        rescanCount: rescanCountMap.get(o.id) || 0,
        isOwnedByMe,
        isDelegatedToMe,
        activeDelegation: del
          ? {
              id: del.id,
              delegationCode: del.delegationCode,
              reason: del.reason,
              validUntil: del.validUntil,
            }
          : null,
      };
    });

    if (search) {
      enriched = enriched.filter(
        (o) =>
          o.currentName.toLowerCase().includes(search) ||
          o.currentOwnerName.toLowerCase().includes(search) ||
          o.currentOwnerPhone.toLowerCase().includes(search) ||
          o.outletCode.toLowerCase().includes(search),
      );
    }
    if (areaFilter) {
      enriched = enriched.filter((o) => o.currentAreaText.toLowerCase().includes(areaFilter));
    }
    if (availabilityFilter) {
      enriched = enriched.filter((o) => o.currentAvailabilityStatus === availabilityFilter);
    }
    if (ownerFilter && user.role !== 'PROMOTER') {
      enriched = enriched.filter((o) => o.ownerPromoterId === ownerFilter);
    }

    return res.json({ outlets: enriched });
  } catch (error) {
    console.error('List outlets error:', error);
    return res.status(500).json({ error: 'تعذر جلب قائمة المنافذ' });
  }
});

// Single Outlet Detail + Full Immutable Visit History
fieldRouter.get('/outlets/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    await expireOutdatedDelegations();
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'معرف منفذ غير صالح' });

    const [outlet] = await db.select().from(outlets).where(eq(outlets.id, id)).limit(1);
    if (!outlet) return res.status(404).json({ error: 'المنفذ غير موجود' });

    // Server-side ownership & delegation authorization check!
    const user = req.authUser!;
    let activeDelegation = null;
    if (user.role === 'PROMOTER') {
      const pid = user.promoterId!;
      const isOwner = outlet.ownerPromoterId === pid;
      const [del] = await db
        .select()
        .from(outletDelegations)
        .where(
          and(
            eq(outletDelegations.outletId, outlet.id),
            eq(outletDelegations.assignedPromoterId, pid),
            eq(outletDelegations.status, 'ACTIVE'),
          ),
        )
        .limit(1);
      activeDelegation = del ?? null;
      if (!isOwner && !activeDelegation) {
        return res.status(403).json({
          error: 'لا تملك صلاحية عرض أو إعادة مسح هذا المنفذ (مملوك لمروج آخر دون تكليف إداري نشط)',
        });
      }
    }

    const [visits, delegations, allPromoters, allDist, allSup] = await Promise.all([
      db
        .select()
        .from(outletScanVisits)
        .where(eq(outletScanVisits.outletId, outlet.id))
        .orderBy(desc(outletScanVisits.createdAt)),
      db
        .select()
        .from(outletDelegations)
        .where(eq(outletDelegations.outletId, outlet.id))
        .orderBy(desc(outletDelegations.createdAt)),
      db.select().from(promoters),
      db.select().from(distributors),
      db.select().from(supervisors),
    ]);

    const pMap = new Map(allPromoters.map((p) => [p.id, p.fullName]));
    const dMap = new Map(allDist.map((d) => [d.id, d.name]));
    const sMap = new Map(allSup.map((s) => [s.id, s.name]));

    const rescanCount = visits.filter(
      (v) => v.scanType === 'RESCAN' && v.approvalStatus !== 'VOIDED',
    ).length;

    return res.json({
      outlet: {
        ...outlet,
        ownerPromoterName: pMap.get(outlet.ownerPromoterId) || '—',
        distributorName:
          outlet.currentDistributorName ||
          (outlet.currentDistributorId ? dMap.get(outlet.currentDistributorId) || '—' : '—'),
        supervisorName:
          outlet.currentSupervisorName ||
          (outlet.currentSupervisorId ? sMap.get(outlet.currentSupervisorId) || '—' : '—'),
        rescanCount,
        activeDelegation,
      },
      history: visits.map((v) => ({
        ...v,
        performedByName: pMap.get(v.performedByPromoterId) || '—',
        originalOwnerName: pMap.get(v.originalOwnerPromoterId) || '—',
        distributorName:
          v.distributorNameText || (v.distributorId ? dMap.get(v.distributorId) || '—' : '—'),
        supervisorName:
          v.supervisorNameText || (v.supervisorId ? sMap.get(v.supervisorId) || '—' : '—'),
      })),
      delegations: delegations.map((d) => ({
        ...d,
        ownerPromoterName: pMap.get(d.ownerPromoterId) || '—',
        assignedPromoterName: pMap.get(d.assignedPromoterId) || '—',
      })),
    });
  } catch (error) {
    console.error('Outlet details error:', error);
    return res.status(500).json({ error: 'تعذر جلب تفاصيل المنفذ وتاريخه' });
  }
});

// Admin-only direct outlet metadata edit (NEVER alters past visit snapshots, requires reason + audit log)
fieldRouter.patch(
  '/outlets/:id',
  requireAuth,
  requirePermission('outlets:edit'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const reason = String(req.body.reason || '').trim();
      if (reason.length < 3) {
        return res.status(400).json({ error: 'سبب التعديل الإداري مطلوب لتوثيق سجل التغييرات' });
      }
      const [existing] = await db.select().from(outlets).where(eq(outlets.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'المنفذ غير موجود' });

      const [updated] = await db
        .update(outlets)
        .set({
          currentName: req.body.currentName ?? existing.currentName,
          currentOwnerName: req.body.currentOwnerName ?? existing.currentOwnerName,
          currentOwnerPhone: req.body.currentOwnerPhone ?? existing.currentOwnerPhone,
          currentAreaText: req.body.currentAreaText ?? existing.currentAreaText,
          updatedAt: new Date(),
        })
        .where(eq(outlets.id, id))
        .returning();

      await recordAuditLog({
        actor: req.authUser!,
        action: 'ADMIN_EDIT_OUTLET',
        entityType: 'outlet',
        entityId: id,
        oldValues: {
          currentName: existing.currentName,
          currentOwnerName: existing.currentOwnerName,
          currentOwnerPhone: existing.currentOwnerPhone,
          currentAreaText: existing.currentAreaText,
        },
        newValues: {
          currentName: updated.currentName,
          currentOwnerName: updated.currentOwnerName,
          currentOwnerPhone: updated.currentOwnerPhone,
          currentAreaText: updated.currentAreaText,
        },
        reason,
      });

      return res.json({ outlet: updated });
    } catch (error) {
      console.error('Admin edit outlet error:', error);
      return res.status(500).json({ error: 'تعذر تعديل بيانات المنفذ' });
    }
  },
);

// ======================== INITIAL SCAN (TRANSACTIONAL + IDEMPOTENT) ========================
fieldRouter.post('/scans/initial', requireAuth, async (req: AuthRequest, res) => {
  try {
    const promoterId = req.authUser!.promoterId;
    if (!promoterId) {
      return res.status(403).json({ error: 'تنفيذ المسح الميداني متاح لحسابات المروجين فقط' });
    }

    const parsed = scanSubmissionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'يرجى استكمال جميع الحقول الإلزامية بشكل صحيح',
      });
    }
    const data = parsed.data;

    // Idempotency check (prevent duplicate outlets on double-tap or offline retry)
    const [existingVisit] = await db
      .select()
      .from(outletScanVisits)
      .where(eq(outletScanVisits.idempotencyKey, data.idempotencyKey))
      .limit(1);
    if (existingVisit) {
      return res.status(200).json({
        visit: existingVisit,
        duplicatePrevented: true,
        message: 'تم اعتماد هذه العملية مسبقاً (تم منع التكرار)',
      });
    }

    const settings = await getSystemSettings();
    const { workDate } = getOperationalDateAndTime(settings.timezone);

    // Enforce exclusive daily task selection (Initial Scan vs Rescan cannot be mixed in the same day)
    const todayAtt = await recalculateAndGetTodayAttendance(promoterId);
    if (!data.offlineSubmitted) {
      if (!todayAtt.record?.checkInAt || todayAtt.record.checkInStatus === 'NOT_STARTED') {
        return res.status(400).json({
          error: 'يرجى تسجيل بصمة الحضور وتحديد المهمة اليومية أولاً قبل إضافة أي منفذ',
        });
      }
      if (!todayAtt.evaluation.dailyTaskMode) {
        return res.status(400).json({
          error: 'يجب تحديد المهمة اليومية أولاً (المسح الأولي أو إعادة المسح) بعد تسجيل الحضور',
        });
      }
    }
    if (todayAtt.evaluation.dailyTaskMode === 'RESCAN') {
      return res.status(403).json({
        error: 'مهمتك اليومية المحددة هي «إعادة المسح» فقط — لا يمكن تنفيذ «المسح الأولي» في نفس اليوم',
      });
    }

    // Resolve manual Distributor & Supervisor names (and link IDs if matching existing records)
    const [allDist, allSup, [promoter]] = await Promise.all([
      db.select().from(distributors),
      db.select().from(supervisors),
      db.select().from(promoters).where(eq(promoters.id, promoterId)).limit(1),
    ]);

    if (!promoter) {
      return res.status(400).json({ error: 'لم يتم العثور على ملف المروج' });
    }

    const matchedDist = data.distributorId
      ? allDist.find((d) => d.id === data.distributorId)
      : allDist.find((d) => d.name.trim().toLowerCase() === (data.distributorName || '').trim().toLowerCase());
    const matchedSup = data.supervisorId
      ? allSup.find((s) => s.id === data.supervisorId)
      : allSup.find((s) => s.name.trim().toLowerCase() === (data.supervisorName || '').trim().toLowerCase());

    const resolvedDistId = matchedDist?.id ?? null;
    const resolvedSupId = matchedSup?.id ?? null;
    const resolvedDistName = (data.distributorName || matchedDist?.name || '').trim();
    const resolvedSupName = (data.supervisorName || matchedSup?.name || '').trim();

    if (!resolvedDistName || !resolvedSupName) {
      return res.status(400).json({ error: 'كتابة اسم الموزع واسم المشرف إلزامية' });
    }

    const parsedMaps = parseGoogleMapsUrl(data.googleMapsUrl);
    if (!parsedMaps.valid) {
      return res.status(400).json({ error: 'يرجى لصق رابط موقع صحيح من خرائط جوجل (Google Maps)' });
    }

    const outletCode = generateShortCode('OUT');
    const visitCode = generateShortCode('INI');

    const result = await db.transaction(async (tx) => {
      // 1. Store photo privately ONLY if provided (optional)
      let photoId: number | null = null;
      if (data.photoBase64 && data.photoBase64.length > 30) {
        const mimeMatch = data.photoBase64.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
        const mimeType = mimeMatch?.[1] || 'image/jpeg';
        const [photo] = await tx
          .insert(visitPhotos)
          .values({
            uuid: `${data.uuid}-img`,
            mimeType,
            dataBase64: data.photoBase64,
            sizeBytes: Buffer.byteLength(data.photoBase64, 'utf8'),
            uploadedByUserId: req.authUser!.id,
          })
          .returning({ id: visitPhotos.id });
        photoId = photo.id;
      }

      const rawLat =
        data.latitude !== undefined && data.latitude !== null && String(data.latitude).trim() !== ''
          ? String(data.latitude).trim()
          : parsedMaps.lat !== null
            ? String(parsedMaps.lat)
            : null;
      const rawLng =
        data.longitude !== undefined && data.longitude !== null && String(data.longitude).trim() !== ''
          ? String(data.longitude).trim()
          : parsedMaps.lng !== null
            ? String(parsedMaps.lng)
            : null;
      const googleMapsUrl =
        parsedMaps.normalizedUrl || (rawLat && rawLng ? `https://www.google.com/maps?q=${rawLat},${rawLng}` : null);

      // 2. Create Outlet permanently owned by creating promoter
      const [newOutlet] = await tx
        .insert(outlets)
        .values({
          outletCode,
          ownerPromoterId: promoterId,
          currentName: data.outletName,
          currentOwnerName: data.ownerName,
          currentOwnerPhone: data.ownerPhone,
          currentDistributorId: resolvedDistId,
          currentSupervisorId: resolvedSupId,
          currentDistributorName: resolvedDistName,
          currentSupervisorName: resolvedSupName,
          currentAreaText: data.areaText,
          currentAvailabilityStatus: data.availabilityStatus,
          currentProductSizes: data.productSizes,
          currentAvailabilitySource: data.availabilitySource,
          currentCompetitorName: data.competitorName,
          currentNote: data.note,
          googleMapsUrl,
          latitude: rawLat,
          longitude: rawLng,
          locationCapturedAt: rawLat && rawLng ? new Date() : null,
          lastScannedAt: new Date(),
          lastScannedByPromoterId: promoterId,
        })
        .returning();

      // 3. Immutable Snapshot JSON
      const snapshotJson = {
        outletCode,
        outletName: data.outletName,
        ownerName: data.ownerName,
        ownerPhone: data.ownerPhone,
        availabilityStatus: data.availabilityStatus,
        productSizes: data.productSizes,
        availabilitySource: data.availabilitySource,
        competitorName: data.competitorName,
        distributorId: resolvedDistId,
        distributorName: resolvedDistName,
        supervisorId: resolvedSupId,
        supervisorName: resolvedSupName,
        areaText: data.areaText,
        googleMapsUrl,
        latitude: rawLat,
        longitude: rawLng,
        note: data.note,
        performedByPromoterName: promoter.fullName,
        originalOwnerPromoterName: promoter.fullName,
      };

      // 4. Create independent Initial Scan Visit record
      const [visit] = await tx
        .insert(outletScanVisits)
        .values({
          uuid: data.uuid,
          visitCode,
          outletId: newOutlet.id,
          scanType: 'INITIAL',
          performedByPromoterId: promoterId,
          originalOwnerPromoterId: promoterId,
          delegationId: null,
          workDate,
          visitedAtDevice: data.visitedAtDevice ? new Date(data.visitedAtDevice) : new Date(),
          availabilityStatus: data.availabilityStatus,
          productSizes: data.productSizes,
          availabilitySource: data.availabilitySource,
          competitorName: data.competitorName,
          distributorId: resolvedDistId,
          supervisorId: resolvedSupId,
          distributorNameText: resolvedDistName,
          supervisorNameText: resolvedSupName,
          googleMapsUrl,
          areaText: data.areaText,
          note: data.note,
          photoId,
          imageStatus: photoId ? 'UPLOADED' : 'NOT_PROVIDED',
          approvalStatus: 'APPROVED',
          snapshotJson,
          idempotencyKey: data.idempotencyKey,
          offlineSubmitted: Boolean(data.offlineSubmitted),
        })
        .returning();

      return { outlet: newOutlet, visit };
    });

    // Update promoter's today achievement & notify thresholds (50% / 100%)
    const attAfter = await recalculateAndGetTodayAttendance(promoterId);
    if (attAfter.evaluation.percentage >= 100) {
      await createNotification({
        userId: req.authUser!.id,
        title: 'تم تحقيق الهدف اليومي 100%',
        body: `أحسنت! أنجزت ${attAfter.evaluation.activeTaskCount} من ${attAfter.evaluation.target} منفذ مطلوب لليوم.`,
        type: 'SUCCESS',
      });
    } else if (
      attAfter.evaluation.percentage >= settings.halfDayThreshold &&
      attAfter.evaluation.activeTaskCount ===
        Math.ceil((attAfter.evaluation.target * settings.halfDayThreshold) / 100)
    ) {
      await createNotification({
        userId: req.authUser!.id,
        title: `بلوغ ${settings.halfDayThreshold}% من الهدف اليومي`,
        body: `أنجزت ${attAfter.evaluation.activeTaskCount} من ${attAfter.evaluation.target} منفذ (نسبة ${attAfter.evaluation.percentage}%).`,
        type: 'INFO',
      });
    }

    return res.status(201).json({
      outlet: result.outlet,
      visit: result.visit,
      attendance: attAfter.evaluation,
    });
  } catch (error) {
    console.error('Initial scan error:', error);
    return res.status(500).json({ error: 'تعذر حفظ عملية المسح الأولي' });
  }
});

// ======================== RESCAN (PRESERVES ORIGINAL OWNER + IMMUTABLE HISTORY) ========================
fieldRouter.post('/scans/rescan', requireAuth, async (req: AuthRequest, res) => {
  try {
    await expireOutdatedDelegations();
    const promoterId = req.authUser!.promoterId;
    if (!promoterId) {
      return res.status(403).json({ error: 'تنفيذ إعادة المسح متاح لحسابات المروجين فقط' });
    }

    const outletId = Number(req.body.outletId);
    if (!Number.isInteger(outletId)) {
      return res.status(400).json({ error: 'يجب تحديد المنفذ المراد إعادة مسحه' });
    }

    const parsed = scanSubmissionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'يرجى استكمال جميع الحقول الإلزامية بشكل صحيح',
      });
    }
    const data = parsed.data;

    // Idempotency check
    const [existingVisit] = await db
      .select()
      .from(outletScanVisits)
      .where(eq(outletScanVisits.idempotencyKey, data.idempotencyKey))
      .limit(1);
    if (existingVisit) {
      return res.status(200).json({
        visit: existingVisit,
        duplicatePrevented: true,
        message: 'تم اعتماد عملية إعادة المسح مسبقاً',
      });
    }

    // Enforce exclusive daily task selection (Rescan vs Initial Scan cannot be mixed in the same day)
    const todayAtt = await recalculateAndGetTodayAttendance(promoterId);
    if (!data.offlineSubmitted) {
      if (!todayAtt.record?.checkInAt || todayAtt.record.checkInStatus === 'NOT_STARTED') {
        return res.status(400).json({
          error: 'يرجى تسجيل بصمة الحضور وتحديد المهمة اليومية أولاً قبل إعادة مسح أي منفذ',
        });
      }
      if (!todayAtt.evaluation.dailyTaskMode) {
        return res.status(400).json({
          error: 'يجب تحديد المهمة اليومية أولاً (المسح الأولي أو إعادة المسح) بعد تسجيل الحضور',
        });
      }
    }
    if (todayAtt.evaluation.dailyTaskMode === 'INITIAL') {
      return res.status(403).json({
        error: 'مهمتك اليومية المحددة هي «المسح الأولي» فقط — لا يمكن تنفيذ «إعادة المسح» في نفس اليوم',
      });
    }

    const [outlet] = await db.select().from(outlets).where(eq(outlets.id, outletId)).limit(1);
    if (!outlet) return res.status(404).json({ error: 'المنفذ غير موجود' });

    const isOriginalOwner = outlet.ownerPromoterId === promoterId;
    let delegationRecord = null;
    let approvalStatus: 'APPROVED' | 'PENDING_REVIEW' = 'APPROVED';
    let rejectionReason: string | null = null;

    if (!isOriginalOwner) {
      const [activeDel] = await db
        .select()
        .from(outletDelegations)
        .where(
          and(
            eq(outletDelegations.outletId, outlet.id),
            eq(outletDelegations.assignedPromoterId, promoterId),
            eq(outletDelegations.status, 'ACTIVE'),
          ),
        )
        .limit(1);

      if (!activeDel) {
        if (data.offlineSubmitted) {
          // Offline sync conflict rule (Section 31.4): delegation expired/cancelled while offline -> PENDING_REVIEW
          approvalStatus = 'PENDING_REVIEW';
          rejectionReason = 'انتهت صلاحية التكليف أو تم إلغاؤه قبل مزامنة العملية — تحتاج مراجعة الإدارة';
        } else {
          return res.status(403).json({
            error: 'لا تملك صلاحية إعادة مسح هذا المنفذ (مملوك لمروج آخر ولا يوجد تكليف إداري نشط)',
          });
        }
      } else {
        delegationRecord = activeDel;
      }
    }

    const settings = await getSystemSettings();
    const { workDate } = getOperationalDateAndTime(settings.timezone);

    const [allDist, allSup, [performer], [originalOwner]] = await Promise.all([
      db.select().from(distributors),
      db.select().from(supervisors),
      db.select().from(promoters).where(eq(promoters.id, promoterId)).limit(1),
      db.select().from(promoters).where(eq(promoters.id, outlet.ownerPromoterId)).limit(1),
    ]);

    if (!performer) {
      return res.status(400).json({ error: 'لم يتم العثور على ملف المروج' });
    }

    const matchedDist = data.distributorId
      ? allDist.find((d) => d.id === data.distributorId)
      : allDist.find((d) => d.name.trim().toLowerCase() === (data.distributorName || '').trim().toLowerCase());
    const matchedSup = data.supervisorId
      ? allSup.find((s) => s.id === data.supervisorId)
      : allSup.find((s) => s.name.trim().toLowerCase() === (data.supervisorName || '').trim().toLowerCase());

    const resolvedDistId = matchedDist?.id ?? null;
    const resolvedSupId = matchedSup?.id ?? null;
    const resolvedDistName = (
      data.distributorName ||
      matchedDist?.name ||
      outlet.currentDistributorName ||
      ''
    ).trim();
    const resolvedSupName = (
      data.supervisorName ||
      matchedSup?.name ||
      outlet.currentSupervisorName ||
      ''
    ).trim();

    if (!resolvedDistName || !resolvedSupName) {
      return res.status(400).json({ error: 'كتابة اسم الموزع واسم المشرف إلزامية' });
    }

    const parsedMaps = parseGoogleMapsUrl(data.googleMapsUrl);
    if (!parsedMaps.valid) {
      return res.status(400).json({ error: 'يرجى لصق رابط موقع صحيح من خرائط جوجل (Google Maps)' });
    }

    const visitCode = generateShortCode('RSC');

    const visit = await db.transaction(async (tx) => {
      let photoId: number | null = null;
      if (data.photoBase64 && data.photoBase64.length > 30) {
        const mimeMatch = data.photoBase64.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
        const mimeType = mimeMatch?.[1] || 'image/jpeg';
        const [photo] = await tx
          .insert(visitPhotos)
          .values({
            uuid: `${data.uuid}-img`,
            mimeType,
            dataBase64: data.photoBase64,
            sizeBytes: Buffer.byteLength(data.photoBase64, 'utf8'),
            uploadedByUserId: req.authUser!.id,
          })
          .returning({ id: visitPhotos.id });
        photoId = photo.id;
      }

      const rawLat =
        data.latitude !== undefined && data.latitude !== null && String(data.latitude).trim() !== ''
          ? String(data.latitude).trim()
          : parsedMaps.lat !== null
            ? String(parsedMaps.lat)
            : null;
      const rawLng =
        data.longitude !== undefined && data.longitude !== null && String(data.longitude).trim() !== ''
          ? String(data.longitude).trim()
          : parsedMaps.lng !== null
            ? String(parsedMaps.lng)
            : null;
      const googleMapsUrl =
        parsedMaps.normalizedUrl ||
        (rawLat && rawLng ? `https://www.google.com/maps?q=${rawLat},${rawLng}` : outlet.googleMapsUrl);

      const snapshotJson = {
        outletCode: outlet.outletCode,
        outletName: data.outletName,
        ownerName: data.ownerName,
        ownerPhone: data.ownerPhone,
        availabilityStatus: data.availabilityStatus,
        productSizes: data.productSizes,
        availabilitySource: data.availabilitySource,
        competitorName: data.competitorName,
        distributorId: resolvedDistId,
        distributorName: resolvedDistName,
        supervisorId: resolvedSupId,
        supervisorName: resolvedSupName,
        areaText: data.areaText,
        googleMapsUrl,
        latitude: rawLat,
        longitude: rawLng,
        note: data.note,
        performedByPromoterName: performer.fullName,
        originalOwnerPromoterName: originalOwner?.fullName || '—',
        delegationCode: delegationRecord?.delegationCode || null,
      };

      // Insert NEW independent historical visit record (NEVER overwrites previous scan)
      const [createdVisit] = await tx
        .insert(outletScanVisits)
        .values({
          uuid: data.uuid,
          visitCode,
          outletId: outlet.id,
          scanType: 'RESCAN',
          performedByPromoterId: promoterId,
          originalOwnerPromoterId: outlet.ownerPromoterId, // ALWAYS preserved!
          delegationId: delegationRecord?.id ?? null,
          workDate,
          visitedAtDevice: data.visitedAtDevice ? new Date(data.visitedAtDevice) : new Date(),
          availabilityStatus: data.availabilityStatus,
          productSizes: data.productSizes,
          availabilitySource: data.availabilitySource,
          competitorName: data.competitorName,
          distributorId: resolvedDistId,
          supervisorId: resolvedSupId,
          distributorNameText: resolvedDistName,
          supervisorNameText: resolvedSupName,
          googleMapsUrl,
          areaText: data.areaText,
          note: data.note,
          photoId,
          imageStatus: photoId ? 'UPLOADED' : 'NOT_PROVIDED',
          approvalStatus,
          rejectionReason,
          snapshotJson,
          idempotencyKey: data.idempotencyKey,
          offlineSubmitted: Boolean(data.offlineSubmitted),
        })
        .returning();

      // Update current outlet state ONLY if approved — ownerPromoterId is NEVER modified!
      if (approvalStatus === 'APPROVED') {
        await tx
          .update(outlets)
          .set({
            currentName: data.outletName,
            currentOwnerName: data.ownerName,
            currentOwnerPhone: data.ownerPhone,
            currentDistributorId: resolvedDistId,
            currentSupervisorId: resolvedSupId,
            currentDistributorName: resolvedDistName,
            currentSupervisorName: resolvedSupName,
            currentAreaText: data.areaText,
            currentAvailabilityStatus: data.availabilityStatus,
            currentProductSizes: data.productSizes,
            currentAvailabilitySource: data.availabilitySource,
            currentCompetitorName: data.competitorName,
            currentNote: data.note,
            ...(googleMapsUrl ? { googleMapsUrl } : {}),
            ...(rawLat && rawLng
              ? { latitude: rawLat, longitude: rawLng, locationCapturedAt: new Date() }
              : {}),
            lastScannedAt: new Date(),
            lastScannedByPromoterId: promoterId,
            updatedAt: new Date(),
          })
          .where(eq(outlets.id, outlet.id));
      }

      return createdVisit;
    });

    if (delegationRecord) {
      await notifyAdmins({
        title: `تنفيذ تكليف إعادة مسح (${delegationRecord.delegationCode})`,
        body: `أتمّ المروج المكلف ${performer.fullName} إعادة مسح المنفذ «${data.outletName}» المملوك أصلاً لـ ${originalOwner?.fullName || '—'}.`,
        type: 'DELEGATION',
        entityType: 'delegation',
        entityId: delegationRecord.id,
      });
    }

    const attAfter = await recalculateAndGetTodayAttendance(promoterId);
    if (attAfter.evaluation.percentage >= 100) {
      await createNotification({
        userId: req.authUser!.id,
        title: 'تم تحقيق الهدف اليومي 100%',
        body: `أحسنت! أنجزت ${attAfter.evaluation.activeTaskCount} من ${attAfter.evaluation.target} منفذ مطلوب لليوم.`,
        type: 'SUCCESS',
      });
    } else if (
      attAfter.evaluation.percentage >= settings.halfDayThreshold &&
      attAfter.evaluation.activeTaskCount ===
        Math.ceil((attAfter.evaluation.target * settings.halfDayThreshold) / 100)
    ) {
      await createNotification({
        userId: req.authUser!.id,
        title: `بلوغ ${settings.halfDayThreshold}% من الهدف اليومي`,
        body: `أنجزت ${attAfter.evaluation.activeTaskCount} من ${attAfter.evaluation.target} منفذ (نسبة ${attAfter.evaluation.percentage}%).`,
        type: 'INFO',
      });
    }
    return res.status(201).json({
      visit,
      attendance: attAfter.evaluation,
    });
  } catch (error) {
    console.error('Rescan error:', error);
    return res.status(500).json({ error: 'تعذر حفظ عملية إعادة المسح' });
  }
});

// ======================== SCAN HISTORY (PROMOTER SELF OR ADMIN) ========================
fieldRouter.get('/scans', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const scanType = req.query.scanType as string | undefined;
    const workDate = req.query.workDate as string | undefined;
    const dateFrom = req.query.dateFrom as string | undefined;
    const dateTo = req.query.dateTo as string | undefined;

    const conditions = [];
    if (user.role === 'PROMOTER') {
      conditions.push(eq(outletScanVisits.performedByPromoterId, user.promoterId!));
    } else if (req.query.promoterId) {
      conditions.push(eq(outletScanVisits.performedByPromoterId, Number(req.query.promoterId)));
    }
    if (scanType === 'INITIAL' || scanType === 'RESCAN') {
      conditions.push(eq(outletScanVisits.scanType, scanType));
    }
    if (workDate) {
      conditions.push(eq(outletScanVisits.workDate, workDate));
    }
    if (dateFrom) {
      conditions.push(gte(outletScanVisits.workDate, dateFrom));
    }
    if (dateTo) {
      conditions.push(lte(outletScanVisits.workDate, dateTo));
    }

    const rows =
      conditions.length > 0
        ? await db
            .select()
            .from(outletScanVisits)
            .where(and(...conditions))
            .orderBy(desc(outletScanVisits.createdAt))
            .limit(400)
        : await db
            .select()
            .from(outletScanVisits)
            .orderBy(desc(outletScanVisits.createdAt))
            .limit(400);

    const [allPromoters, allDist, allSup, allDelegations, allOutlets, allRescans] =
      await Promise.all([
        db.select().from(promoters),
        db.select().from(distributors),
        db.select().from(supervisors),
        db.select().from(outletDelegations),
        db.select().from(outlets),
        db
          .select({ outletId: outletScanVisits.outletId, approvalStatus: outletScanVisits.approvalStatus })
          .from(outletScanVisits)
          .where(eq(outletScanVisits.scanType, 'RESCAN')),
      ]);

    const pMap = new Map(allPromoters.map((p) => [p.id, p.fullName]));
    const dMap = new Map(allDist.map((d) => [d.id, d.name]));
    const sMap = new Map(allSup.map((s) => [s.id, s.name]));
    const delMap = new Map(allDelegations.map((d) => [d.id, d.delegationCode]));
    const outletMap = new Map(allOutlets.map((o) => [o.id, o]));
    const rescanCountMap = new Map<number, number>();
    for (const r of allRescans) {
      if (r.approvalStatus !== 'VOIDED') {
        rescanCountMap.set(r.outletId, (rescanCountMap.get(r.outletId) || 0) + 1);
      }
    }

    const visits = rows.map((v) => {
      const outlet = outletMap.get(v.outletId);
      const snap = (v.snapshotJson || {}) as Record<string, unknown>;
      return {
        ...v,
        outletCode: outlet?.outletCode || String(snap.outletCode || '—'),
        outletName: String(snap.outletName || outlet?.currentName || '—'),
        ownerName: String(snap.ownerName || outlet?.currentOwnerName || '—'),
        ownerPhone: String(snap.ownerPhone || outlet?.currentOwnerPhone || '—'),
        latitude: String(snap.latitude || outlet?.latitude || '') || null,
        longitude: String(snap.longitude || outlet?.longitude || '') || null,
        outletRescanCount: rescanCountMap.get(v.outletId) || 0,
        performedByName: pMap.get(v.performedByPromoterId) || '—',
        originalOwnerName: pMap.get(v.originalOwnerPromoterId) || '—',
        distributorName:
          v.distributorNameText || (v.distributorId ? dMap.get(v.distributorId) || '—' : '—'),
        supervisorName:
          v.supervisorNameText || (v.supervisorId ? sMap.get(v.supervisorId) || '—' : '—'),
        delegationCode: v.delegationId ? delMap.get(v.delegationId) || null : null,
        isDelegated: Boolean(v.delegationId),
      };
    });

    return res.json({ visits });
  } catch (error) {
    console.error('List scans error:', error);
    return res.status(500).json({ error: 'تعذر جلب سجل عمليات المسح' });
  }
});

// ======================== EDIT SCANNED OUTLET VISIT (PROMOTER SELF OR ADMIN) ========================
fieldRouter.patch('/scans/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'معرف العملية غير صالح' });
    }

    const [visit] = await db
      .select()
      .from(outletScanVisits)
      .where(eq(outletScanVisits.id, id))
      .limit(1);
    if (!visit) {
      return res.status(404).json({ error: 'عملية المسح غير موجودة' });
    }
    if (visit.approvalStatus === 'VOIDED') {
      return res.status(400).json({ error: 'لا يمكن تعديل عملية مسح ملغاة' });
    }
    if (user.role === 'PROMOTER' && visit.performedByPromoterId !== user.promoterId) {
      return res.status(403).json({ error: 'لا تملك صلاحية تعديل هذا المنفذ' });
    }

    const [outlet] = await db
      .select()
      .from(outlets)
      .where(eq(outlets.id, visit.outletId))
      .limit(1);
    if (!outlet) {
      return res.status(404).json({ error: 'المنفذ غير موجود' });
    }

    const outletName = String(req.body.outletName || '').trim();
    const ownerName = String(req.body.ownerName || '').trim();
    const ownerPhone = String(req.body.ownerPhone || '').trim();
    const availabilityStatus =
      req.body.availabilityStatus === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'AVAILABLE';
    const productSizes =
      availabilityStatus === 'UNAVAILABLE'
        ? []
        : Array.isArray(req.body.productSizes)
          ? req.body.productSizes.map(String)
          : [];
    const availabilitySource =
      availabilityStatus === 'UNAVAILABLE'
        ? null
        : req.body.availabilitySource
          ? String(req.body.availabilitySource)
          : null;
    const competitorName = String(req.body.competitorName || '').trim();
    const distributorName = String(req.body.distributorName || '').trim();
    const supervisorName = String(req.body.supervisorName || '').trim();
    const areaText = String(req.body.areaText || '').trim();
    const note = String(req.body.note || '').trim();
    const rawMapsUrl = req.body.googleMapsUrl ? String(req.body.googleMapsUrl).trim() : '';

    if (outletName.length < 2) {
      return res.status(400).json({ error: 'يرجى إدخال اسم المنفذ التجاري' });
    }
    if (ownerName.length < 2) {
      return res.status(400).json({ error: 'يرجى إدخال اسم مالك المنفذ' });
    }
    if (ownerPhone.length < 7) {
      return res.status(400).json({ error: 'يرجى إدخال رقم هاتف صحيح للمالك' });
    }
    if (availabilityStatus === 'AVAILABLE' && productSizes.length === 0) {
      return res.status(400).json({ error: 'اختر صنفاً واحداً على الأقل أو حدد «غير متوفر»' });
    }
    if (availabilityStatus === 'AVAILABLE' && !availabilitySource) {
      return res.status(400).json({ error: 'اختر مصدر التوفر' });
    }
    if (competitorName.length < 1) {
      return res.status(400).json({ error: 'اكتب اسم المنافس الأكثر كمية في المنفذ' });
    }
    if (distributorName.length < 2 || supervisorName.length < 2 || areaText.length < 2) {
      return res.status(400).json({ error: 'يرجى استكمال اسم الموزع والمشرف والمنطقة' });
    }
    if (note.length < 1) {
      return res.status(400).json({ error: 'يرجى إدخال الملاحظات' });
    }

    const parsedMaps = rawMapsUrl
      ? parseGoogleMapsUrl(rawMapsUrl)
      : { valid: true, normalizedUrl: null, lat: null, lng: null };
    if (rawMapsUrl && !parsedMaps.valid) {
      return res.status(400).json({ error: 'رابط خرائط جوجل غير صالح' });
    }

    const rawLat =
      req.body.latitude !== undefined && req.body.latitude !== null && String(req.body.latitude).trim() !== ''
        ? String(req.body.latitude).trim()
        : parsedMaps.lat !== null
          ? String(parsedMaps.lat)
          : outlet.latitude;
    const rawLng =
      req.body.longitude !== undefined && req.body.longitude !== null && String(req.body.longitude).trim() !== ''
        ? String(req.body.longitude).trim()
        : parsedMaps.lng !== null
          ? String(parsedMaps.lng)
          : outlet.longitude;
    const googleMapsUrl =
      parsedMaps.normalizedUrl ||
      (rawLat && rawLng ? `https://www.google.com/maps?q=${rawLat},${rawLng}` : null);

    let resolvedDistId: number | null =
      req.body.distributorId && Number.isInteger(Number(req.body.distributorId))
        ? Number(req.body.distributorId)
        : null;
    let resolvedSupId: number | null =
      req.body.supervisorId && Number.isInteger(Number(req.body.supervisorId))
        ? Number(req.body.supervisorId)
        : null;

    let photoId = visit.photoId;
    const photoBase64 = typeof req.body.photoBase64 === 'string' ? req.body.photoBase64 : null;
    if (photoBase64 && photoBase64.startsWith('data:image/')) {
      const mimeMatch = photoBase64.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
      const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
      const [photo] = await db
        .insert(visitPhotos)
        .values({
          uuid: `${visit.uuid}-edit-${Date.now()}`,
          mimeType,
          sizeBytes: Buffer.byteLength(photoBase64, 'utf8'),
          dataBase64: photoBase64,
          uploadedByUserId: user.id,
        })
        .returning({ id: visitPhotos.id });
      photoId = photo.id;
    }

    const prevSnap = (visit.snapshotJson || {}) as Record<string, unknown>;
    const updatedSnapshot = {
      ...prevSnap,
      outletCode: outlet.outletCode,
      outletName,
      ownerName,
      ownerPhone,
      availabilityStatus,
      productSizes,
      availabilitySource,
      competitorName,
      distributorId: resolvedDistId,
      distributorName,
      supervisorId: resolvedSupId,
      supervisorName,
      areaText,
      googleMapsUrl,
      latitude: rawLat,
      longitude: rawLng,
      note,
    };

    const [updatedVisit] = await db
      .update(outletScanVisits)
      .set({
        availabilityStatus,
        productSizes,
        availabilitySource,
        competitorName,
        distributorId: resolvedDistId,
        supervisorId: resolvedSupId,
        distributorNameText: distributorName,
        supervisorNameText: supervisorName,
        googleMapsUrl,
        areaText,
        note,
        photoId,
        imageStatus: photoId ? 'UPLOADED' : visit.imageStatus,
        snapshotJson: updatedSnapshot,
      })
      .where(eq(outletScanVisits.id, id))
      .returning();

    await db
      .update(outlets)
      .set({
        currentName: outletName,
        currentOwnerName: ownerName,
        currentOwnerPhone: ownerPhone,
        currentDistributorId: resolvedDistId,
        currentSupervisorId: resolvedSupId,
        currentDistributorName: distributorName,
        currentSupervisorName: supervisorName,
        currentAreaText: areaText,
        currentAvailabilityStatus: availabilityStatus,
        currentProductSizes: productSizes,
        currentAvailabilitySource: availabilitySource,
        currentCompetitorName: competitorName,
        currentNote: note,
        googleMapsUrl,
        latitude: rawLat,
        longitude: rawLng,
        updatedAt: new Date(),
      })
      .where(eq(outlets.id, outlet.id));

    await recordAuditLog({
      actor: user,
      action: 'PROMOTER_EDIT_SCAN',
      entityType: 'outlet_scan_visit',
      entityId: id,
      oldValues: prevSnap,
      newValues: updatedSnapshot,
    });

    return res.json({ visit: updatedVisit });
  } catch (error) {
    console.error('Edit scan error:', error);
    return res.status(500).json({ error: 'تعذر حفظ تعديل بيانات المنفذ' });
  }
});

// Admin-only void/approve scan visit (never hard-deletes historical record!)
fieldRouter.post(
  '/scans/:id/void',
  requireAuth,
  requirePermission('scans:void'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const action = req.body.action === 'APPROVE' ? 'APPROVED' : 'VOIDED';
      const reason = String(req.body.reason || '').trim();
      if (reason.length < 3) {
        return res.status(400).json({ error: 'يجب إدخال سبب واضح للإجراء الإداري' });
      }

      const [existing] = await db
        .select()
        .from(outletScanVisits)
        .where(eq(outletScanVisits.id, id))
        .limit(1);
      if (!existing) return res.status(404).json({ error: 'عملية المسح غير موجودة' });

      const [updated] = await db
        .update(outletScanVisits)
        .set({
          approvalStatus: action,
          rejectionReason: action === 'VOIDED' ? reason : null,
        })
        .where(eq(outletScanVisits.id, id))
        .returning();

      await recalculateAndGetTodayAttendance(existing.performedByPromoterId).catch(() => {});

      await recordAuditLog({
        actor: req.authUser!,
        action: action === 'VOIDED' ? 'VOID_SCAN_VISIT' : 'APPROVE_SCAN_VISIT',
        entityType: 'scan_visit',
        entityId: id,
        oldValues: { approvalStatus: existing.approvalStatus },
        newValues: { approvalStatus: action },
        reason,
      });

      return res.json({ visit: updated });
    } catch (error) {
      console.error('Void scan error:', error);
      return res.status(500).json({ error: 'تعذر تحديث حالة عملية المسح' });
    }
  },
);

// ======================== PRIVATE RBAC-PROTECTED PHOTO SERVING ========================
fieldRouter.get('/photos/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'معرف صورة غير صالح' });

    const [photo] = await db.select().from(visitPhotos).where(eq(visitPhotos.id, id)).limit(1);
    if (!photo) return res.status(404).json({ error: 'الصورة غير موجودة' });

    // If Promoter, verify they either performed the visit OR own the outlet OR hold an active delegation
    if (req.authUser!.role === 'PROMOTER') {
      const pid = req.authUser!.promoterId!;
      const [visit] = await db
        .select()
        .from(outletScanVisits)
        .where(eq(outletScanVisits.photoId, id))
        .limit(1);
      if (!visit) {
        if (photo.uploadedByUserId !== req.authUser!.id) {
          return res.status(403).json({ error: 'لا تملك صلاحية عرض هذه الصورة' });
        }
      } else if (visit.performedByPromoterId !== pid && visit.originalOwnerPromoterId !== pid) {
        const [del] = await db
          .select()
          .from(outletDelegations)
          .where(
            and(
              eq(outletDelegations.outletId, visit.outletId),
              eq(outletDelegations.assignedPromoterId, pid),
              eq(outletDelegations.status, 'ACTIVE'),
            ),
          )
          .limit(1);
        if (!del) {
          return res.status(403).json({ error: 'لا تملك صلاحية عرض هذه الصورة' });
        }
      }
    }

    return res.json({ id: photo.id, mimeType: photo.mimeType, dataBase64: photo.dataBase64 });
  } catch (error) {
    console.error('Get photo error:', error);
    return res.status(500).json({ error: 'تعذر جلب الصورة' });
  }
});

// ======================== DELEGATIONS (ADMIN-ONLY CREATE & CANCEL) ========================
fieldRouter.get(
  '/delegations',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'AUDITOR'),
  async (_req, res) => {
    try {
      await expireOutdatedDelegations();
      const [rows, allOutlets, allPromoters] = await Promise.all([
        db.select().from(outletDelegations).orderBy(desc(outletDelegations.createdAt)),
        db.select().from(outlets),
        db.select().from(promoters),
      ]);
      const oMap = new Map(allOutlets.map((o) => [o.id, o]));
      const pMap = new Map(allPromoters.map((p) => [p.id, p.fullName]));

      const enriched = rows.map((d) => ({
        ...d,
        outletName: oMap.get(d.outletId)?.currentName || '—',
        outletCode: oMap.get(d.outletId)?.outletCode || '—',
        ownerPromoterName: pMap.get(d.ownerPromoterId) || '—',
        assignedPromoterName: pMap.get(d.assignedPromoterId) || '—',
      }));

      return res.json({ delegations: enriched });
    } catch (error) {
      console.error('List delegations error:', error);
      return res.status(500).json({ error: 'تعذر جلب التكليفات' });
    }
  },
);

fieldRouter.post(
  '/delegations',
  requireAuth,
  requirePermission('delegations:manage'),
  async (req: AuthRequest, res) => {
    try {
      const { outletId, assignedPromoterId, reason, validFrom, validUntil, notes } = req.body;
      if (!outletId || !assignedPromoterId || !reason || !validFrom || !validUntil) {
        return res.status(400).json({ error: 'جميع بيانات التكليف (المنفذ، المروج المكلف، السبب، الصلاحية) مطلوبة' });
      }

      const [outlet] = await db
        .select()
        .from(outlets)
        .where(eq(outlets.id, Number(outletId)))
        .limit(1);
      if (!outlet) return res.status(404).json({ error: 'المنفذ غير موجود' });

      const [assignedPromoter] = await db
        .select()
        .from(promoters)
        .where(eq(promoters.id, Number(assignedPromoterId)))
        .limit(1);
      if (!assignedPromoter) return res.status(404).json({ error: 'المروج المكلف غير موجود' });

      if (outlet.ownerPromoterId === assignedPromoter.id) {
        return res.status(400).json({ error: 'المروج المختار هو المالك الأصلي للمنفذ بالفعل ولا يحتاج تكليفاً' });
      }

      const start = new Date(validFrom);
      const end = new Date(validUntil);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
        return res.status(400).json({ error: 'تاريخ نهاية التكليف يجب أن يكون بعد تاريخ البداية' });
      }

      const now = new Date();
      const status = start > now ? 'SCHEDULED' : 'ACTIVE';
      const delegationCode = generateShortCode('DEL');

      const [created] = await db
        .insert(outletDelegations)
        .values({
          delegationCode,
          outletId: outlet.id,
          ownerPromoterId: outlet.ownerPromoterId, // Original owner NEVER changes
          assignedPromoterId: assignedPromoter.id,
          assignedByAdminId: req.authUser!.id,
          reason: String(reason).trim(),
          notes: notes ? String(notes).trim() : null,
          validFrom: start,
          validUntil: end,
          status,
        })
        .returning();

      await recordAuditLog({
        actor: req.authUser!,
        action: 'CREATE_DELEGATION',
        entityType: 'delegation',
        entityId: created.id,
        newValues: {
          delegationCode,
          outletId: outlet.id,
          ownerPromoterId: outlet.ownerPromoterId,
          assignedPromoterId: assignedPromoter.id,
        },
        reason: String(reason).trim(),
      });

      await createNotification({
        userId: assignedPromoter.userId,
        title: `تكليف إداري جديد بإعادة مسح (${delegationCode})`,
        body: `تم تكليفك بإعادة مسح المنفذ «${outlet.currentName}» حتى ${end.toLocaleDateString('ar-YE')}. السبب: ${String(reason).trim()}`,
        type: 'DELEGATION',
        entityType: 'delegation',
        entityId: created.id,
      });

      return res.status(201).json({ delegation: created });
    } catch (error) {
      console.error('Create delegation error:', error);
      return res.status(500).json({ error: 'تعذر إنشاء التكليف' });
    }
  },
);

fieldRouter.post(
  '/delegations/:id/cancel',
  requireAuth,
  requirePermission('delegations:manage'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const reason = String(req.body.reason || '').trim();
      if (reason.length < 3) {
        return res.status(400).json({ error: 'يجب كتابة سبب إلغاء التكليف' });
      }
      const [existing] = await db
        .select()
        .from(outletDelegations)
        .where(eq(outletDelegations.id, id))
        .limit(1);
      if (!existing) return res.status(404).json({ error: 'التكليف غير موجود' });

      const [updated] = await db
        .update(outletDelegations)
        .set({
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancelledByUserId: req.authUser!.id,
          cancellationReason: reason,
        })
        .where(eq(outletDelegations.id, id))
        .returning();

      const [assignedPromoter] = await db
        .select()
        .from(promoters)
        .where(eq(promoters.id, existing.assignedPromoterId))
        .limit(1);

      if (assignedPromoter) {
        await createNotification({
          userId: assignedPromoter.userId,
          title: `إلغاء تكليف إعادة مسح (${existing.delegationCode})`,
          body: `تم إلغاء التكليف الإداري. السبب: ${reason}`,
          type: 'WARNING',
          entityType: 'delegation',
          entityId: id,
        });
      }

      await recordAuditLog({
        actor: req.authUser!,
        action: 'CANCEL_DELEGATION',
        entityType: 'delegation',
        entityId: id,
        oldValues: { status: existing.status },
        newValues: { status: 'CANCELLED' },
        reason,
      });

      return res.json({ delegation: updated });
    } catch (error) {
      console.error('Cancel delegation error:', error);
      return res.status(500).json({ error: 'تعذر إلغاء التكليف' });
    }
  },
);

// ======================== REPORTS ENGINE (STRICT ANTI-DUPLICATION & RBAC ISOLATION) ========================
fieldRouter.post('/reports/preview', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const settings = await getSystemSettings();
    const { workDate: today } = getOperationalDateAndTime(settings.timezone);

    const dateFrom = String(req.body.dateFrom || today);
    const dateTo = String(req.body.dateTo || today);
    const reportType = String(req.body.reportType || 'COMPREHENSIVE'); // INITIAL | RESCAN | COMPREHENSIVE
    const areaFilter = String(req.body.areaText || '').trim().toLowerCase();
    const availabilitySourceFilter = String(req.body.availabilitySource || '').trim();
    const distributorIdFilter = req.body.distributorId ? Number(req.body.distributorId) : null;
    const supervisorIdFilter = req.body.supervisorId ? Number(req.body.supervisorId) : null;

    // RBAC isolation: Promoter can ONLY ever query their own promoterId!
    let targetPromoterId: number | null = null;
    if (user.role === 'PROMOTER') {
      targetPromoterId = user.promoterId!;
    } else if (req.body.promoterId) {
      targetPromoterId = Number(req.body.promoterId);
    }

    const conditions = [
      gte(outletScanVisits.workDate, dateFrom),
      lte(outletScanVisits.workDate, dateTo),
      eq(outletScanVisits.approvalStatus, 'APPROVED'),
    ];
    if (targetPromoterId) {
      conditions.push(eq(outletScanVisits.performedByPromoterId, targetPromoterId));
    }
    if (reportType === 'INITIAL') {
      conditions.push(eq(outletScanVisits.scanType, 'INITIAL'));
    } else if (reportType === 'RESCAN') {
      conditions.push(eq(outletScanVisits.scanType, 'RESCAN'));
    }
    if (distributorIdFilter) {
      conditions.push(eq(outletScanVisits.distributorId, distributorIdFilter));
    }
    if (supervisorIdFilter) {
      conditions.push(eq(outletScanVisits.supervisorId, supervisorIdFilter));
    }

    let visits = await db
      .select()
      .from(outletScanVisits)
      .where(and(...conditions))
      .orderBy(desc(outletScanVisits.createdAt));

    if (areaFilter) {
      visits = visits.filter((v) => v.areaText.toLowerCase().includes(areaFilter));
    }
    if (availabilitySourceFilter) {
      visits = visits.filter((v) => v.availabilitySource === availabilitySourceFilter);
    }

    const [allPromoters, allDist, allSup, allDelegations, allOutlets] = await Promise.all([
      db.select().from(promoters),
      db.select().from(distributors),
      db.select().from(supervisors),
      db.select().from(outletDelegations),
      db.select().from(outlets),
    ]);

    const pMap = new Map(allPromoters.map((p) => [p.id, p.fullName]));
    const dMap = new Map(allDist.map((d) => [d.id, d.name]));
    const sMap = new Map(allSup.map((s) => [s.id, s.name]));
    const delMap = new Map(allDelegations.map((d) => [d.id, d.delegationCode]));
    const oMap = new Map(allOutlets.map((o) => [o.id, o]));

    // Anti-duplication calculation (Section 19.5):
    // Group by unique outletId and pick the LATEST approved visit within the period for unique-outlet availability stats
    const latestPerUniqueOutlet = new Map<number, typeof outletScanVisits.$inferSelect>();
    for (const v of visits) {
      const prev = latestPerUniqueOutlet.get(v.outletId);
      if (!prev || new Date(v.createdAt).getTime() > new Date(prev.createdAt).getTime()) {
        latestPerUniqueOutlet.set(v.outletId, v);
      }
    }

    const uniqueOutletVisits = Array.from(latestPerUniqueOutlet.values());
    const uniqueOutletsCount = uniqueOutletVisits.length;
    const initialScansCount = visits.filter((v) => v.scanType === 'INITIAL').length;
    const rescanVisitsCount = visits.filter((v) => v.scanType === 'RESCAN').length;
    const totalVisitsCount = visits.length;
    const delegatedVisitsCount = visits.filter((v) => Boolean(v.delegationId)).length;

    let availableUniqueOutlets = 0;
    let unavailableUniqueOutlets = 0;
    let sizeSmallCount = 0;
    let sizeMediumCount = 0;
    let sizeLargeCount = 0;
    let companyDistributorCount = 0;
    let otherSourceCount = 0;

    for (const u of uniqueOutletVisits) {
      if (u.availabilityStatus === 'AVAILABLE') {
        availableUniqueOutlets++;
        const sizes = Array.isArray(u.productSizes) ? u.productSizes : [];
        if (sizes.includes('SMALL')) sizeSmallCount++;
        if (sizes.includes('MEDIUM')) sizeMediumCount++;
        if (sizes.includes('LARGE')) sizeLargeCount++;
        if (u.availabilitySource === 'COMPANY_DISTRIBUTOR') companyDistributorCount++;
        if (u.availabilitySource === 'OTHER_SOURCE') otherSourceCount++;
      } else {
        unavailableUniqueOutlets++;
      }
    }

    // By area aggregation
    const areaMap = new Map<string, { visits: number; outletIds: Set<number> }>();
    for (const v of visits) {
      const curr = areaMap.get(v.areaText) || { visits: 0, outletIds: new Set<number>() };
      curr.visits++;
      curr.outletIds.add(v.outletId);
      areaMap.set(v.areaText, curr);
    }
    const byArea = Array.from(areaMap.entries()).map(([area, val]) => ({
      area,
      visits: val.visits,
      uniqueOutlets: val.outletIds.size,
    }));

    // By promoter aggregation
    const promAgg = new Map<
      number,
      { initialCount: number; rescanCount: number; outletIds: Set<number> }
    >();
    for (const v of visits) {
      const curr = promAgg.get(v.performedByPromoterId) || {
        initialCount: 0,
        rescanCount: 0,
        outletIds: new Set<number>(),
      };
      if (v.scanType === 'INITIAL') curr.initialCount++;
      else curr.rescanCount++;
      curr.outletIds.add(v.outletId);
      promAgg.set(v.performedByPromoterId, curr);
    }
    const byPromoter = Array.from(promAgg.entries()).map(([pid, val]) => ({
      promoterId: pid,
      promoterName: pMap.get(pid) || '—',
      initialCount: val.initialCount,
      rescanCount: val.rescanCount,
      totalVisits: val.initialCount + val.rescanCount,
      uniqueOutlets: val.outletIds.size,
    }));

    // Top competitors aggregation on unique outlets
    const compMap = new Map<string, number>();
    for (const u of uniqueOutletVisits) {
      const cname = String(u.competitorName || '').trim();
      if (cname && cname !== '—' && cname !== 'لا يوجد') {
        compMap.set(cname, (compMap.get(cname) || 0) + 1);
      }
    }
    const topCompetitors = Array.from(compMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const records = visits.map((v) => {
      const snap = (v.snapshotJson || {}) as Record<string, unknown>;
      const outlet = oMap.get(v.outletId);
      return {
        id: v.id,
        visitCode: v.visitCode,
        scanType: v.scanType,
        workDate: v.workDate,
        visitedAt: v.createdAt.toISOString(),
        outletCode: String(snap.outletCode || outlet?.outletCode || '—'),
        outletName: String(snap.outletName || outlet?.currentName || '—'),
        ownerName: String(snap.ownerName || outlet?.currentOwnerName || '—'),
        ownerPhone: String(snap.ownerPhone || outlet?.currentOwnerPhone || '—'),
        availabilityStatus: v.availabilityStatus,
        productSizes: Array.isArray(v.productSizes) ? v.productSizes : [],
        availabilitySource: v.availabilitySource,
        competitorName: v.competitorName,
        distributorName: String(
          v.distributorNameText ||
            snap.distributorName ||
            (v.distributorId ? dMap.get(v.distributorId) : '—') ||
            '—',
        ),
        supervisorName: String(
          v.supervisorNameText ||
            snap.supervisorName ||
            (v.supervisorId ? sMap.get(v.supervisorId) : '—') ||
            '—',
        ),
        areaText: v.areaText,
        googleMapsUrl:
          v.googleMapsUrl ||
          (typeof snap.googleMapsUrl === 'string' ? snap.googleMapsUrl : null) ||
          outlet?.googleMapsUrl ||
          null,
        latitude:
          (typeof snap.latitude === 'string' ? snap.latitude : null) || outlet?.latitude || null,
        longitude:
          (typeof snap.longitude === 'string' ? snap.longitude : null) || outlet?.longitude || null,
        note: v.note,
        performedByName: pMap.get(v.performedByPromoterId) || '—',
        originalOwnerName: pMap.get(v.originalOwnerPromoterId) || '—',
        isDelegated: Boolean(v.delegationId),
        delegationCode: v.delegationId ? delMap.get(v.delegationId) || null : null,
        approvalStatus: v.approvalStatus,
        photoId: v.photoId,
      };
    });

    const promoterName = targetPromoterId ? pMap.get(targetPromoterId) || user.fullName : undefined;
    const reportTitleMap: Record<string, string> = {
      INITIAL: 'تقرير المسح الأولي (منفصل)',
      RESCAN: 'تقرير إعادة المسح (منفصل)',
      COMPREHENSIVE: 'التقرير الميداني الشامل',
    };
    const dateRangeLabel = dateFrom === dateTo ? dateFrom : `${dateFrom} إلى ${dateTo}`;

    const { executiveSummary, recommendations } = generateReportInsights({
      reportType,
      uniqueOutletsCount,
      initialScansCount,
      rescanVisitsCount,
      totalVisitsCount,
      availableUniqueOutlets,
      unavailableUniqueOutlets,
      sizeSmallCount,
      sizeMediumCount,
      sizeLargeCount,
      companyDistributorCount,
      otherSourceCount,
      topCompetitors,
      byArea,
    });

    const copyText = buildCopyReadyReportText({
      reportType,
      title: reportTitleMap[reportType] || 'التقرير الميداني',
      dateRangeLabel,
      promoterName,
      uniqueOutletsCount,
      initialScansCount,
      rescanVisitsCount,
      totalVisitsCount,
      availableUniqueOutlets,
      unavailableUniqueOutlets,
      sizeSmallCount,
      sizeMediumCount,
      sizeLargeCount,
      companyDistributorCount,
      otherSourceCount,
      executiveSummary,
      recommendations,
      topCompetitors,
    });

    return res.json({
      report: {
        reportType,
        dateFrom,
        dateTo,
        generatedAt: new Date().toISOString(),
        promoterName,
        filtersApplied: {
          reportType,
          dateFrom,
          dateTo,
          promoterId: targetPromoterId,
          areaText: areaFilter || null,
          availabilitySource: availabilitySourceFilter || null,
        },
        uniqueOutletsCount,
        initialScansCount,
        rescanVisitsCount,
        totalVisitsCount,
        delegatedVisitsCount,
        availableUniqueOutlets,
        unavailableUniqueOutlets,
        sizeSmallCount,
        sizeMediumCount,
        sizeLargeCount,
        companyDistributorCount,
        otherSourceCount,
        topCompetitors,
        executiveSummary,
        recommendations,
        byArea,
        byPromoter,
        records,
        copyText,
      },
    });
  } catch (error) {
    console.error('Report preview error:', error);
    return res.status(500).json({ error: 'تعذر توليد التقرير' });
  }
});

// ======================== GOOGLE MAPS RUNTIME CONFIG & REVERSE GEOCODE PROXY ========================
fieldRouter.get('/maps/config', async (_req, res) => {
  const apiKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
  return res.json({ apiKey });
});

fieldRouter.get('/maps/reverse-geocode', requireAuth, async (req: AuthRequest, res) => {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({ error: 'إحداثيات غير صالحة' });
    }

    const apiKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
    if (!apiKey) {
      return res.json({
        areaText: `صنعاء (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
        formattedAddress: `صنعاء (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
      });
    }

    // Call Google Geocoding REST API (server-side proxy avoids CORS CF1)
    const url = new URL('https://geocode.googleapis.com/v4/geocode/location');
    url.searchParams.set('location.latitude', String(lat));
    url.searchParams.set('location.longitude', String(lng));
    url.searchParams.set('languageCode', 'ar');
    url.searchParams.set('regionCode', 'YE');

    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'results.formattedAddress,results.addressComponents,results.types',
        'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
      },
    });

    if (response.status === 429) {
      return res.json({
        areaText: `صنعاء (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
        formattedAddress: '',
        quotaExceeded: true,
      });
    }

    if (response.ok) {
      const data = (await response.json()) as {
        results?: Array<{
          formattedAddress?: string;
          addressComponents?: Array<{ longText?: string; types?: string[] }>;
        }>;
      };
      const first = data.results?.[0];
      const comps = first?.addressComponents || [];
      const pick = (types: string[]) =>
        comps.find((c) => c.types?.some((t) => types.includes(t)))?.longText || '';

      const neighborhood = pick(['neighborhood', 'sublocality_level_1', 'sublocality']);
      const route = pick(['route']);
      const locality = pick(['locality', 'administrative_area_level_1']);

      const parts = [locality, neighborhood, route].filter((p, idx, arr) => p && arr.indexOf(p) === idx);
      const areaText = parts.join(' — ') || first?.formattedAddress || `صنعاء (${lat.toFixed(5)}, ${lng.toFixed(5)})`;

      return res.json({
        areaText,
        formattedAddress: first?.formattedAddress || areaText,
      });
    }

    // Fallback to standard Geocoding JSON endpoint if v4 is unavailable on the key
    const fallbackUrl = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    fallbackUrl.searchParams.set('latlng', `${lat},${lng}`);
    fallbackUrl.searchParams.set('language', 'ar');
    fallbackUrl.searchParams.set('region', 'ye');
    fallbackUrl.searchParams.set('key', apiKey);

    const fbRes = await fetch(fallbackUrl.toString());
    if (fbRes.status === 429) {
      return res.json({
        areaText: `صنعاء (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
        formattedAddress: '',
        quotaExceeded: true,
      });
    }

    const fbData = (await fbRes.json()) as {
      status?: string;
      results?: Array<{
        formatted_address?: string;
        address_components?: Array<{ long_name?: string; types?: string[] }>;
      }>;
    };

    if (fbData.status === 'OVER_QUERY_LIMIT') {
      return res.json({
        areaText: `صنعاء (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
        formattedAddress: '',
        quotaExceeded: true,
      });
    }

    const first = fbData.results?.[0];
    const comps = first?.address_components || [];
    const pickFb = (types: string[]) =>
      comps.find((c) => c.types?.some((t) => types.includes(t)))?.long_name || '';

    const neighborhood = pickFb(['neighborhood', 'sublocality_level_1', 'sublocality']);
    const route = pickFb(['route']);
    const locality = pickFb(['locality', 'administrative_area_level_1']);
    const parts = [locality, neighborhood, route].filter((p, idx, arr) => p && arr.indexOf(p) === idx);
    const areaText = parts.join(' — ') || first?.formatted_address || `صنعاء (${lat.toFixed(5)}, ${lng.toFixed(5)})`;

    return res.json({
      areaText,
      formattedAddress: first?.formatted_address || areaText,
    });
  } catch (error) {
    console.error('Reverse geocode error:', error);
    return res.json({
      areaText: '',
      formattedAddress: '',
    });
  }
});

// Keep literal message referenced for validation
export const _lateMsgRef = LITERAL_LATE_ABSENCE_MESSAGE;

