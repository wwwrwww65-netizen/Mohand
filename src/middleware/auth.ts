import type { NextFunction, Request, Response } from 'express';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { attendanceCredentials, promoters, userSessions, users } from '../db/schema.ts';
import { hashToken } from '../lib/security.ts';
import { hasPermission, ROLE_PERMISSIONS } from '../shared/business-rules.ts';
import type { AuthUser, UserRole } from '../shared/types.ts';

export interface AuthRequest extends Request {
  authUser?: AuthUser;
  sessionId?: number;
  deviceId?: string;
}

async function hydrateAuthUser(userRow: typeof users.$inferSelect): Promise<AuthUser> {
  let promoterRow: typeof promoters.$inferSelect | undefined;
  let attCred: typeof attendanceCredentials.$inferSelect | undefined;
  if (userRow.role === 'PROMOTER') {
    const rows = await db
      .select()
      .from(promoters)
      .where(eq(promoters.userId, userRow.id))
      .limit(1);
    promoterRow = rows[0];
    if (promoterRow) {
      const creds = await db
        .select()
        .from(attendanceCredentials)
        .where(eq(attendanceCredentials.promoterId, promoterRow.id))
        .limit(1);
      attCred = creds[0];
    }
  }
  const role = userRow.role as UserRole;
  return {
    id: userRow.id,
    uid: userRow.uid,
    phone: userRow.phone,
    email: userRow.email,
    fullName: promoterRow?.fullName || userRow.fullName,
    role,
    accountStatus: userRow.accountStatus as 'ACTIVE' | 'DISABLED',
    promoterId: promoterRow?.id ?? null,
    teamId: promoterRow?.teamId ?? null,
    supervisorId: promoterRow?.supervisorId ?? null,
    defaultTarget: promoterRow?.defaultTarget ?? null,
    defaultRescanTarget: promoterRow?.defaultRescanTarget ?? promoterRow?.defaultTarget ?? null,
    areaName: promoterRow?.areaName ?? null,
    systemBiometricRegistered: Boolean(attCred?.systemBiometricCodeHash),
    systemBiometricLabel: attCred?.systemBiometricLabel ?? null,
    systemBiometricRegisteredAt: attCred?.systemBiometricRegisteredAt
      ? attCred.systemBiometricRegisteredAt.toISOString()
      : null,
    permissions: ROLE_PERMISSIONS[role] || [],
  };
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'يرجى تسجيل الدخول للمتابعة' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'رمز الجلسة غير صالح' });
  }

  try {
    // 1. Check RINGO session token (phone/email + password login)
    if (token.startsWith('rng.')) {
      const tokenHash = hashToken(token);
      const now = new Date();
      const sessionRows = await db
        .select()
        .from(userSessions)
        .where(
          and(
            eq(userSessions.tokenHash, tokenHash),
            isNull(userSessions.revokedAt),
            gt(userSessions.expiresAt, now),
          ),
        )
        .limit(1);

      const session = sessionRows[0];
      if (!session) {
        return res.status(401).json({ error: 'انتهت صلاحية الجلسة أو تم إلغاؤها من الإدارة' });
      }

      const userRows = await db
        .select()
        .from(users)
        .where(eq(users.id, session.userId))
        .limit(1);
      const userRow = userRows[0];
      if (!userRow || userRow.accountStatus !== 'ACTIVE') {
        return res.status(403).json({ error: 'تم تعطيل هذا الحساب من قِبل الإدارة' });
      }

      // Update last seen lazily
      db.update(userSessions)
        .set({ lastSeenAt: now })
        .where(eq(userSessions.id, session.id))
        .catch(() => {});

      req.authUser = await hydrateAuthUser(userRow);
      req.sessionId = session.id;
      req.deviceId = session.deviceIdentifier;
      return next();
    }

    // Google / Firebase Sign-In is disabled; only direct RINGO session tokens are accepted
    return res.status(401).json({ error: 'جلسة غير صالحة أو منتهية، يرجى تسجيل الدخول برقم الهاتف أو البريد وكلمة المرور' });
  } catch (error) {
    console.error('Auth verification failed:', error);
    return res.status(401).json({ error: 'جلسة غير صالحة أو منتهية، يرجى إعادة تسجيل الدخول' });
  }
};

export const requirePermission = (permission: string) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول' });
    }
    if (!hasPermission(req.authUser.role, permission)) {
      return res.status(403).json({ error: 'لا تملك الصلاحية لتنفيذ هذا الإجراء' });
    }
    return next();
  };
};

export const requireRoles = (...roles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول' });
    }
    if (!roles.includes(req.authUser.role)) {
      return res.status(403).json({ error: 'هذا الإجراء غير متاح لدورك الوظيفي' });
    }
    return next();
  };
};
