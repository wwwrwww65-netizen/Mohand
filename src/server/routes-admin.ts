import { Router } from 'express';
import { and, desc, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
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
  userSessions,
  users,
  workSchedules,
} from '../db/schema.ts';
import { hashPassword } from '../lib/security.ts';
import {
  requireAuth,
  requirePermission,
  requireRoles,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  computeAchievementResult,
  getOperationalDateAndTime,
  phoneSchema,
} from '../shared/business-rules.ts';
import {
  createNotification,
  ensureBaseReferenceData,
  expireOutdatedDelegations,
  getSystemSettings,
  recalculateAndGetTodayAttendance,
  recordAuditLog,
} from './helpers.ts';

export const adminRouter = Router();

// Reference data (accessible to any authenticated user so Promoter scan forms can populate dropdowns)
adminRouter.get('/reference', requireAuth, async (_req, res) => {
  try {
    await ensureBaseReferenceData();
    const [teamRows, supervisorRows, distributorRows, scheduleRows, settings] = await Promise.all([
      db.select().from(teams).orderBy(teams.name),
      db.select().from(supervisors).orderBy(supervisors.name),
      db.select().from(distributors).orderBy(distributors.name),
      db.select().from(workSchedules).orderBy(workSchedules.id),
      getSystemSettings(),
    ]);
    return res.json({
      teams: teamRows,
      supervisors: supervisorRows,
      distributors: distributorRows,
      schedules: scheduleRows,
      settings,
    });
  } catch (error) {
    console.error('Fetch reference data error:', error);
    return res.status(500).json({ error: 'تعذر جلب القوائم المرجعية' });
  }
});

// ======================== DASHBOARD ========================
adminRouter.get(
  '/dashboard',
  requireAuth,
  requirePermission('dashboard:view'),
  async (req: AuthRequest, res) => {
    try {
      await ensureBaseReferenceData();
      await expireOutdatedDelegations();
      const settings = await getSystemSettings();
      const { workDate: today } = getOperationalDateAndTime(settings.timezone);

      const dateFrom = (req.query.dateFrom as string) || today;
      const dateTo = (req.query.dateTo as string) || today;
      const teamIdFilter = req.query.teamId ? Number(req.query.teamId) : null;
      const supervisorIdFilter = req.query.supervisorId ? Number(req.query.supervisorId) : null;

      let promoterRows = await db.select().from(promoters).orderBy(promoters.fullName);
      if (teamIdFilter) promoterRows = promoterRows.filter((p) => p.teamId === teamIdFilter);
      if (supervisorIdFilter)
        promoterRows = promoterRows.filter((p) => p.supervisorId === supervisorIdFilter);

      // Sync today attendance for active promoters
      if (dateFrom <= today && dateTo >= today) {
        for (const p of promoterRows.filter((x) => x.status === 'ACTIVE')) {
          await recalculateAndGetTodayAttendance(p.id).catch(() => {});
        }
      }

      const promoterIds = new Set(promoterRows.map((p) => p.id));

      const [allAttendance, allVisits, allDelegations, recentAudits, teamRows, supRows] =
        await Promise.all([
          db
            .select()
            .from(attendanceRecords)
            .where(
              and(
                gte(attendanceRecords.workDate, dateFrom),
                lte(attendanceRecords.workDate, dateTo),
              ),
            ),
          db
            .select()
            .from(outletScanVisits)
            .where(
              and(
                gte(outletScanVisits.workDate, dateFrom),
                lte(outletScanVisits.workDate, dateTo),
              ),
            )
            .orderBy(desc(outletScanVisits.createdAt)),
          db.select().from(outletDelegations).orderBy(desc(outletDelegations.createdAt)).limit(10),
          db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(10),
          db.select().from(teams),
          db.select().from(supervisors),
        ]);

      const attendanceFiltered = allAttendance.filter((a) => promoterIds.has(a.promoterId));
      const visitsFiltered = allVisits.filter((v) => promoterIds.has(v.performedByPromoterId));
      const approvedVisits = visitsFiltered.filter((v) => v.approvalStatus === 'APPROVED');

      const todayAttendance = attendanceFiltered.filter((a) => a.workDate === dateTo);
      const presentCount = todayAttendance.filter(
        (a) => a.checkInStatus === 'ON_TIME' || a.checkInStatus === 'LATE_IN_GRACE',
      ).length;
      const lateCount = todayAttendance.filter((a) => a.checkInStatus === 'LATE_IN_GRACE').length;
      const absentCount = todayAttendance.filter(
        (a) => a.checkInStatus === 'ABSENT_AUTO' || a.attendanceResult === 'ABSENT',
      ).length;
      const checkedOutCount = todayAttendance.filter((a) => Boolean(a.checkOutAt)).length;
      const incompleteCheckoutCount = todayAttendance.filter(
        (a) =>
          (a.checkInStatus === 'ON_TIME' || a.checkInStatus === 'LATE_IN_GRACE') &&
          !a.checkOutAt &&
          a.achievementPercentage < settings.halfDayThreshold,
      ).length;

      const initialScansCount = approvedVisits.filter((v) => v.scanType === 'INITIAL').length;
      const rescanCount = approvedVisits.filter((v) => v.scanType === 'RESCAN').length;
      const pendingReviewCount = visitsFiltered.filter(
        (v) => v.approvalStatus === 'PENDING_REVIEW',
      ).length;

      const promoterMap = new Map(promoterRows.map((p) => [p.id, p]));
      const teamMap = new Map(teamRows.map((t) => [t.id, t.name]));
      const supMap = new Map(supRows.map((s) => [s.id, s.name]));

      // Promoter achievement ranking
      const achievementByPromoter = promoterRows.map((p) => {
        const pVisits = approvedVisits.filter((v) => v.performedByPromoterId === p.id);
        const init = pVisits.filter((v) => v.scanType === 'INITIAL').length;
        const resc = pVisits.filter((v) => v.scanType === 'RESCAN').length;
        const att = todayAttendance.find((a) => a.promoterId === p.id);
        const target = att?.targetSnapshot ?? p.defaultTarget;
        const calc = computeAchievementResult(
          init,
          resc,
          target,
          settings.halfDayThreshold,
          settings.fullDayThreshold,
        );
        return {
          promoterId: p.id,
          fullName: p.fullName,
          teamName: p.teamId ? teamMap.get(p.teamId) || '—' : '—',
          supervisorName: p.supervisorId ? supMap.get(p.supervisorId) || '—' : '—',
          target,
          initialCount: init,
          rescanCount: resc,
          totalAchievement: calc.totalAchievement,
          percentage: calc.percentage,
          checkInStatus: att?.checkInStatus || 'NOT_STARTED',
          attendanceResult: att?.attendanceResult || 'PENDING',
        };
      });

      const topPromoters = [...achievementByPromoter]
        .sort((a, b) => b.percentage - a.percentage)
        .slice(0, 6);
      const belowHalfPromoters = achievementByPromoter
        .filter((p) => p.percentage < settings.halfDayThreshold)
        .sort((a, b) => a.percentage - b.percentage)
        .slice(0, 6);
      const latePromoters = todayAttendance
        .filter((a) => a.checkInStatus === 'LATE_IN_GRACE')
        .map((a) => ({
          id: a.id,
          promoterId: a.promoterId,
          fullName: promoterMap.get(a.promoterId)?.fullName || '—',
          checkInAt: a.checkInAt,
          workDate: a.workDate,
        }));

      // Product size availability distribution
      let small = 0;
      let medium = 0;
      let large = 0;
      let unavailable = 0;
      for (const v of approvedVisits) {
        if (v.availabilityStatus === 'UNAVAILABLE') {
          unavailable++;
        } else {
          const sizes = Array.isArray(v.productSizes) ? v.productSizes : [];
          if (sizes.includes('SMALL')) small++;
          if (sizes.includes('MEDIUM')) medium++;
          if (sizes.includes('LARGE')) large++;
        }
      }

      // Daily trend over last 7 days
      const trendMap = new Map<string, { date: string; initial: number; rescan: number }>();
      for (const v of approvedVisits) {
        const curr = trendMap.get(v.workDate) || { date: v.workDate, initial: 0, rescan: 0 };
        if (v.scanType === 'INITIAL') curr.initial++;
        else curr.rescan++;
        trendMap.set(v.workDate, curr);
      }

      // Team performance
      const teamPerformance = teamRows.map((t) => {
        const teamPromoters = promoterRows.filter((p) => p.teamId === t.id);
        const ids = new Set(teamPromoters.map((p) => p.id));
        const tv = approvedVisits.filter((v) => ids.has(v.performedByPromoterId));
        return {
          teamName: t.name,
          initial: tv.filter((v) => v.scanType === 'INITIAL').length,
          rescan: tv.filter((v) => v.scanType === 'RESCAN').length,
          total: tv.length,
        };
      });

      const recentScans = visitsFiltered.slice(0, 8).map((v) => ({
        id: v.id,
        visitCode: v.visitCode,
        scanType: v.scanType,
        outletName: String((v.snapshotJson as Record<string, unknown>)?.outletName || '—'),
        areaText: v.areaText,
        performedByName: promoterMap.get(v.performedByPromoterId)?.fullName || '—',
        isDelegated: Boolean(v.delegationId),
        approvalStatus: v.approvalStatus,
        createdAt: v.createdAt,
      }));

      return res.json({
        dateFrom,
        dateTo,
        today,
        kpis: {
          totalPromoters: promoterRows.length,
          activePromoters: promoterRows.filter((p) => p.status === 'ACTIVE').length,
          presentCount,
          lateCount,
          absentCount,
          checkedOutCount,
          incompleteCheckoutCount,
          initialScansCount,
          rescanCount,
          totalVisitsCount: initialScansCount + rescanCount,
          pendingReviewCount,
        },
        charts: {
          attendanceBreakdown: [
            { name: 'حاضر في الوقت', value: Math.max(0, presentCount - lateCount), fill: '#16a34a' },
            { name: 'متأخر ضمن المهلة', value: lateCount, fill: '#d97706' },
            { name: 'غائب', value: absentCount, fill: '#dc2626' },
            {
              name: 'لم يبدأ',
              value: Math.max(0, promoterRows.filter((p) => p.status === 'ACTIVE').length - presentCount - absentCount),
              fill: '#94a3b8',
            },
          ],
          scanTypeBreakdown: [
            { name: 'المسح الأولي', value: initialScansCount, fill: '#0ea5e9' },
            { name: 'إعادة المسح', value: rescanCount, fill: '#6366f1' },
          ],
          availabilityBreakdown: [
            { name: 'صغير', value: small },
            { name: 'وسط', value: medium },
            { name: 'كبير', value: large },
            { name: 'غير متوفر', value: unavailable },
          ],
          teamPerformance,
          dailyTrend: Array.from(trendMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
          promoterAchievements: achievementByPromoter.slice(0, 10),
        },
        quickTables: {
          topPromoters,
          belowHalfPromoters,
          latePromoters,
          recentScans,
          recentDelegations: allDelegations.slice(0, 6),
          recentAudits: recentAudits.slice(0, 6),
        },
      });
    } catch (error) {
      console.error('Dashboard error:', error);
      return res.status(500).json({ error: 'تعذر تحميل بيانات لوحة المعلومات' });
    }
  },
);

// ======================== PROMOTERS ========================
adminRouter.get(
  '/promoters',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'AUDITOR'),
  async (_req, res) => {
    try {
      const settings = await getSystemSettings();
      const { workDate: today } = getOperationalDateAndTime(settings.timezone);

      const [promoterRows, userRows, teamRows, supRows, schedRows, attRows] = await Promise.all([
        db.select().from(promoters).orderBy(desc(promoters.createdAt)),
        db.select().from(users),
        db.select().from(teams),
        db.select().from(supervisors),
        db.select().from(workSchedules),
        db.select().from(attendanceRecords).where(eq(attendanceRecords.workDate, today)),
      ]);

      const userMap = new Map(userRows.map((u) => [u.id, u]));
      const teamMap = new Map(teamRows.map((t) => [t.id, t]));
      const supMap = new Map(supRows.map((s) => [s.id, s]));
      const schedMap = new Map(schedRows.map((s) => [s.id, s]));
      const attMap = new Map(attRows.map((a) => [a.promoterId, a]));

      const enriched = promoterRows.map((p) => {
        const u = userMap.get(p.userId);
        const att = attMap.get(p.id);
        return {
          ...p,
          accountStatus: u?.accountStatus || p.status,
          lastLoginAt: u?.lastLoginAt || null,
          teamName: p.teamId ? teamMap.get(p.teamId)?.name || '—' : '—',
          supervisorName: p.supervisorId ? supMap.get(p.supervisorId)?.name || '—' : '—',
          scheduleName: p.scheduleId ? schedMap.get(p.scheduleId)?.name || '—' : '—',
          todayStatus: att?.checkInStatus || 'NOT_STARTED',
          todayResult: att?.attendanceResult || 'PENDING',
          todayPercentage: att?.achievementPercentage ?? 0,
          todayAchievementCount: att?.achievementCount ?? 0,
        };
      });

      return res.json({ promoters: enriched });
    } catch (error) {
      console.error('List promoters error:', error);
      return res.status(500).json({ error: 'تعذر جلب قائمة المروجين' });
    }
  },
);

const createPromoterSchema = z.object({
  fullName: z.string().trim().min(2, 'الاسم الكامل مطلوب'),
  phone: phoneSchema,
  password: z.string().min(6, 'كلمة مرور الحساب يجب أن لا تقل عن 6 أحرف'),
  attendancePassword: z.string().min(4, 'كلمة مرور الحضور المستقلة يجب أن لا تقل عن 4 أحرف'),
  teamId: z.number().int().nullable().optional(),
  supervisorId: z.number().int().nullable().optional(),
  scheduleId: z.number().int().nullable().optional(),
  areaName: z.string().trim().min(2, 'المنطقة مطلوبة'),
  defaultTarget: z.number().int().min(1).max(500).default(20),
  defaultRescanTarget: z.number().int().min(1).max(500).default(20),
  status: z.enum(['ACTIVE', 'DISABLED']).default('ACTIVE'),
  adminNotes: z.string().optional(),
});

adminRouter.post(
  '/promoters',
  requireAuth,
  requirePermission('promoters:manage'),
  async (req: AuthRequest, res) => {
    try {
      const parsed = createPromoterSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات غير صالحة' });
      }
      const data = parsed.data;

      const existingPhone = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.phone, data.phone))
        .limit(1);
      if (existingPhone.length > 0) {
        return res.status(409).json({ error: 'رقم الهاتف مسجل مسبقاً لحساب آخر' });
      }

      const created = await db.transaction(async (tx) => {
        const [newUser] = await tx
          .insert(users)
          .values({
            fullName: data.fullName,
            phone: data.phone,
            passwordHash: hashPassword(data.password),
            role: 'PROMOTER',
            accountStatus: data.status,
          })
          .returning();

        const [newPromoter] = await tx
          .insert(promoters)
          .values({
            userId: newUser.id,
            fullName: data.fullName,
            phone: data.phone,
            teamId: data.teamId ?? null,
            supervisorId: data.supervisorId ?? null,
            scheduleId: data.scheduleId ?? null,
            areaName: data.areaName,
            defaultTarget: data.defaultTarget,
            defaultRescanTarget: data.defaultTarget,
            adminNotes: data.adminNotes ?? null,
            status: data.status,
          })
          .returning();

        await tx.insert(attendanceCredentials).values({
          promoterId: newPromoter.id,
          attendancePasswordHash: hashPassword(data.attendancePassword),
          resetByUserId: req.authUser!.id,
        });

        return newPromoter;
      });

      await recordAuditLog({
        actor: req.authUser!,
        action: 'CREATE_PROMOTER',
        entityType: 'promoter',
        entityId: created.id,
        newValues: {
          fullName: created.fullName,
          phone: created.phone,
          areaName: created.areaName,
          defaultTarget: created.defaultTarget,
        },
      });

      return res.status(201).json({ promoter: created });
    } catch (error) {
      console.error('Create promoter error:', error);
      return res.status(500).json({ error: 'تعذر إنشاء حساب المروج' });
    }
  },
);

// Detailed 9-Tab Promoter Profile
adminRouter.get(
  '/promoters/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'AUDITOR'),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) return res.status(400).json({ error: 'معرف غير صالح' });

      const [promoter] = await db.select().from(promoters).where(eq(promoters.id, id)).limit(1);
      if (!promoter) return res.status(404).json({ error: 'المروج غير موجود' });

      const [
        userRows,
        attendanceList,
        ownedOutlets,
        scans,
        delegations,
        audits,
        sessions,
        teamRows,
        supRows,
        schedRows,
      ] = await Promise.all([
        db.select().from(users).where(eq(users.id, promoter.userId)).limit(1),
        db
          .select()
          .from(attendanceRecords)
          .where(eq(attendanceRecords.promoterId, id))
          .orderBy(desc(attendanceRecords.workDate))
          .limit(60),
        db.select().from(outlets).where(eq(outlets.ownerPromoterId, id)).orderBy(desc(outlets.createdAt)),
        db
          .select()
          .from(outletScanVisits)
          .where(eq(outletScanVisits.performedByPromoterId, id))
          .orderBy(desc(outletScanVisits.createdAt))
          .limit(100),
        db
          .select()
          .from(outletDelegations)
          .where(eq(outletDelegations.assignedPromoterId, id))
          .orderBy(desc(outletDelegations.createdAt)),
        db
          .select()
          .from(auditLogs)
          .where(and(eq(auditLogs.entityType, 'promoter'), eq(auditLogs.entityId, String(id))))
          .orderBy(desc(auditLogs.createdAt))
          .limit(50),
        db
          .select({
            id: userSessions.id,
            deviceName: userSessions.deviceName,
            platform: userSessions.platform,
            lastSeenAt: userSessions.lastSeenAt,
            revokedAt: userSessions.revokedAt,
          })
          .from(userSessions)
          .where(and(eq(userSessions.userId, promoter.userId), isNull(userSessions.revokedAt))),
        db.select().from(teams),
        db.select().from(supervisors),
        db.select().from(workSchedules),
      ]);

      const u = userRows[0];
      return res.json({
        promoter: {
          ...promoter,
          accountStatus: u?.accountStatus || promoter.status,
          lastLoginAt: u?.lastLoginAt || null,
          teamName: teamRows.find((t) => t.id === promoter.teamId)?.name || '—',
          supervisorName: supRows.find((s) => s.id === promoter.supervisorId)?.name || '—',
          scheduleName: schedRows.find((s) => s.id === promoter.scheduleId)?.name || '—',
        },
        attendance: attendanceList,
        ownedOutlets,
        initialScans: scans.filter((s) => s.scanType === 'INITIAL'),
        rescanVisits: scans.filter((s) => s.scanType === 'RESCAN'),
        delegations,
        audits,
        activeSessions: sessions,
      });
    } catch (error) {
      console.error('Get promoter profile error:', error);
      return res.status(500).json({ error: 'تعذر جلب ملف المروج' });
    }
  },
);

adminRouter.patch(
  '/promoters/:id',
  requireAuth,
  requirePermission('promoters:manage'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const [existing] = await db.select().from(promoters).where(eq(promoters.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'المروج غير موجود' });

      const {
        fullName,
        phone,
        teamId,
        supervisorId,
        scheduleId,
        areaName,
        defaultTarget,
        defaultRescanTarget,
        adminNotes,
        reason,
      } = req.body;

      const nextTarget =
        defaultTarget !== undefined ? Math.max(1, Number(defaultTarget)) : existing.defaultTarget;

      const [updated] = await db
        .update(promoters)
        .set({
          fullName: fullName ?? existing.fullName,
          phone: phone ?? existing.phone,
          teamId: teamId !== undefined ? teamId : existing.teamId,
          supervisorId: supervisorId !== undefined ? supervisorId : existing.supervisorId,
          scheduleId: scheduleId !== undefined ? scheduleId : existing.scheduleId,
          areaName: areaName ?? existing.areaName,
          defaultTarget: nextTarget,
          defaultRescanTarget: nextTarget,
          adminNotes: adminNotes !== undefined ? adminNotes : existing.adminNotes,
          updatedAt: new Date(),
        })
        .where(eq(promoters.id, id))
        .returning();

      await db
        .update(users)
        .set({
          fullName: updated.fullName,
          phone: updated.phone,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.userId));

      await recordAuditLog({
        actor: req.authUser!,
        action: 'UPDATE_PROMOTER',
        entityType: 'promoter',
        entityId: id,
        oldValues: {
          fullName: existing.fullName,
          teamId: existing.teamId,
          supervisorId: existing.supervisorId,
          defaultTarget: existing.defaultTarget,
        },
        newValues: {
          fullName: updated.fullName,
          teamId: updated.teamId,
          supervisorId: updated.supervisorId,
          defaultTarget: updated.defaultTarget,
        },
        reason: reason || 'تحديث بيانات المروج',
      });

      return res.json({ promoter: updated });
    } catch (error) {
      console.error('Update promoter error:', error);
      return res.status(500).json({ error: 'تعذر تحديث بيانات المروج' });
    }
  },
);

adminRouter.patch(
  '/promoters/:id/status',
  requireAuth,
  requirePermission('promoters:manage'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const status = req.body.status === 'DISABLED' ? 'DISABLED' : 'ACTIVE';
      const [existing] = await db.select().from(promoters).where(eq(promoters.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'المروج غير موجود' });

      await db.transaction(async (tx) => {
        await tx
          .update(promoters)
          .set({ status, updatedAt: new Date() })
          .where(eq(promoters.id, id));
        await tx
          .update(users)
          .set({ accountStatus: status, updatedAt: new Date() })
          .where(eq(users.id, existing.userId));
        if (status === 'DISABLED') {
          await tx
            .update(userSessions)
            .set({ revokedAt: new Date() })
            .where(and(eq(userSessions.userId, existing.userId), isNull(userSessions.revokedAt)));
        }
      });

      await recordAuditLog({
        actor: req.authUser!,
        action: status === 'DISABLED' ? 'DISABLE_PROMOTER' : 'ENABLE_PROMOTER',
        entityType: 'promoter',
        entityId: id,
        oldValues: { status: existing.status },
        newValues: { status },
        reason: req.body.reason || null,
      });

      return res.json({ success: true, status });
    } catch (error) {
      console.error('Toggle promoter status error:', error);
      return res.status(500).json({ error: 'تعذر تغيير حالة الحساب' });
    }
  },
);

adminRouter.post(
  '/promoters/:id/reset-password',
  requireAuth,
  requirePermission('promoters:manage'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const newPassword = String(req.body.newPassword || '');
      if (newPassword.length < 6) {
        return res.status(400).json({ error: 'كلمة المرور يجب أن لا تقل عن 6 أحرف' });
      }
      const [existing] = await db.select().from(promoters).where(eq(promoters.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'المروج غير موجود' });

      await db
        .update(users)
        .set({
          passwordHash: hashPassword(newPassword),
          failedLoginAttempts: 0,
          lockedUntil: null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.userId));

      await recordAuditLog({
        actor: req.authUser!,
        action: 'RESET_ACCOUNT_PASSWORD',
        entityType: 'promoter',
        entityId: id,
        reason: req.body.reason || 'إعادة تعيين كلمة مرور الحساب من الإدارة',
      });

      return res.json({ success: true });
    } catch (error) {
      console.error('Reset promoter password error:', error);
      return res.status(500).json({ error: 'تعذر إعادة تعيين كلمة مرور الحساب' });
    }
  },
);

adminRouter.post(
  '/promoters/:id/reset-attendance-password',
  requireAuth,
  requirePermission('promoters:manage'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const newPassword = String(req.body.newPassword || '');
      if (newPassword.length < 4) {
        return res.status(400).json({ error: 'كلمة مرور الحضور يجب أن لا تقل عن 4 أحرف' });
      }
      const [existing] = await db.select().from(promoters).where(eq(promoters.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'المروج غير موجود' });

      await db
        .insert(attendanceCredentials)
        .values({
          promoterId: id,
          attendancePasswordHash: hashPassword(newPassword),
          failedAttempts: 0,
          lockedUntil: null,
          resetByUserId: req.authUser!.id,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: attendanceCredentials.promoterId,
          set: {
            attendancePasswordHash: hashPassword(newPassword),
            failedAttempts: 0,
            lockedUntil: null,
            resetByUserId: req.authUser!.id,
            updatedAt: new Date(),
          },
        });

      await recordAuditLog({
        actor: req.authUser!,
        action: 'RESET_ATTENDANCE_PASSWORD',
        entityType: 'promoter',
        entityId: id,
        reason: req.body.reason || 'إعادة تعيين كلمة مرور الحضور المستقلة من الإدارة',
      });

      return res.json({ success: true });
    } catch (error) {
      console.error('Reset attendance password error:', error);
      return res.status(500).json({ error: 'تعذر إعادة تعيين كلمة مرور الحضور' });
    }
  },
);

adminRouter.post(
  '/promoters/:id/revoke-sessions',
  requireAuth,
  requirePermission('promoters:manage'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const [existing] = await db.select().from(promoters).where(eq(promoters.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'المروج غير موجود' });

      await db
        .update(userSessions)
        .set({ revokedAt: new Date() })
        .where(and(eq(userSessions.userId, existing.userId), isNull(userSessions.revokedAt)));

      await recordAuditLog({
        actor: req.authUser!,
        action: 'REVOKE_PROMOTER_SESSIONS',
        entityType: 'promoter',
        entityId: id,
        reason: req.body.reason || 'إلغاء جميع جلسات الأجهزة النشطة',
      });

      return res.json({ success: true });
    } catch (error) {
      console.error('Revoke sessions error:', error);
      return res.status(500).json({ error: 'تعذر إلغاء الجلسات' });
    }
  },
);

// ======================== ATTENDANCE (ADMIN) ========================
adminRouter.get(
  '/attendance',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'AUDITOR'),
  async (req, res) => {
    try {
      const settings = await getSystemSettings();
      const { workDate: today } = getOperationalDateAndTime(settings.timezone);
      const workDate = (req.query.workDate as string) || today;

      const promoterRows = await db.select().from(promoters).orderBy(promoters.fullName);
      if (workDate === today) {
        for (const p of promoterRows.filter((x) => x.status === 'ACTIVE')) {
          await recalculateAndGetTodayAttendance(p.id).catch(() => {});
        }
      }

      const [records, teamRows, supRows, schedRows] = await Promise.all([
        db.select().from(attendanceRecords).where(eq(attendanceRecords.workDate, workDate)),
        db.select().from(teams),
        db.select().from(supervisors),
        db.select().from(workSchedules),
      ]);

      const recMap = new Map(records.map((r) => [r.promoterId, r]));
      const teamMap = new Map(teamRows.map((t) => [t.id, t.name]));
      const supMap = new Map(supRows.map((s) => [s.id, s.name]));
      const schedMap = new Map(schedRows.map((s) => [s.id, s]));

      const rows = promoterRows.map((p) => {
        const rec = recMap.get(p.id);
        const sched = p.scheduleId ? schedMap.get(p.scheduleId) : schedRows[0];
        return {
          recordId: rec?.id ?? null,
          promoterId: p.id,
          promoterName: p.fullName,
          phone: p.phone,
          areaName: p.areaName,
          teamName: p.teamId ? teamMap.get(p.teamId) || '—' : '—',
          supervisorName: p.supervisorId ? supMap.get(p.supervisorId) || '—' : '—',
          workDate,
          shiftStartTime: sched?.shiftStartTime || '08:00',
          checkOutAvailableTime: sched?.checkOutAvailableTime || '15:00',
          checkOutCloseTime: sched?.checkOutCloseTime || '16:00',
          checkInAt: rec?.checkInAt || null,
          checkInMethod: rec?.checkInMethod || null,
          checkInStatus: rec?.checkInStatus || 'NOT_STARTED',
          checkOutAt: rec?.checkOutAt || null,
          checkOutMethod: rec?.checkOutMethod || null,
          attendanceResult: rec?.attendanceResult || 'PENDING',
          dailyTaskMode: rec?.dailyTaskMode || null,
          targetSnapshot: rec?.targetSnapshot ?? p.defaultTarget,
          rescanTargetSnapshot: rec?.rescanTargetSnapshot ?? p.defaultRescanTarget ?? p.defaultTarget,
          initialCount: rec?.initialCountSnapshot ?? 0,
          rescanCount: rec?.rescanCountSnapshot ?? 0,
          achievementCount: rec?.achievementCount ?? 0,
          achievementPercentage: rec?.achievementPercentage ?? 0,
          offlineSubmitted: rec?.offlineSubmitted ?? false,
          adminNote: rec?.adminNote || null,
        };
      });

      return res.json({ workDate, records: rows });
    } catch (error) {
      console.error('Admin attendance list error:', error);
      return res.status(500).json({ error: 'تعذر جلب سجل الحضور والانصراف' });
    }
  },
);

adminRouter.post(
  '/attendance/admin-adjustment',
  requireAuth,
  requirePermission('attendance:adjust'),
  async (req: AuthRequest, res) => {
    try {
      const { promoterId, workDate, checkInStatus, attendanceResult, reason } = req.body;
      if (!promoterId || !workDate || !reason || String(reason).trim().length < 3) {
        return res.status(400).json({ error: 'يجب إدخال سبب واضح للتعديل الإداري على الدوام' });
      }

      const [promoter] = await db
        .select()
        .from(promoters)
        .where(eq(promoters.id, Number(promoterId)))
        .limit(1);
      if (!promoter) return res.status(404).json({ error: 'المروج غير موجود' });

      const [existing] = await db
        .select()
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.promoterId, promoter.id),
            eq(attendanceRecords.workDate, workDate),
          ),
        )
        .limit(1);

      let saved;
      if (existing) {
        const [updated] = await db
          .update(attendanceRecords)
          .set({
            checkInStatus: checkInStatus || existing.checkInStatus,
            attendanceResult: attendanceResult || existing.attendanceResult,
            adminNote: String(reason).trim(),
            updatedAt: new Date(),
          })
          .where(eq(attendanceRecords.id, existing.id))
          .returning();
        saved = updated;
      } else {
        const [inserted] = await db
          .insert(attendanceRecords)
          .values({
            promoterId: promoter.id,
            workDate,
            checkInAt: checkInStatus === 'ON_TIME' ? new Date() : null,
            checkInMethod: 'ADMIN_OVERRIDE',
            checkInStatus: checkInStatus || 'ON_TIME',
            attendanceResult: attendanceResult || 'EXCUSED_LEAVE',
            targetSnapshot: promoter.defaultTarget,
            adminNote: String(reason).trim(),
          })
          .returning();
        saved = inserted;
      }

      await recordAuditLog({
        actor: req.authUser!,
        action: 'ATTENDANCE_ADMIN_ADJUSTMENT',
        entityType: 'attendance',
        entityId: saved.id,
        oldValues: existing
          ? { checkInStatus: existing.checkInStatus, attendanceResult: existing.attendanceResult }
          : null,
        newValues: {
          checkInStatus: saved.checkInStatus,
          attendanceResult: saved.attendanceResult,
        },
        reason: String(reason).trim(),
      });

      await createNotification({
        userId: promoter.userId,
        title: 'تحديث إداري على سجل الدوام',
        body: `قامت الإدارة بمعالجة سجل دوامك ليوم ${workDate}: ${String(reason).trim()}`,
        type: 'INFO',
        entityType: 'attendance',
        entityId: saved.id,
      });

      return res.json({ record: saved });
    } catch (error) {
      console.error('Admin attendance adjustment error:', error);
      return res.status(500).json({ error: 'تعذر حفظ التعديل الإداري للدوام' });
    }
  },
);

// ======================== SCHEDULES & EXCEPTIONS ========================
adminRouter.get(
  '/schedules',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'AUDITOR'),
  async (_req, res) => {
  try {
    const [schedulesList, exceptionsList] = await Promise.all([
      db.select().from(workSchedules).orderBy(workSchedules.id),
      db.select().from(scheduleExceptions).orderBy(desc(scheduleExceptions.createdAt)).limit(50),
    ]);
    return res.json({ schedules: schedulesList, exceptions: exceptionsList });
  } catch (error) {
    console.error('Fetch schedules error:', error);
    return res.status(500).json({ error: 'تعذر جلب جداول الدوام' });
  }
});

adminRouter.post(
  '/schedules',
  requireAuth,
  requirePermission('schedules:manage'),
  async (req: AuthRequest, res) => {
    try {
      const {
        name,
        timezone,
        checkInOpenTime,
        shiftStartTime,
        graceMinutes,
        checkOutAvailableTime,
        checkOutCloseTime,
        workDays,
        checkInMethod,
        checkOutMethod,
        defaultTarget,
        defaultRescanTarget,
      } = req.body;

      if (!name || String(name).trim().length < 2) {
        return res.status(400).json({ error: 'اسم جدول الدوام مطلوب' });
      }

      const unifiedScheduleTarget = Math.max(1, Number(defaultTarget ?? 20));
      const [created] = await db
        .insert(workSchedules)
        .values({
          name: String(name).trim(),
          timezone: timezone || 'Asia/Aden',
          checkInOpenTime: checkInOpenTime || '07:30',
          shiftStartTime: shiftStartTime || '08:00',
          graceMinutes: Number(graceMinutes ?? 30),
          checkOutAvailableTime: checkOutAvailableTime || '15:00',
          checkOutCloseTime: checkOutCloseTime || '16:00',
          workDays: Array.isArray(workDays) ? workDays : [0, 1, 2, 3, 4, 6],
          checkInMethod: checkInMethod || 'BIOMETRIC_OR_PASSWORD',
          checkOutMethod: checkOutMethod || 'BIOMETRIC_OR_PASSWORD',
          defaultTarget: unifiedScheduleTarget,
          defaultRescanTarget: unifiedScheduleTarget,
          status: 'ACTIVE',
        })
        .returning();

      await recordAuditLog({
        actor: req.authUser!,
        action: 'CREATE_WORK_SCHEDULE',
        entityType: 'schedule',
        entityId: created.id,
        newValues: {
          name: created.name,
          shiftStartTime: created.shiftStartTime,
          checkOutAvailableTime: created.checkOutAvailableTime,
          checkOutCloseTime: created.checkOutCloseTime,
          defaultTarget: created.defaultTarget,
          defaultRescanTarget: created.defaultRescanTarget,
        },
      });

      return res.status(201).json({ schedule: created });
    } catch (error) {
      console.error('Create schedule error:', error);
      return res.status(500).json({ error: 'تعذر إنشاء جدول الدوام' });
    }
  },
);

adminRouter.patch(
  '/schedules/:id',
  requireAuth,
  requirePermission('schedules:manage'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const [existing] = await db
        .select()
        .from(workSchedules)
        .where(eq(workSchedules.id, id))
        .limit(1);
      if (!existing) return res.status(404).json({ error: 'الجدول غير موجود' });

      const nextScheduleTarget =
        req.body.defaultTarget !== undefined
          ? Math.max(1, Number(req.body.defaultTarget))
          : existing.defaultTarget;

      const [updated] = await db
        .update(workSchedules)
        .set({
          name: req.body.name ?? existing.name,
          checkInOpenTime: req.body.checkInOpenTime ?? existing.checkInOpenTime,
          shiftStartTime: req.body.shiftStartTime ?? existing.shiftStartTime,
          graceMinutes:
            req.body.graceMinutes !== undefined
              ? Number(req.body.graceMinutes)
              : existing.graceMinutes,
          checkOutAvailableTime: req.body.checkOutAvailableTime ?? existing.checkOutAvailableTime,
          checkOutCloseTime: req.body.checkOutCloseTime ?? existing.checkOutCloseTime,
          workDays: Array.isArray(req.body.workDays) ? req.body.workDays : existing.workDays,
          checkInMethod: req.body.checkInMethod ?? existing.checkInMethod,
          checkOutMethod: req.body.checkOutMethod ?? existing.checkOutMethod,
          defaultTarget: nextScheduleTarget,
          defaultRescanTarget: nextScheduleTarget,
          status: req.body.status ?? existing.status,
        })
        .where(eq(workSchedules.id, id))
        .returning();

      await recordAuditLog({
        actor: req.authUser!,
        action: 'UPDATE_WORK_SCHEDULE',
        entityType: 'schedule',
        entityId: id,
        oldValues: {
          shiftStartTime: existing.shiftStartTime,
          graceMinutes: existing.graceMinutes,
          checkOutAvailableTime: existing.checkOutAvailableTime,
          checkOutCloseTime: existing.checkOutCloseTime,
          defaultTarget: existing.defaultTarget,
          defaultRescanTarget: existing.defaultRescanTarget,
        },
        newValues: {
          shiftStartTime: updated.shiftStartTime,
          graceMinutes: updated.graceMinutes,
          checkOutAvailableTime: updated.checkOutAvailableTime,
          checkOutCloseTime: updated.checkOutCloseTime,
          defaultTarget: updated.defaultTarget,
          defaultRescanTarget: updated.defaultRescanTarget,
        },
      });

      return res.json({ schedule: updated });
    } catch (error) {
      console.error('Update schedule error:', error);
      return res.status(500).json({ error: 'تعذر تحديث جدول الدوام' });
    }
  },
);

adminRouter.delete(
  '/schedules/:id',
  requireAuth,
  requirePermission('schedules:manage'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) {
        return res.status(400).json({ error: 'معرف الجدول غير صالح' });
      }
      const allSchedules = await db.select().from(workSchedules).orderBy(workSchedules.id);
      const existing = allSchedules.find((s) => s.id === id);
      if (!existing) {
        return res.status(404).json({ error: 'جدول الدوام غير موجود' });
      }
      if (allSchedules.length <= 1) {
        return res
          .status(400)
          .json({ error: 'لا يمكن حذف جدول الدوام الوحيد في النظام — أنشئ جدولاً آخر أولاً' });
      }

      const fallback = allSchedules.find((s) => s.id !== id && s.status === 'ACTIVE') || allSchedules.find((s) => s.id !== id)!;
      await db
        .update(promoters)
        .set({ scheduleId: fallback.id })
        .where(eq(promoters.scheduleId, id));

      await db.delete(workSchedules).where(eq(workSchedules.id, id));

      await recordAuditLog({
        actor: req.authUser!,
        action: 'DELETE_WORK_SCHEDULE',
        entityType: 'schedule',
        entityId: id,
        oldValues: {
          name: existing.name,
          checkInOpenTime: existing.checkInOpenTime,
          shiftStartTime: existing.shiftStartTime,
          graceMinutes: existing.graceMinutes,
          checkOutAvailableTime: existing.checkOutAvailableTime,
          checkOutCloseTime: existing.checkOutCloseTime,
        },
        newValues: { reassignedPromotersToScheduleId: fallback.id },
      });

      return res.json({ ok: true, deletedId: id, reassignedToScheduleId: fallback.id });
    } catch (error) {
      console.error('Delete schedule error:', error);
      return res.status(500).json({ error: 'تعذر حذف جدول الدوام' });
    }
  },
);

adminRouter.post(
  '/schedules/exceptions',
  requireAuth,
  requirePermission('schedules:manage'),
  async (req: AuthRequest, res) => {
    try {
      const { promoterId, teamId, workDate, exceptionType, overrideValues, reason } = req.body;
      if (!workDate || !exceptionType || !reason) {
        return res.status(400).json({ error: 'التاريخ ونوع الاستثناء والسبب مطلوبة' });
      }
      const [created] = await db
        .insert(scheduleExceptions)
        .values({
          promoterId: promoterId ? Number(promoterId) : null,
          teamId: teamId ? Number(teamId) : null,
          workDate,
          exceptionType,
          overrideValues: overrideValues || {},
          reason: String(reason).trim(),
          createdByUserId: req.authUser!.id,
        })
        .returning();

      await recordAuditLog({
        actor: req.authUser!,
        action: 'CREATE_SCHEDULE_EXCEPTION',
        entityType: 'schedule_exception',
        entityId: created.id,
        newValues: { workDate, exceptionType, promoterId, teamId },
        reason: String(reason).trim(),
      });

      return res.status(201).json({ exception: created });
    } catch (error) {
      console.error('Create schedule exception error:', error);
      return res.status(500).json({ error: 'تعذر حفظ استثناء الجدول' });
    }
  },
);

// ======================== TARGETS ========================
adminRouter.get(
  '/targets',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'AUDITOR'),
  async (req, res) => {
  try {
    const settings = await getSystemSettings();
    const { workDate: today } = getOperationalDateAndTime(settings.timezone);
    const workDate = (req.query.workDate as string) || today;

    const [promoterRows, targetOverrides, visits] = await Promise.all([
      db.select().from(promoters).orderBy(promoters.fullName),
      db.select().from(dailyTargets).where(eq(dailyTargets.workDate, workDate)),
      db
        .select()
        .from(outletScanVisits)
        .where(
          and(
            eq(outletScanVisits.workDate, workDate),
            eq(outletScanVisits.approvalStatus, 'APPROVED'),
          ),
        ),
    ]);

    const overrideMap = new Map(targetOverrides.map((t) => [t.promoterId, t]));

    const rows = promoterRows.map((p) => {
      const override = overrideMap.get(p.id);
      const target = override?.targetCount ?? p.defaultTarget;
      const pv = visits.filter((v) => v.performedByPromoterId === p.id);
      const initialCount = pv.filter((v) => v.scanType === 'INITIAL').length;
      const rescanCount = pv.filter((v) => v.scanType === 'RESCAN').length;
      const calc = computeAchievementResult(
        initialCount,
        rescanCount,
        target,
        settings.halfDayThreshold,
        settings.fullDayThreshold,
        target,
      );
      return {
        promoterId: p.id,
        promoterName: p.fullName,
        defaultTarget: p.defaultTarget,
        defaultRescanTarget: p.defaultTarget,
        effectiveTarget: target,
        effectiveRescanTarget: target,
        hasDayOverride: overrideMap.has(p.id),
        initialCount,
        initialPercentage: calc.initialPercentage,
        rescanCount,
        rescanPercentage: calc.rescanPercentage,
        totalAchievement: calc.totalAchievement,
        percentage: calc.percentage,
        expectedResult: calc.result,
      };
    });

    return res.json({ workDate, targets: rows });
  } catch (error) {
    console.error('Targets error:', error);
    return res.status(500).json({ error: 'تعذر جلب الأهداف اليومية' });
  }
});

adminRouter.post(
  '/targets',
  requireAuth,
  requirePermission('targets:manage'),
  async (req: AuthRequest, res) => {
    try {
      const { promoterId, workDate, targetCount, updateDefault } = req.body;
      const pid = Number(promoterId);
      const count = Number(targetCount);
      if (!pid || !count || count < 1) {
        return res.status(400).json({ error: 'يرجى تحديد المروج وعدد المنافذ المطلوبة بشكل صحيح' });
      }
      const settings = await getSystemSettings();

      if (updateDefault) {
        await db
          .update(promoters)
          .set({ defaultTarget: count, defaultRescanTarget: count, updatedAt: new Date() })
          .where(eq(promoters.id, pid));
      }

      if (workDate) {
        await db
          .insert(dailyTargets)
          .values({
            promoterId: pid,
            workDate,
            targetCount: count,
            rescanTargetCount: count,
            policyVersion: settings.policyVersion,
            createdByUserId: req.authUser!.id,
          })
          .onConflictDoUpdate({
            target: [dailyTargets.promoterId, dailyTargets.workDate],
            set: {
              targetCount: count,
              rescanTargetCount: count,
              createdByUserId: req.authUser!.id,
            },
          });

        // Also update today's attendance snapshot if already created so the promoter sees the new target immediately
        await db
          .update(attendanceRecords)
          .set({
            targetSnapshot: count,
            rescanTargetSnapshot: count,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(attendanceRecords.promoterId, pid),
              eq(attendanceRecords.workDate, workDate),
            ),
          );
      }

      await recordAuditLog({
        actor: req.authUser!,
        action: 'UPDATE_TARGET',
        entityType: 'promoter',
        entityId: pid,
        newValues: {
          workDate: workDate || 'default',
          targetCount: count,
          updateDefault,
        },
      });

      return res.json({ success: true });
    } catch (error) {
      console.error('Set target error:', error);
      return res.status(500).json({ error: 'تعذر تحديث عدد المنافذ المطلوبة' });
    }
  },
);

// ======================== REFERENCE CRUD (TEAMS, SUPERVISORS, DISTRIBUTORS) ========================
adminRouter.post(
  '/teams',
  requireAuth,
  requirePermission('reference:manage'),
  async (req: AuthRequest, res) => {
    try {
      const { name, areaName } = req.body;
      if (!name || !areaName) return res.status(400).json({ error: 'اسم الفريق والمنطقة مطلوبان' });
      const [created] = await db
        .insert(teams)
        .values({ name: String(name).trim(), areaName: String(areaName).trim(), status: 'ACTIVE' })
        .returning();
      await recordAuditLog({
        actor: req.authUser!,
        action: 'CREATE_TEAM',
        entityType: 'team',
        entityId: created.id,
        newValues: { name: created.name, areaName: created.areaName },
      });
      return res.status(201).json({ team: created });
    } catch (error) {
      console.error('Create team error:', error);
      return res.status(500).json({ error: 'تعذر إضافة الفريق' });
    }
  },
);

adminRouter.patch(
  '/teams/:id',
  requireAuth,
  requirePermission('reference:manage'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const [existing] = await db.select().from(teams).where(eq(teams.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'الفريق غير موجود' });
      const [updated] = await db
        .update(teams)
        .set({
          name: req.body.name ?? existing.name,
          areaName: req.body.areaName ?? existing.areaName,
          status: req.body.status ?? existing.status,
        })
        .where(eq(teams.id, id))
        .returning();
      return res.json({ team: updated });
    } catch (error) {
      console.error('Update team error:', error);
      return res.status(500).json({ error: 'تعذر تحديث الفريق' });
    }
  },
);

adminRouter.post(
  '/supervisors',
  requireAuth,
  requirePermission('reference:manage'),
  async (req: AuthRequest, res) => {
    try {
      const { name, phone, teamId } = req.body;
      if (!name || !phone) return res.status(400).json({ error: 'اسم المشرف ورقم الهاتف مطلوبان' });
      const [created] = await db
        .insert(supervisors)
        .values({
          name: String(name).trim(),
          phone: String(phone).trim(),
          teamId: teamId ? Number(teamId) : null,
          status: 'ACTIVE',
        })
        .returning();
      await recordAuditLog({
        actor: req.authUser!,
        action: 'CREATE_SUPERVISOR',
        entityType: 'supervisor',
        entityId: created.id,
        newValues: { name: created.name, phone: created.phone },
      });
      return res.status(201).json({ supervisor: created });
    } catch (error) {
      console.error('Create supervisor error:', error);
      return res.status(500).json({ error: 'تعذر إضافة المشرف' });
    }
  },
);

adminRouter.patch(
  '/supervisors/:id',
  requireAuth,
  requirePermission('reference:manage'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const [existing] = await db
        .select()
        .from(supervisors)
        .where(eq(supervisors.id, id))
        .limit(1);
      if (!existing) return res.status(404).json({ error: 'المشرف غير موجود' });
      const [updated] = await db
        .update(supervisors)
        .set({
          name: req.body.name ?? existing.name,
          phone: req.body.phone ?? existing.phone,
          teamId: req.body.teamId !== undefined ? req.body.teamId : existing.teamId,
          status: req.body.status ?? existing.status,
        })
        .where(eq(supervisors.id, id))
        .returning();
      return res.json({ supervisor: updated });
    } catch (error) {
      console.error('Update supervisor error:', error);
      return res.status(500).json({ error: 'تعذر تحديث بيانات المشرف' });
    }
  },
);

adminRouter.post(
  '/distributors',
  requireAuth,
  requirePermission('reference:manage'),
  async (req: AuthRequest, res) => {
    try {
      const { name, phone, areaName, supervisorId } = req.body;
      if (!name || !areaName) return res.status(400).json({ error: 'اسم الموزع والمنطقة مطلوبان' });
      const [created] = await db
        .insert(distributors)
        .values({
          name: String(name).trim(),
          phone: phone ? String(phone).trim() : null,
          areaName: String(areaName).trim(),
          supervisorId: supervisorId ? Number(supervisorId) : null,
          status: 'ACTIVE',
        })
        .returning();
      await recordAuditLog({
        actor: req.authUser!,
        action: 'CREATE_DISTRIBUTOR',
        entityType: 'distributor',
        entityId: created.id,
        newValues: { name: created.name, areaName: created.areaName },
      });
      return res.status(201).json({ distributor: created });
    } catch (error) {
      console.error('Create distributor error:', error);
      return res.status(500).json({ error: 'تعذر إضافة الموزع' });
    }
  },
);

adminRouter.patch(
  '/distributors/:id',
  requireAuth,
  requirePermission('reference:manage'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const [existing] = await db
        .select()
        .from(distributors)
        .where(eq(distributors.id, id))
        .limit(1);
      if (!existing) return res.status(404).json({ error: 'الموزع غير موجود' });
      const [updated] = await db
        .update(distributors)
        .set({
          name: req.body.name ?? existing.name,
          phone: req.body.phone !== undefined ? req.body.phone : existing.phone,
          areaName: req.body.areaName ?? existing.areaName,
          supervisorId:
            req.body.supervisorId !== undefined ? req.body.supervisorId : existing.supervisorId,
          status: req.body.status ?? existing.status,
        })
        .where(eq(distributors.id, id))
        .returning();
      return res.json({ distributor: updated });
    } catch (error) {
      console.error('Update distributor error:', error);
      return res.status(500).json({ error: 'تعذر تحديث بيانات الموزع' });
    }
  },
);

// ======================== USERS & ROLES (SUPER_ADMIN) ========================
adminRouter.get(
  '/users',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'ADMIN'),
  async (_req, res) => {
    try {
      const list = await db
        .select({
          id: users.id,
          fullName: users.fullName,
          phone: users.phone,
          email: users.email,
          role: users.role,
          accountStatus: users.accountStatus,
          lastLoginAt: users.lastLoginAt,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt));
      return res.json({ users: list });
    } catch (error) {
      console.error('List users error:', error);
      return res.status(500).json({ error: 'تعذر جلب المستخدمين' });
    }
  },
);

adminRouter.post(
  '/users',
  requireAuth,
  requirePermission('users:manage'),
  async (req: AuthRequest, res) => {
    try {
      const { fullName, email, phone, password, role } = req.body;
      if (!fullName || !password || !role || (!email && !phone)) {
        return res.status(400).json({ error: 'الاسم والدور وكلمة المرور والبريد/الهاتف مطلوبة' });
      }
      if (!['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'AUDITOR'].includes(role)) {
        return res.status(400).json({ error: 'دور إداري غير صالح' });
      }
      const [created] = await db
        .insert(users)
        .values({
          fullName: String(fullName).trim(),
          email: email ? String(email).trim() : null,
          phone: phone ? String(phone).trim() : null,
          passwordHash: hashPassword(String(password)),
          role,
          accountStatus: 'ACTIVE',
        })
        .returning({
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          phone: users.phone,
          role: users.role,
          accountStatus: users.accountStatus,
        });

      await recordAuditLog({
        actor: req.authUser!,
        action: 'CREATE_ADMIN_USER',
        entityType: 'user',
        entityId: created.id,
        newValues: { fullName: created.fullName, role: created.role },
      });

      return res.status(201).json({ user: created });
    } catch (error) {
      console.error('Create admin user error:', error);
      return res.status(500).json({ error: 'تعذر إنشاء المستخدم الإداري (ربما البريد أو الهاتف مستخدم)' });
    }
  },
);

adminRouter.patch(
  '/users/:id/status',
  requireAuth,
  requirePermission('users:manage'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (id === req.authUser!.id) {
        return res.status(400).json({ error: 'لا يمكنك تعطيل حسابك الشخصي' });
      }
      const accountStatus = req.body.accountStatus === 'DISABLED' ? 'DISABLED' : 'ACTIVE';
      await db
        .update(users)
        .set({ accountStatus, updatedAt: new Date() })
        .where(eq(users.id, id));
      await recordAuditLog({
        actor: req.authUser!,
        action: 'UPDATE_USER_STATUS',
        entityType: 'user',
        entityId: id,
        newValues: { accountStatus },
      });
      return res.json({ success: true });
    } catch (error) {
      console.error('Update user status error:', error);
      return res.status(500).json({ error: 'تعذر تحديث حالة المستخدم' });
    }
  },
);

// ======================== NOTIFICATIONS ========================
adminRouter.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const list = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.authUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(50);
    return res.json({ notifications: list });
  } catch (error) {
    console.error('Fetch notifications error:', error);
    return res.status(500).json({ error: 'تعذر جلب الإشعارات' });
  }
});

adminRouter.patch('/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.id, id), eq(notifications.userId, req.authUser!.id)));
    return res.json({ success: true });
  } catch (error) {
    console.error('Read notification error:', error);
    return res.status(500).json({ error: 'تعذر تحديث الإشعار' });
  }
});

adminRouter.post('/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.userId, req.authUser!.id), isNull(notifications.readAt)));
    return res.json({ success: true });
  } catch (error) {
    console.error('Read all notifications error:', error);
    return res.status(500).json({ error: 'تعذر تحديث الإشعارات' });
  }
});

// ======================== AUDIT LOGS ========================
adminRouter.get(
  '/audit-logs',
  requireAuth,
  requirePermission('audit:view'),
  async (req, res) => {
    try {
      const entityType = req.query.entityType as string | undefined;
      const list = entityType
        ? await db
            .select()
            .from(auditLogs)
            .where(eq(auditLogs.entityType, entityType))
            .orderBy(desc(auditLogs.createdAt))
            .limit(150)
        : await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(150);
      return res.json({ logs: list });
    } catch (error) {
      console.error('Audit logs error:', error);
      return res.status(500).json({ error: 'تعذر جلب سجل التدقيق' });
    }
  },
);

// ======================== SYSTEM SETTINGS ========================
adminRouter.get('/settings', requireAuth, async (_req, res) => {
  const settings = await getSystemSettings();
  return res.json({ settings });
});

adminRouter.patch(
  '/settings',
  requireAuth,
  requirePermission('settings:manage'),
  async (req: AuthRequest, res) => {
    try {
      const allowedKeys = [
        'timezone',
        'halfDayThreshold',
        'fullDayThreshold',
        'allowGalleryUpload',
        'offlineAttendancePolicy',
        'competitorsList',
        'allowManualCompetitor',
        'allowNoNotesShortcut',
      ];
      const before = await getSystemSettings();
      const updates: Record<string, unknown> = {};

      for (const key of allowedKeys) {
        if (req.body[key] !== undefined) {
          updates[key] = req.body[key];
          await db
            .insert(systemSettings)
            .values({ key, value: req.body[key], updatedByUserId: req.authUser!.id })
            .onConflictDoUpdate({
              target: systemSettings.key,
              set: {
                value: req.body[key],
                updatedByUserId: req.authUser!.id,
                updatedAt: new Date(),
              },
            });
        }
      }

      await recordAuditLog({
        actor: req.authUser!,
        action: 'UPDATE_SYSTEM_SETTINGS',
        entityType: 'settings',
        entityId: 'global',
        oldValues: before as unknown as Record<string, unknown>,
        newValues: updates,
        reason: req.body.reason || 'تحديث إعدادات وسياسات النظام',
      });

      const after = await getSystemSettings();
      return res.json({ settings: after });
    } catch (error) {
      console.error('Update settings error:', error);
      return res.status(500).json({ error: 'تعذر حفظ إعدادات النظام' });
    }
  },
);

// Export sql helper usage check
export const _sqlCheck = sql;
