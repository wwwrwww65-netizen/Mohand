import crypto from 'node:crypto';
import { Router } from 'express';
import { and, eq, isNull, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { attendanceCredentials, promoters, userSessions, users } from '../db/schema.ts';
import { generateSessionToken, hashPassword, verifyPassword } from '../lib/security.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { ROLE_PERMISSIONS } from '../shared/business-rules.ts';
import type { UserRole } from '../shared/types.ts';
import { ensureBaseReferenceData, recordAuditLog } from './helpers.ts';

export const authRouter = Router();

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 10 * 60 * 1000; // 10 minutes
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

// Check bootstrap status (whether an initial password-based Super Admin exists)
authRouter.get('/bootstrap-status', async (_req, res) => {
  try {
    await ensureBaseReferenceData();
    const admins = await db
      .select({ id: users.id, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.role, 'SUPER_ADMIN'));
    const hasPasswordAdmin = admins.some((a) => Boolean(a.passwordHash));
    const hasEnvAdminPass = Boolean(process.env.RINGO_ADMIN_PASSWORD?.trim());
    return res.json({
      needsFirstRunAdminSetup: !hasPasswordAdmin && !hasEnvAdminPass,
      hasSuperAdmin: admins.length > 0,
    });
  } catch (error) {
    console.error('Bootstrap status failed:', error);
    return res.status(500).json({ error: 'تعذر التحقق من حالة التهيئة الأولية للنظام' });
  }
});

// One-time atomic first-run Super Admin setup (locks itself permanently once claimed)
const setupSchema = z.object({
  fullName: z.string().trim().min(2, 'الاسم الكامل مطلوب'),
  phone: z.string().trim().min(7, 'رقم الهاتف مطلوب'),
  email: z.string().trim().email('البريد الإلكتروني غير صالح'),
  password: z.string().min(6, 'كلمة المرور يجب أن لا تقل عن 6 أحرف'),
});

authRouter.post('/bootstrap-admin', async (req, res) => {
  try {
    if (process.env.RINGO_ADMIN_PASSWORD?.trim()) {
      return res.status(403).json({ error: 'تم إعداد كلمة مرور الإدارة عبر إعدادات الخادم' });
    }
    const parsed = setupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات غير صالحة' });
    }

    await ensureBaseReferenceData();

    const existingPasswordAdmin = await db
      .select({ id: users.id, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.role, 'SUPER_ADMIN'));

    if (existingPasswordAdmin.some((a) => Boolean(a.passwordHash))) {
      return res.status(409).json({ error: 'تم إعداد حساب مدير النظام مسبقاً' });
    }

    const { fullName, phone, email, password } = parsed.data;
    const passwordHash = hashPassword(password);

    // Check if an admin exists via Firebase Google sign-in with this email
    const [existingByEmail] = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    let adminUser;
    if (existingByEmail) {
      const [updated] = await db
        .update(users)
        .set({
          fullName,
          phone,
          passwordHash,
          role: 'SUPER_ADMIN',
          accountStatus: 'ACTIVE',
          updatedAt: new Date(),
        })
        .where(eq(users.id, existingByEmail.id))
        .returning();
      adminUser = updated;
    } else {
      const [inserted] = await db
        .insert(users)
        .values({
          fullName,
          phone,
          email,
          passwordHash,
          role: 'SUPER_ADMIN',
          accountStatus: 'ACTIVE',
        })
        .returning();
      adminUser = inserted;
    }

    const { rawToken, tokenHash } = generateSessionToken();
    const deviceId = (req.headers['x-device-id'] as string) || 'web-setup';
    await db.insert(userSessions).values({
      userId: adminUser.id,
      tokenHash,
      deviceIdentifier: deviceId,
      deviceName: 'متصفح الإدارة — التهيئة الأولية',
      platform: 'WEB',
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    });

    await recordAuditLog({
      actor: { id: adminUser.id, fullName: adminUser.fullName, role: 'SUPER_ADMIN' },
      action: 'BOOTSTRAP_SUPER_ADMIN',
      entityType: 'user',
      entityId: adminUser.id,
      newValues: { email, phone, role: 'SUPER_ADMIN' },
      reason: 'التهيئة الأولية لمدير النظام',
    });

    return res.status(201).json({
      token: rawToken,
      user: {
        id: adminUser.id,
        uid: adminUser.uid,
        phone: adminUser.phone,
        email: adminUser.email,
        fullName: adminUser.fullName,
        role: adminUser.role,
        accountStatus: adminUser.accountStatus,
        promoterId: null,
        teamId: null,
        supervisorId: null,
        defaultTarget: null,
        areaName: null,
        permissions: ROLE_PERMISSIONS.SUPER_ADMIN,
      },
    });
  } catch (error) {
    console.error('Bootstrap admin failed:', error);
    return res.status(500).json({ error: 'تعذر إنشاء حساب مدير النظام الأول' });
  }
});

// Unified Login (Phone OR Email + Password) — NEVER triggers attendance!
const loginSchema = z.object({
  identifier: z.string().trim().min(3, 'رقم الهاتف أو البريد الإلكتروني مطلوب'),
  password: z.string().min(1, 'كلمة المرور مطلوبة'),
  portal: z.enum(['ADMIN', 'PROMOTER']).optional(),
  deviceName: z.string().optional(),
  platform: z.enum(['WEB', 'ANDROID']).optional(),
});

const UNIFIED_LOGIN_ERROR = 'بيانات الدخول غير صحيحة، يرجى التحقق والمحاولة مرة أخرى';

authRouter.post('/login', async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات غير صالحة' });
    }

    const { identifier, password, portal, deviceName, platform } = parsed.data;
    const normalized = identifier.trim();

    const [userRow] = await db
      .select()
      .from(users)
      .where(or(eq(users.phone, normalized), eq(users.email, normalized)))
      .limit(1);

    if (!userRow) {
      return res.status(401).json({ error: UNIFIED_LOGIN_ERROR });
    }

    if (userRow.accountStatus !== 'ACTIVE') {
      return res.status(403).json({
        error: 'هذا الحساب معطّل حالياً، يرجى التواصل مع الإدارة',
      });
    }

    // Lockout check
    if (userRow.lockedUntil && userRow.lockedUntil.getTime() > Date.now()) {
      const remainingMins = Math.ceil((userRow.lockedUntil.getTime() - Date.now()) / 60000);
      return res.status(429).json({
        error: `تم إيقاف محاولات الدخول مؤقتاً بسبب تكرار المحاولات الخاطئة. يرجى المحاولة بعد ${remainingMins} دقيقة.`,
      });
    }

    // Check password (also honor env RINGO_ADMIN_PASSWORD override for SUPER_ADMIN if set)
    const envPass = process.env.RINGO_ADMIN_PASSWORD?.trim();
    let envAdminOverride = false;
    if (userRow.role === 'SUPER_ADMIN' && envPass) {
      const a = Buffer.from(password, 'utf8');
      const b = Buffer.from(envPass, 'utf8');
      envAdminOverride = a.length === b.length && crypto.timingSafeEqual(a, b);
    }

    const isValid = envAdminOverride || verifyPassword(password, userRow.passwordHash);

    if (!isValid) {
      const attempts = userRow.failedLoginAttempts + 1;
      const shouldLock = attempts >= MAX_FAILED_ATTEMPTS;
      await db
        .update(users)
        .set({
          failedLoginAttempts: shouldLock ? 0 : attempts,
          lockedUntil: shouldLock ? new Date(Date.now() + LOCK_DURATION_MS) : null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userRow.id));

      return res.status(401).json({ error: UNIFIED_LOGIN_ERROR });
    }

    // Enforce portal role separation
    if (portal === 'PROMOTER' && userRow.role !== 'PROMOTER') {
      return res.status(403).json({
        error: 'هذا الحساب إداري؛ يرجى تسجيل الدخول عبر بوابة الإدارة للكمبيوتر',
      });
    }
    if (portal === 'ADMIN' && userRow.role === 'PROMOTER') {
      return res.status(403).json({
        error: 'حساب المروج مخصص لتطبيق المروجين الميداني ولا يملك صلاحية الدخول للوحة الإدارة',
      });
    }

    // Reset lockout & update lastLoginAt
    await db
      .update(users)
      .set({
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userRow.id));

    const { rawToken, tokenHash } = generateSessionToken();
    const deviceId = (req.headers['x-device-id'] as string) || `dev-${Date.now()}`;

    await db.insert(userSessions).values({
      userId: userRow.id,
      tokenHash,
      deviceIdentifier: deviceId,
      deviceName: deviceName || (portal === 'PROMOTER' ? 'هاتف المروج (Android / Web)' : 'متصفح الإدارة'),
      platform: platform || (portal === 'PROMOTER' ? 'ANDROID' : 'WEB'),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    });

    let promoterRow = null;
    let credRow = null;
    if (userRow.role === 'PROMOTER') {
      const rows = await db
        .select()
        .from(promoters)
        .where(eq(promoters.userId, userRow.id))
        .limit(1);
      promoterRow = rows[0] ?? null;
      if (promoterRow) {
        const creds = await db
          .select()
          .from(attendanceCredentials)
          .where(eq(attendanceCredentials.promoterId, promoterRow.id))
          .limit(1);
        credRow = creds[0] ?? null;
      }
    }

    const role = userRow.role as UserRole;
    return res.json({
      token: rawToken,
      user: {
        id: userRow.id,
        uid: userRow.uid,
        phone: userRow.phone,
        email: userRow.email,
        fullName: promoterRow?.fullName || userRow.fullName,
        role,
        accountStatus: userRow.accountStatus,
        promoterId: promoterRow?.id ?? null,
        teamId: promoterRow?.teamId ?? null,
        supervisorId: promoterRow?.supervisorId ?? null,
        defaultTarget: promoterRow?.defaultTarget ?? null,
        defaultRescanTarget: promoterRow?.defaultRescanTarget ?? promoterRow?.defaultTarget ?? null,
        areaName: promoterRow?.areaName ?? null,
        systemBiometricRegistered: Boolean(credRow?.systemBiometricCodeHash),
        systemBiometricLabel: credRow?.systemBiometricLabel ?? null,
        systemBiometricRegisteredAt: credRow?.systemBiometricRegisteredAt
          ? credRow.systemBiometricRegisteredAt.toISOString()
          : null,
        permissions: ROLE_PERMISSIONS[role] || [],
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ error: 'حدث خطأ أثناء تسجيل الدخول، يرجى المحاولة لاحقاً' });
  }
});

authRouter.get('/me', requireAuth, async (req: AuthRequest, res) => {
  await ensureBaseReferenceData();
  return res.json({ user: req.authUser });
});

authRouter.post('/logout', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.sessionId) {
      await db
        .update(userSessions)
        .set({ revokedAt: new Date() })
        .where(eq(userSessions.id, req.sessionId));
    }
    return res.json({ success: true });
  } catch (error) {
    console.error('Logout failed:', error);
    return res.status(500).json({ error: 'تعذر إنهاء الجلسة' });
  }
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'كلمة المرور الحالية مطلوبة'),
  newPassword: z.string().min(6, 'كلمة المرور الجديدة يجب أن لا تقل عن 6 أحرف'),
});

authRouter.post('/change-password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات غير صالحة' });
    }
    const userId = req.authUser!.id;
    const [userRow] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!userRow) return res.status(404).json({ error: 'الحساب غير موجود' });

    if (userRow.passwordHash && !verifyPassword(parsed.data.currentPassword, userRow.passwordHash)) {
      return res.status(400).json({ error: 'كلمة المرور الحالية غير صحيحة' });
    }

    await db
      .update(users)
      .set({
        passwordHash: hashPassword(parsed.data.newPassword),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    await recordAuditLog({
      actor: req.authUser!,
      action: 'CHANGE_OWN_PASSWORD',
      entityType: 'user',
      entityId: userId,
    });

    return res.json({ success: true });
  } catch (error) {
    console.error('Change password error:', error);
    return res.status(500).json({ error: 'تعذر تحديث كلمة المرور' });
  }
});

// List active sessions for current user
authRouter.get('/sessions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const list = await db
      .select({
        id: userSessions.id,
        deviceName: userSessions.deviceName,
        platform: userSessions.platform,
        lastSeenAt: userSessions.lastSeenAt,
        createdAt: userSessions.createdAt,
      })
      .from(userSessions)
      .where(and(eq(userSessions.userId, req.authUser!.id), isNull(userSessions.revokedAt)));
    return res.json({ sessions: list });
  } catch (error) {
    console.error('Fetch sessions error:', error);
    return res.status(500).json({ error: 'تعذر جلب الجلسات النشطة' });
  }
});
