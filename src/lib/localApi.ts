import {
  buildCopyReadyReportText,
  computeAchievementResult,
  DEFAULT_POLICY_SETTINGS,
  evaluateAttendanceState,
  generateReportInsights,
  getOperationalDateAndTime,
  parseGoogleMapsUrl,
  ROLE_PERMISSIONS,
  scanSubmissionSchema,
} from '../shared/business-rules.ts';
import type {
  AttendanceResult,
  AuthUser,
  AvailabilitySource,
  AvailabilityStatus,
  ProductSize,
  ReportSummary,
  ScanType,
  SystemPolicySettings,
  UserRole,
} from '../shared/types.ts';

const STORAGE_KEY = 'ringo_local_db_v1';

interface LocalUser {
  id: number;
  uid: string | null;
  phone: string | null;
  email: string | null;
  fullName: string;
  password: string;
  role: UserRole;
  accountStatus: 'ACTIVE' | 'DISABLED';
  lastLoginAt: string | null;
  createdAt: string;
}

interface LocalSession {
  token: string;
  userId: number;
  deviceId: string;
  createdAt: string;
}

interface LocalTeam {
  id: number;
  name: string;
  areaName: string;
  status: string;
  createdAt: string;
}

interface LocalSupervisor {
  id: number;
  name: string;
  phone: string;
  teamId: number | null;
  status: string;
  createdAt: string;
}

interface LocalDistributor {
  id: number;
  name: string;
  phone: string | null;
  areaName: string;
  supervisorId: number | null;
  status: string;
  createdAt: string;
}

interface LocalSchedule {
  id: number;
  name: string;
  timezone: string;
  checkInOpenTime: string;
  shiftStartTime: string;
  graceMinutes: number;
  checkOutAvailableTime: string;
  checkOutCloseTime?: string;
  workDays: number[];
  checkInMethod: string;
  checkOutMethod: string;
  defaultTarget: number;
  defaultRescanTarget?: number;
  status: string;
}

interface LocalPromoter {
  id: number;
  userId: number;
  fullName: string;
  phone: string;
  teamId: number | null;
  supervisorId: number | null;
  scheduleId: number | null;
  areaName: string;
  defaultTarget: number;
  defaultRescanTarget?: number;
  attendancePassword: string;
  systemBiometricCode?: string | null;
  systemBiometricLabel?: string | null;
  systemBiometricRegisteredAt?: string | null;
  adminNotes: string | null;
  status: 'ACTIVE' | 'DISABLED';
  createdAt: string;
}

interface LocalDailyTarget {
  id: number;
  promoterId: number;
  workDate: string;
  targetCount: number;
  rescanTargetCount?: number;
}

interface LocalAttendanceRecord {
  id: number;
  promoterId: number;
  workDate: string;
  checkInAt: string | null;
  checkInMethod: string | null;
  checkInStatus: string;
  checkOutAt: string | null;
  checkOutMethod: string | null;
  attendanceResult: string;
  dailyTaskMode?: 'INITIAL' | 'RESCAN' | null;
  targetSnapshot: number;
  rescanTargetSnapshot?: number;
  initialCountSnapshot: number;
  rescanCountSnapshot: number;
  achievementCount: number;
  achievementPercentage: number;
  offlineSubmitted: boolean;
  adminNote: string | null;
}

interface LocalOutlet {
  id: number;
  outletCode: string;
  ownerPromoterId: number;
  currentName: string;
  currentOwnerName: string;
  currentOwnerPhone: string;
  currentDistributorId: number | null;
  currentSupervisorId: number | null;
  currentDistributorName?: string | null;
  currentSupervisorName?: string | null;
  currentAreaText: string;
  googleMapsUrl?: string | null;
  currentAvailabilityStatus: AvailabilityStatus;
  currentProductSizes: ProductSize[];
  currentAvailabilitySource: AvailabilitySource | null;
  currentCompetitorName: string;
  currentNote: string;
  lastScannedAt: string | null;
  lastScannedByPromoterId: number | null;
  latitude: string | null;
  longitude: string | null;
  createdAt: string;
}

interface LocalVisit {
  id: number;
  uuid: string;
  visitCode: string;
  outletId: number;
  scanType: ScanType;
  performedByPromoterId: number;
  originalOwnerPromoterId: number;
  delegationId: number | null;
  workDate: string;
  visitedAtDevice: string;
  receivedAtServer: string;
  availabilityStatus: AvailabilityStatus;
  productSizes: ProductSize[];
  availabilitySource: AvailabilitySource | null;
  competitorName: string;
  distributorId: number | null;
  supervisorId: number | null;
  distributorNameText?: string | null;
  supervisorNameText?: string | null;
  areaText: string;
  googleMapsUrl?: string | null;
  note: string;
  photoId: number | null;
  approvalStatus: string;
  rejectionReason: string | null;
  snapshotJson: Record<string, unknown>;
  idempotencyKey: string;
  offlineSubmitted: boolean;
}

interface LocalDelegation {
  id: number;
  delegationCode: string;
  outletId: number;
  ownerPromoterId: number;
  assignedPromoterId: number;
  assignedByAdminId: number;
  reason: string;
  notes: string | null;
  validFrom: string;
  validUntil: string;
  status: string;
  createdAt: string;
  cancellationReason: string | null;
}

interface LocalPhoto {
  id: number;
  dataBase64: string;
}

interface LocalNotification {
  id: number;
  userId: number;
  title: string;
  body: string;
  type: string;
  readAt: string | null;
  createdAt: string;
}

interface LocalAuditLog {
  id: number;
  actorUserId: number | null;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  reason: string | null;
  createdAt: string;
}

interface LocalDatabase {
  seq: number;
  settings: SystemPolicySettings;
  users: LocalUser[];
  sessions: LocalSession[];
  teams: LocalTeam[];
  supervisors: LocalSupervisor[];
  distributors: LocalDistributor[];
  schedules: LocalSchedule[];
  promoters: LocalPromoter[];
  dailyTargets: LocalDailyTarget[];
  attendance: LocalAttendanceRecord[];
  outlets: LocalOutlet[];
  visits: LocalVisit[];
  delegations: LocalDelegation[];
  photos: LocalPhoto[];
  notifications: LocalNotification[];
  auditLogs: LocalAuditLog[];
  seededCustomPromotersV1?: boolean;
}

export class LocalApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function createInitialDb(): LocalDatabase {
  const nowIso = new Date().toISOString();
  const { workDate } = getOperationalDateAndTime(DEFAULT_POLICY_SETTINGS.timezone);

  return {
    seq: 100,
    settings: { ...DEFAULT_POLICY_SETTINGS },
    users: [
      {
        id: 1,
        uid: null,
        phone: '0500000001',
        email: 'admin@ringo.app',
        fullName: 'مدير عام النظام',
        password: 'Admin@1234',
        role: 'SUPER_ADMIN',
        accountStatus: 'ACTIVE',
        lastLoginAt: null,
        createdAt: nowIso,
      },
      {
        id: 2,
        uid: null,
        phone: '0500000002',
        email: 'supervisor@ringo.app',
        fullName: 'فهد القحطاني (مشرف)',
        password: 'Super@1234',
        role: 'SUPERVISOR',
        accountStatus: 'ACTIVE',
        lastLoginAt: null,
        createdAt: nowIso,
      },
      {
        id: 3,
        uid: null,
        phone: '0551111111',
        email: null,
        fullName: 'أحمد العتيبي',
        password: 'Promo@1234',
        role: 'PROMOTER',
        accountStatus: 'ACTIVE',
        lastLoginAt: null,
        createdAt: nowIso,
      },
      {
        id: 4,
        uid: null,
        phone: '0552222222',
        email: null,
        fullName: 'خالد الحربي',
        password: 'Promo@1234',
        role: 'PROMOTER',
        accountStatus: 'ACTIVE',
        lastLoginAt: null,
        createdAt: nowIso,
      },
      {
        id: 5,
        uid: null,
        phone: '785737088',
        email: null,
        fullName: 'مروج تجريبي 1',
        password: '0534143859',
        role: 'PROMOTER',
        accountStatus: 'ACTIVE',
        lastLoginAt: null,
        createdAt: nowIso,
      },
      {
        id: 6,
        uid: null,
        phone: '775945393',
        email: null,
        fullName: 'مروج تجريبي 2',
        password: '123456789',
        role: 'PROMOTER',
        accountStatus: 'ACTIVE',
        lastLoginAt: null,
        createdAt: nowIso,
      },
    ],
    sessions: [],
    teams: [
      { id: 1, name: 'فريق حدة والستين الميداني', areaName: 'صنعاء — حدة والستين', status: 'ACTIVE', createdAt: nowIso },
      { id: 2, name: 'فريق التحرير والسبعين الميداني', areaName: 'صنعاء — التحرير والسبعين', status: 'ACTIVE', createdAt: nowIso },
      { id: 3, name: 'فريق شعوب والروضة الميداني', areaName: 'صنعاء — شعوب والروضة', status: 'ACTIVE', createdAt: nowIso },
    ],
    supervisors: [
      { id: 1, name: 'م. خالد الحميري', phone: '777100201', teamId: 1, status: 'ACTIVE', createdAt: nowIso },
      { id: 2, name: 'أ. سامي الأهدل', phone: '777100202', teamId: 2, status: 'ACTIVE', createdAt: nowIso },
      { id: 3, name: 'أ. فهد الصنعاني', phone: '777100203', teamId: 3, status: 'ACTIVE', createdAt: nowIso },
    ],
    distributors: [
      { id: 1, name: 'موزع شركة RINGO — قطاع حدة والستين', phone: '777220301', areaName: 'صنعاء — حدة والستين', supervisorId: 1, status: 'ACTIVE', createdAt: nowIso },
      { id: 2, name: 'شركة الرواد للتوزيع — صنعاء', phone: '777220302', areaName: 'صنعاء — التحرير والسبعين', supervisorId: 2, status: 'ACTIVE', createdAt: nowIso },
      { id: 3, name: 'مؤسسة أمانة العاصمة للتوريد والتوزيع', phone: '777220303', areaName: 'صنعاء — شعوب والروضة', supervisorId: 3, status: 'ACTIVE', createdAt: nowIso },
    ],
    schedules: [
      {
        id: 1,
        name: 'دوام مفتوح طوال اليوم (24 ساعة - للتجربة)',
        timezone: 'Asia/Aden',
        checkInOpenTime: '00:00',
        shiftStartTime: '23:55',
        graceMinutes: 4,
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
        id: 2,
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
    ],
    promoters: [
      {
        id: 1,
        userId: 3,
        fullName: 'أحمد العتيبي',
        phone: '0551111111',
        teamId: 1,
        supervisorId: 1,
        scheduleId: 1,
        areaName: 'صنعاء — حدة والستين',
        defaultTarget: 20,
        attendancePassword: '1234',
        adminNotes: 'حساب مروج تجريبي — قطاع حدة والستين',
        status: 'ACTIVE',
        createdAt: nowIso,
      },
      {
        id: 2,
        userId: 4,
        fullName: 'خالد الحربي',
        phone: '0552222222',
        teamId: 2,
        supervisorId: 2,
        scheduleId: 1,
        areaName: 'صنعاء — التحرير والسبعين',
        defaultTarget: 20,
        attendancePassword: '1234',
        adminNotes: 'حساب مروج تجريبي — قطاع التحرير والسبعين',
        status: 'ACTIVE',
        createdAt: nowIso,
      },
      {
        id: 3,
        userId: 5,
        fullName: 'مروج تجريبي 1',
        phone: '785737088',
        teamId: 1,
        supervisorId: 1,
        scheduleId: 1,
        areaName: 'صنعاء',
        defaultTarget: 20,
        defaultRescanTarget: 20,
        attendancePassword: '1234',
        adminNotes: 'حساب مروج مضاف للتجربة',
        status: 'ACTIVE',
        createdAt: nowIso,
      },
      {
        id: 4,
        userId: 6,
        fullName: 'مروج تجريبي 2',
        phone: '775945393',
        teamId: 1,
        supervisorId: 1,
        scheduleId: 1,
        areaName: 'صنعاء',
        defaultTarget: 20,
        defaultRescanTarget: 20,
        attendancePassword: '1234',
        adminNotes: 'حساب مروج مضاف للتجربة',
        status: 'ACTIVE',
        createdAt: nowIso,
      },
    ],
    dailyTargets: [],
    attendance: [],
    outlets: [
      {
        id: 1,
        outletCode: 'OUT-100101',
        ownerPromoterId: 1,
        currentName: 'بقالة الأمانة المركزية',
        currentOwnerName: 'محمد عبدالله الصنعاني',
        currentOwnerPhone: '777410220',
        currentDistributorId: 1,
        currentSupervisorId: 1,
        currentAreaText: 'صنعاء — شارع حدة',
        currentAvailabilityStatus: 'AVAILABLE',
        currentProductSizes: ['SMALL', 'MEDIUM', 'LARGE'],
        currentAvailabilitySource: 'COMPANY_DISTRIBUTOR',
        currentCompetitorName: 'شملان',
        currentNote: 'المنفذ متعاون والطلب مرتفع على الحجم الوسط والكبير',
        lastScannedAt: nowIso,
        lastScannedByPromoterId: 1,
        latitude: '15.3318',
        longitude: '44.1910',
        createdAt: nowIso,
      },
      {
        id: 2,
        outletCode: 'OUT-100102',
        ownerPromoterId: 1,
        currentName: 'سوبر ماركت الستين الحديث',
        currentOwnerName: 'يوسف علي الحميري',
        currentOwnerPhone: '777520330',
        currentDistributorId: 1,
        currentSupervisorId: 1,
        currentAreaText: 'صنعاء — شارع الستين الجنوبي',
        currentAvailabilityStatus: 'AVAILABLE',
        currentProductSizes: ['SMALL', 'MEDIUM'],
        currentAvailabilitySource: 'COMPANY_DISTRIBUTOR',
        currentCompetitorName: 'حده',
        currentNote: 'بحاجة لتوريد إضافي للحجم الكبير الأسبوع القادم',
        lastScannedAt: nowIso,
        lastScannedByPromoterId: 1,
        latitude: '15.3250',
        longitude: '44.1840',
        createdAt: nowIso,
      },
      {
        id: 3,
        outletCode: 'OUT-100103',
        ownerPromoterId: 2,
        currentName: 'تموينات السبعين الذهبية',
        currentOwnerName: 'صالح يحيى الأهدل',
        currentOwnerPhone: '777630440',
        currentDistributorId: 2,
        currentSupervisorId: 2,
        currentAreaText: 'صنعاء — حي السبعين',
        currentAvailabilityStatus: 'UNAVAILABLE',
        currentProductSizes: [],
        currentAvailabilitySource: null,
        currentCompetitorName: 'نبع اليمن',
        currentNote: 'المنتج غير متوفر حالياً وطلب المالك زيارة الموزع',
        lastScannedAt: nowIso,
        lastScannedByPromoterId: 2,
        latitude: '15.3180',
        longitude: '44.2120',
        createdAt: nowIso,
      },
    ],
    visits: [
      {
        id: 1,
        uuid: 'seed-visit-1',
        visitCode: 'VIS-200101',
        outletId: 1,
        scanType: 'INITIAL',
        performedByPromoterId: 1,
        originalOwnerPromoterId: 1,
        delegationId: null,
        workDate,
        visitedAtDevice: nowIso,
        receivedAtServer: nowIso,
        availabilityStatus: 'AVAILABLE',
        productSizes: ['SMALL', 'MEDIUM', 'LARGE'],
        availabilitySource: 'COMPANY_DISTRIBUTOR',
        competitorName: 'شملان',
        distributorId: 1,
        supervisorId: 1,
        areaText: 'صنعاء — شارع حدة',
        note: 'المنفذ متعاون والطلب مرتفع على الحجم الوسط والكبير',
        photoId: null,
        approvalStatus: 'APPROVED',
        rejectionReason: null,
        snapshotJson: {
          outletName: 'بقالة الأمانة المركزية',
          ownerName: 'محمد عبدالله الصنعاني',
          ownerPhone: '777410220',
          areaText: 'صنعاء — شارع حدة',
        },
        idempotencyKey: 'seed-idem-1',
        offlineSubmitted: false,
      },
      {
        id: 2,
        uuid: 'seed-visit-2',
        visitCode: 'VIS-200102',
        outletId: 2,
        scanType: 'INITIAL',
        performedByPromoterId: 1,
        originalOwnerPromoterId: 1,
        delegationId: null,
        workDate,
        visitedAtDevice: nowIso,
        receivedAtServer: nowIso,
        availabilityStatus: 'AVAILABLE',
        productSizes: ['SMALL', 'MEDIUM'],
        availabilitySource: 'COMPANY_DISTRIBUTOR',
        competitorName: 'حده',
        distributorId: 1,
        supervisorId: 1,
        areaText: 'صنعاء — شارع الستين الجنوبي',
        note: 'بحاجة لتوريد إضافي للحجم الكبير الأسبوع القادم',
        photoId: null,
        approvalStatus: 'APPROVED',
        rejectionReason: null,
        snapshotJson: {
          outletName: 'سوبر ماركت الستين الحديث',
          ownerName: 'يوسف علي الحميري',
          ownerPhone: '777520330',
          areaText: 'صنعاء — شارع الستين الجنوبي',
        },
        idempotencyKey: 'seed-idem-2',
        offlineSubmitted: false,
      },
      {
        id: 3,
        uuid: 'seed-visit-3',
        visitCode: 'VIS-200103',
        outletId: 3,
        scanType: 'INITIAL',
        performedByPromoterId: 2,
        originalOwnerPromoterId: 2,
        delegationId: null,
        workDate,
        visitedAtDevice: nowIso,
        receivedAtServer: nowIso,
        availabilityStatus: 'UNAVAILABLE',
        productSizes: [],
        availabilitySource: null,
        competitorName: 'نبع اليمن',
        distributorId: 2,
        supervisorId: 2,
        areaText: 'صنعاء — حي السبعين',
        note: 'المنتج غير متوفر حالياً وطلب المالك زيارة الموزع',
        photoId: null,
        approvalStatus: 'APPROVED',
        rejectionReason: null,
        snapshotJson: {
          outletName: 'تموينات السبعين الذهبية',
          ownerName: 'صالح يحيى الأهدل',
          ownerPhone: '777630440',
          areaText: 'صنعاء — حي السبعين',
        },
        idempotencyKey: 'seed-idem-3',
        offlineSubmitted: false,
      },
    ],
    delegations: [],
    photos: [],
    notifications: [
      {
        id: 1,
        userId: 1,
        title: 'مرحباً بك في منظومة RINGO (الوضع التجريبي المحلي)',
        body: 'تم تفعيل التخزين المحلي المؤقت بنجاح لتجربة كافة الوظائف فوراً دون الحاجة لربط قاعدة بيانات خارجية حالياً.',
        type: 'INFO',
        readAt: null,
        createdAt: nowIso,
      },
      {
        id: 2,
        userId: 3,
        title: 'جاهز للعمل الميداني اليوم',
        body: 'يمكنك تسجيل الحضور الآن وتنفيذ عمليات المسح الأولي وإعادة المسح واستخراج التقارير مباشرة.',
        type: 'SUCCESS',
        readAt: null,
        createdAt: nowIso,
      },
    ],
    auditLogs: [
      {
        id: 1,
        actorUserId: 1,
        actorName: 'النظام الآلي',
        actorRole: 'SYSTEM',
        action: 'LOCAL_TRIAL_INIT',
        entityType: 'SYSTEM',
        entityId: '1',
        reason: 'تهيئة قاعدة البيانات المحلية للتجربة',
        createdAt: nowIso,
      },
    ],
  };
}

function loadDb(): LocalDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalDatabase;
      if (parsed && Array.isArray(parsed.users) && parsed.users.length > 0) {
        if (!parsed.seededCustomPromotersV1) {
          const nowIso = new Date().toISOString();
          let allDaySched = parsed.schedules.find(
            (s) => s.checkInOpenTime === '00:00' && s.checkOutCloseTime === '23:59',
          );
          if (!allDaySched) {
            allDaySched = {
              id: nextId(parsed),
              name: 'دوام مفتوح طوال اليوم (24 ساعة - للتجربة)',
              timezone: parsed.settings?.timezone || 'Asia/Aden',
              checkInOpenTime: '00:00',
              shiftStartTime: '23:55',
              graceMinutes: 4,
              checkOutAvailableTime: '00:00',
              checkOutCloseTime: '23:59',
              workDays: [0, 1, 2, 3, 4, 5, 6],
              checkInMethod: 'BIOMETRIC_OR_PASSWORD',
              checkOutMethod: 'BIOMETRIC_OR_PASSWORD',
              defaultTarget: 20,
              defaultRescanTarget: 20,
              status: 'ACTIVE',
            };
            parsed.schedules.push(allDaySched);
          }

          const seedPair = [
            { phone: '785737088', password: '0534143859', fullName: 'مروج تجريبي 1' },
            { phone: '775945393', password: '123456789', fullName: 'مروج تجريبي 2' },
          ];
          for (const item of seedPair) {
            let u = parsed.users.find((x) => x.phone === item.phone);
            if (!u) {
              u = {
                id: nextId(parsed),
                uid: null,
                phone: item.phone,
                email: null,
                fullName: item.fullName,
                password: item.password,
                role: 'PROMOTER',
                accountStatus: 'ACTIVE',
                lastLoginAt: null,
                createdAt: nowIso,
              };
              parsed.users.push(u);
            }
            const existingP = parsed.promoters.find((p) => p.phone === item.phone);
            if (!existingP) {
              parsed.promoters.push({
                id: nextId(parsed),
                userId: u.id,
                fullName: item.fullName,
                phone: item.phone,
                teamId: parsed.teams[0]?.id ?? null,
                supervisorId: parsed.supervisors[0]?.id ?? null,
                scheduleId: allDaySched.id,
                areaName: 'صنعاء',
                defaultTarget: 20,
                defaultRescanTarget: 20,
                attendancePassword: '1234',
                adminNotes: 'حساب مروج مضاف للتجربة',
                status: 'ACTIVE',
                createdAt: nowIso,
              });
            }
          }
          parsed.seededCustomPromotersV1 = true;
          saveDb(parsed);
        }
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  const initial = createInitialDb();
  initial.seededCustomPromotersV1 = true;
  saveDb(initial);
  return initial;
}

function saveDb(db: LocalDatabase) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // If quota exceeded due to base64 photos, trim oldest photos and retry
    try {
      const trimmed: LocalDatabase = {
        ...db,
        photos: db.photos.slice(-5),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore if still blocked
    }
  }
}

function nextId(db: LocalDatabase): number {
  db.seq += 1;
  return db.seq;
}

function shortCode(prefix: string): string {
  const num = Math.floor(100000 + Math.random() * 900000);
  return `${prefix}-${num}`;
}

function buildAuthUser(db: LocalDatabase, user: LocalUser): AuthUser {
  const promoter = db.promoters.find((p) => p.userId === user.id) || null;
  return {
    id: user.id,
    uid: user.uid,
    phone: user.phone,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    accountStatus: user.accountStatus,
    promoterId: promoter?.id ?? null,
    teamId: promoter?.teamId ?? null,
    supervisorId: promoter?.supervisorId ?? null,
    defaultTarget: promoter?.defaultTarget ?? null,
    defaultRescanTarget: promoter?.defaultRescanTarget ?? promoter?.defaultTarget ?? null,
    areaName: promoter?.areaName ?? null,
    systemBiometricRegistered: Boolean(promoter?.systemBiometricCode),
    systemBiometricLabel: promoter?.systemBiometricLabel ?? null,
    systemBiometricRegisteredAt: promoter?.systemBiometricRegisteredAt ?? null,
    permissions: ROLE_PERMISSIONS[user.role] || [],
  };
}

function resolveUserFromToken(db: LocalDatabase, token: string | null): AuthUser | null {
  if (!token) return null;
  const session = db.sessions.find((s) => s.token === token);
  if (!session) return null;
  const user = db.users.find((u) => u.id === session.userId);
  if (!user || user.accountStatus !== 'ACTIVE') return null;
  return buildAuthUser(db, user);
}

function requireUser(db: LocalDatabase, token: string | null): AuthUser {
  const user = resolveUserFromToken(db, token);
  if (!user) throw new LocalApiError('يرجى تسجيل الدخول للمتابعة', 401);
  return user;
}

function addAudit(
  db: LocalDatabase,
  actor: AuthUser | null,
  action: string,
  entityType: string,
  entityId: string | number,
  reason?: string | null,
) {
  db.auditLogs.unshift({
    id: nextId(db),
    actorUserId: actor?.id ?? null,
    actorName: actor?.fullName ?? 'النظام الآلي',
    actorRole: actor?.role ?? 'SYSTEM',
    action,
    entityType,
    entityId: String(entityId),
    reason: reason ?? null,
    createdAt: new Date().toISOString(),
  });
}

function getScheduleForPromoter(db: LocalDatabase, promoter: LocalPromoter): LocalSchedule {
  return (
    db.schedules.find((s) => s.id === promoter.scheduleId) ||
    db.schedules[0] || {
      id: 1,
      name: 'الدوام الميداني المرن',
      timezone: db.settings.timezone,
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
    }
  );
}

function getTargetsForPromoterDate(
  db: LocalDatabase,
  promoter: LocalPromoter,
  workDate: string,
): { target: number; rescanTarget: number } {
  const custom = db.dailyTargets.find(
    (t) => t.promoterId === promoter.id && t.workDate === workDate,
  );
  const baseInitial = promoter.defaultTarget || 20;
  const baseRescan = promoter.defaultRescanTarget ?? baseInitial;
  return {
    target: custom ? custom.targetCount : baseInitial,
    rescanTarget: custom?.rescanTargetCount ?? baseRescan,
  };
}

function getPromoterDailyCounts(db: LocalDatabase, promoterId: number, workDate: string) {
  const approvedToday = db.visits.filter(
    (v) =>
      v.performedByPromoterId === promoterId &&
      v.workDate === workDate &&
      v.approvalStatus === 'APPROVED',
  );
  const initialCount = approvedToday.filter((v) => v.scanType === 'INITIAL').length;
  const rescanCount = approvedToday.filter((v) => v.scanType === 'RESCAN').length;
  return { initialCount, rescanCount };
}

function evaluatePromoterToday(db: LocalDatabase, promoter: LocalPromoter) {
  const schedule = getScheduleForPromoter(db, promoter);
  const { workDate, timeStr } = getOperationalDateAndTime(schedule.timezone || db.settings.timezone);
  const { target, rescanTarget } = getTargetsForPromoterDate(db, promoter, workDate);
  const { initialCount, rescanCount } = getPromoterDailyCounts(db, promoter.id, workDate);
  const record =
    db.attendance.find((a) => a.promoterId === promoter.id && a.workDate === workDate) || null;

  const effectiveTarget = record?.targetSnapshot ?? target;
  const effectiveRescanTarget = record?.rescanTargetSnapshot ?? rescanTarget;

  if (record) {
    const ach = computeAchievementResult(
      initialCount,
      rescanCount,
      effectiveTarget,
      db.settings.halfDayThreshold,
      db.settings.fullDayThreshold,
      effectiveRescanTarget,
      record.dailyTaskMode ?? null,
    );
    record.initialCountSnapshot = initialCount;
    record.rescanCountSnapshot = rescanCount;
    record.rescanTargetSnapshot = effectiveRescanTarget;
    record.achievementCount = ach.totalAchievement;
    record.achievementPercentage = Math.round(ach.percentage);
  }

  const evaluation = evaluateAttendanceState({
    workDate,
    nowTimeStr: timeStr,
    schedule,
    record,
    target: effectiveTarget,
    rescanTarget: effectiveRescanTarget,
    initialCount,
    rescanCount,
    halfDayThreshold: db.settings.halfDayThreshold,
    fullDayThreshold: db.settings.fullDayThreshold,
  });

  // Auto-finalize ABSENT when check-out close window passes with < 50% outlets (even if promoter scanned outlets)
  if (
    record &&
    record.checkInAt &&
    !record.checkOutAt &&
    record.attendanceResult === 'PENDING' &&
    evaluation.windowState === 'CHECKOUT_CLOSED' &&
    evaluation.percentage < db.settings.halfDayThreshold
  ) {
    record.attendanceResult = 'ABSENT';
    record.adminNote = `غياب تلقائي: لم يبلغ ${db.settings.halfDayThreshold}% من عدد المنافذ المطلوب (${Math.round(evaluation.percentage)}%) حتى إغلاق بصمة المغادرة (${evaluation.checkOutCloseTime}).`;
    saveDb(db);
    const reEval = evaluateAttendanceState({
      workDate,
      nowTimeStr: timeStr,
      schedule,
      record,
      target: effectiveTarget,
      rescanTarget: effectiveRescanTarget,
      initialCount,
      rescanCount,
      halfDayThreshold: db.settings.halfDayThreshold,
      fullDayThreshold: db.settings.fullDayThreshold,
    });
    return { record, evaluation: reEval, schedule, workDate };
  }

  return { record, evaluation, schedule, workDate };
}

function enrichOutlet(db: LocalDatabase, outlet: LocalOutlet, viewer: AuthUser) {
  const owner = db.promoters.find((p) => p.id === outlet.ownerPromoterId);
  const lastBy = db.promoters.find((p) => p.id === outlet.lastScannedByPromoterId);
  const dist = db.distributors.find((d) => d.id === outlet.currentDistributorId);
  const sup = db.supervisors.find((s) => s.id === outlet.currentSupervisorId);
  const now = Date.now();
  const activeDelegation =
    viewer.promoterId !== null
      ? db.delegations.find(
          (d) =>
            d.outletId === outlet.id &&
            d.assignedPromoterId === viewer.promoterId &&
            d.status === 'ACTIVE' &&
            new Date(d.validFrom).getTime() <= now &&
            new Date(d.validUntil).getTime() >= now,
        ) || null
      : null;

  const rescanCount = db.visits.filter(
    (v) => v.outletId === outlet.id && v.scanType === 'RESCAN' && v.approvalStatus !== 'VOIDED',
  ).length;

  return {
    ...outlet,
    ownerPromoterName: owner?.fullName || '—',
    lastScannedByName: lastBy?.fullName || owner?.fullName || '—',
    distributorName: outlet.currentDistributorName || dist?.name || '—',
    supervisorName: outlet.currentSupervisorName || sup?.name || '—',
    googleMapsUrl: outlet.googleMapsUrl ?? null,
    rescanCount,
    isOwnedByMe: viewer.promoterId === outlet.ownerPromoterId,
    isDelegatedToMe: Boolean(activeDelegation),
    activeDelegation: activeDelegation
      ? {
          id: activeDelegation.id,
          delegationCode: activeDelegation.delegationCode,
          reason: activeDelegation.reason,
          validUntil: activeDelegation.validUntil,
        }
      : null,
  };
}

function enrichVisit(db: LocalDatabase, v: LocalVisit) {
  const outlet = db.outlets.find((o) => o.id === v.outletId);
  const perf = db.promoters.find((p) => p.id === v.performedByPromoterId);
  const orig = db.promoters.find((p) => p.id === v.originalOwnerPromoterId);
  const dist = db.distributors.find((d) => d.id === v.distributorId);
  const sup = db.supervisors.find((s) => s.id === v.supervisorId);
  const del = v.delegationId ? db.delegations.find((d) => d.id === v.delegationId) : null;
  const snap = v.snapshotJson || {};
  const outletRescanCount = db.visits.filter(
    (item) => item.outletId === v.outletId && item.scanType === 'RESCAN' && item.approvalStatus !== 'VOIDED',
  ).length;

  return {
    ...v,
    outletCode: outlet?.outletCode || '—',
    outletName: String(snap.outletName || outlet?.currentName || '—'),
    ownerName: String(snap.ownerName || outlet?.currentOwnerName || '—'),
    ownerPhone: String(snap.ownerPhone || outlet?.currentOwnerPhone || '—'),
    outletRescanCount,
    performedByName: perf?.fullName || '—',
    originalOwnerName: orig?.fullName || '—',
    distributorName: v.distributorNameText || String(snap.distributorName || '') || dist?.name || '—',
    supervisorName: v.supervisorNameText || String(snap.supervisorName || '') || sup?.name || '—',
    googleMapsUrl: v.googleMapsUrl || outlet?.googleMapsUrl || null,
    latitude: String(snap.latitude || outlet?.latitude || '') || null,
    longitude: String(snap.longitude || outlet?.longitude || '') || null,
    isDelegated: Boolean(v.delegationId),
    delegationCode: del?.delegationCode || null,
  };
}

export async function handleLocalApiRequest<T = unknown>(
  rawPath: string,
  options: { method?: string; body?: unknown; token?: string | null; deviceId?: string } = {},
): Promise<T> {
  const db = loadDb();
  const method = (options.method || (options.body !== undefined ? 'POST' : 'GET')).toUpperCase();
  const [pathname, queryStr = ''] = rawPath.split('?');
  const params = new URLSearchParams(queryStr);
  const body = (options.body || {}) as Record<string, unknown>;
  const token = options.token ?? null;

  // ---------------- HEALTH & BOOTSTRAP ----------------
  if (pathname === '/api/health' && method === 'GET') {
    return {
      status: 'ok',
      service: 'RINGO Field Management (Local Trial Mode)',
      databaseConfigured: false,
      localMode: true,
      time: new Date().toISOString(),
    } as T;
  }

  if (pathname === '/api/auth/bootstrap-status' && method === 'GET') {
    return { needsFirstRunAdminSetup: false, hasSuperAdmin: true } as T;
  }

  // ---------------- AUTH ----------------
  if (pathname === '/api/auth/login' && method === 'POST') {
    const identifier = String(body.identifier || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!identifier || !password) {
      throw new LocalApiError('يرجى إدخال اسم المستخدم وكلمة المرور', 400);
    }

    const user = db.users.find(
      (u) =>
        (u.phone && u.phone.trim().toLowerCase() === identifier) ||
        (u.email && u.email.trim().toLowerCase() === identifier),
    );
    if (!user || user.password !== password) {
      throw new LocalApiError('بيانات الدخول غير صحيحة، يرجى التحقق من رقم الهاتف أو البريد وكلمة المرور', 401);
    }
    if (user.accountStatus !== 'ACTIVE') {
      throw new LocalApiError('تم تعطيل هذا الحساب. يرجى التواصل مع الإدارة', 403);
    }

    const portal = body.portal ? String(body.portal) : null;
    if (portal === 'PROMOTER' && user.role !== 'PROMOTER') {
      throw new LocalApiError('هذا الحساب إداري؛ يرجى تسجيل الدخول عبر بوابة الإدارة (/admin)', 403);
    }
    if (portal === 'ADMIN' && user.role === 'PROMOTER') {
      throw new LocalApiError(
        'حساب المروج مخصص لتطبيق المروجين الميداني (/) ولا يملك صلاحية الدخول للوحة الإدارة',
        403,
      );
    }

    const sessionToken = `local.${nextId(db)}.${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    user.lastLoginAt = new Date().toISOString();
    db.sessions.push({
      token: sessionToken,
      userId: user.id,
      deviceId: options.deviceId || 'local-web',
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    return { token: sessionToken, user: buildAuthUser(db, user) } as T;
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    const user = requireUser(db, token);
    return { user } as T;
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    if (token) {
      db.sessions = db.sessions.filter((s) => s.token !== token);
      saveDb(db);
    }
    return { ok: true } as T;
  }

  if (pathname === '/api/auth/change-password' && method === 'POST') {
    const me = requireUser(db, token);
    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');
    const u = db.users.find((x) => x.id === me.id);
    if (!u || u.password !== currentPassword) {
      throw new LocalApiError('كلمة المرور الحالية غير صحيحة', 400);
    }
    if (newPassword.length < 6) {
      throw new LocalApiError('كلمة المرور الجديدة يجب أن لا تقل عن 6 أحرف', 400);
    }
    u.password = newPassword;
    saveDb(db);
    return { ok: true } as T;
  }

  // ---------------- REVERSE GEOCODE (Maps) ----------------
  if (pathname === '/api/maps/reverse-geocode' && method === 'GET') {
    const lat = Number(params.get('lat'));
    const lng = Number(params.get('lng'));
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      throw new LocalApiError('إحداثيات غير صالحة', 400);
    }
    try {
      const osmRes = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&accept-language=ar`,
      );
      if (osmRes.ok) {
        const data = (await osmRes.json()) as {
          display_name?: string;
          address?: Record<string, string>;
        };
        const a = data.address || {};
        const areaParts = [
          a.city || a.town || a.state || 'صنعاء',
          a.suburb || a.neighbourhood || a.quarter || a.road || '',
        ].filter(Boolean);
        return {
          areaText: areaParts.join(' — ') || `صنعاء (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
          formattedAddress: data.display_name || areaParts.join(' — '),
        } as T;
      }
    } catch {
      // fallback cleanly below
    }
    return {
      areaText: `صنعاء (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
      formattedAddress: `صنعاء — إحداثيات ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
    } as T;
  }

  // All remaining routes require authentication
  const actor = requireUser(db, token);

  // ---------------- REFERENCE & SETTINGS ----------------
  if (pathname === '/api/reference' && method === 'GET') {
    return {
      teams: db.teams,
      supervisors: db.supervisors,
      distributors: db.distributors,
      schedules: db.schedules,
      settings: db.settings,
    } as T;
  }

  if (pathname === '/api/settings' && method === 'PATCH') {
    db.settings = { ...db.settings, ...(body as Partial<SystemPolicySettings>) };
    addAudit(db, actor, 'UPDATE_SETTINGS', 'SETTINGS', 'global', 'تحديث إعدادات النظام');
    saveDb(db);
    return { settings: db.settings } as T;
  }

  // ---------------- PHOTOS ----------------
  const photoMatch = pathname.match(/^\/api\/photos\/(\d+)$/);
  if (photoMatch && method === 'GET') {
    const id = Number(photoMatch[1]);
    const photo = db.photos.find((p) => p.id === id);
    if (!photo) throw new LocalApiError('الصورة غير موجودة', 404);
    return { dataBase64: photo.dataBase64 } as T;
  }

  // ---------------- NOTIFICATIONS ----------------
  if (pathname === '/api/notifications' && method === 'GET') {
    const list = db.notifications
      .filter((n) => n.userId === actor.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { notifications: list } as T;
  }

  if (pathname === '/api/notifications/read-all' && method === 'POST') {
    const nowIso = new Date().toISOString();
    db.notifications.forEach((n) => {
      if (n.userId === actor.id && !n.readAt) n.readAt = nowIso;
    });
    saveDb(db);
    return { ok: true } as T;
  }

  // ---------------- AUDIT LOGS ----------------
  if (pathname === '/api/audit-logs' && method === 'GET') {
    const actionFilter = params.get('action')?.trim().toLowerCase() || '';
    const entityFilter = params.get('entityType')?.trim().toLowerCase() || '';
    const logs = db.auditLogs.filter((l) => {
      if (actionFilter && !l.action.toLowerCase().includes(actionFilter)) return false;
      if (entityFilter && !l.entityType.toLowerCase().includes(entityFilter)) return false;
      return true;
    });
    return { logs: logs.slice(0, 150) } as T;
  }

  // ---------------- PROMOTER ATTENDANCE ----------------
  if (pathname === '/api/attendance/me/today' && method === 'GET') {
    const promoter = db.promoters.find((p) => p.id === actor.promoterId);
    if (!promoter) throw new LocalApiError('ملف المروج غير موجود', 404);
    const { record, evaluation, schedule } = evaluatePromoterToday(db, promoter);
    saveDb(db);
    return { record, evaluation, schedule } as T;
  }

  if (pathname === '/api/attendance/me/history' && method === 'GET') {
    const history = db.attendance
      .filter((a) => a.promoterId === actor.promoterId)
      .sort((a, b) => b.workDate.localeCompare(a.workDate));
    return { history } as T;
  }

  if (pathname === '/api/attendance/system-biometric' && method === 'GET') {
    const promoter = db.promoters.find((p) => p.id === actor.promoterId);
    if (!promoter) throw new LocalApiError('ملف المروج غير موجود', 404);
    return {
      registered: Boolean(promoter.systemBiometricCode),
      label: promoter.systemBiometricLabel ?? null,
      registeredAt: promoter.systemBiometricRegisteredAt ?? null,
    } as T;
  }

  if (pathname === '/api/attendance/system-biometric' && method === 'POST') {
    const promoter = db.promoters.find((p) => p.id === actor.promoterId);
    if (!promoter) throw new LocalApiError('ملف المروج غير موجود', 404);
    const code = String(body.biometricCode || '').trim();
    const label = String(body.label || 'بصمة الحضور بالنظام').trim();
    if (code.length < 4) {
      throw new LocalApiError('الرمز السري المرتبط ببصمة الحضور في النظام يجب أن لا يقل عن 4 أحرف/أرقام', 400);
    }
    const nowIso = new Date().toISOString();
    promoter.systemBiometricCode = code;
    promoter.systemBiometricLabel = label || 'بصمة الحضور بالنظام';
    promoter.systemBiometricRegisteredAt = nowIso;
    addAudit(db, actor, 'REGISTER_SYSTEM_ATTENDANCE_BIOMETRIC', 'PROMOTER', promoter.id);
    saveDb(db);
    return {
      registered: true,
      label: promoter.systemBiometricLabel,
      registeredAt: nowIso,
      message: 'تم إنشاء وحفظ بصمة الحضور في النظام بنجاح — يمكنك التحضير بها من أي هاتف آخر.',
    } as T;
  }

  if (pathname === '/api/attendance/system-biometric' && method === 'DELETE') {
    const promoter = db.promoters.find((p) => p.id === actor.promoterId);
    if (!promoter) throw new LocalApiError('ملف المروج غير موجود', 404);
    promoter.systemBiometricCode = null;
    promoter.systemBiometricLabel = null;
    promoter.systemBiometricRegisteredAt = null;
    addAudit(db, actor, 'REMOVE_SYSTEM_ATTENDANCE_BIOMETRIC', 'PROMOTER', promoter.id);
    saveDb(db);
    return { registered: false, message: 'تم إلغاء بصمة الحضور المسجلة في النظام' } as T;
  }

  if (pathname === '/api/attendance/check-in' && method === 'POST') {
    const promoter = db.promoters.find((p) => p.id === actor.promoterId);
    if (!promoter) throw new LocalApiError('ملف المروج غير موجود', 404);
    const checkMethod = String(body.method || 'SYSTEM_BIOMETRIC');
    if (checkMethod === 'ATTENDANCE_PASSWORD') {
      const attPass = String(body.attendancePassword || '');
      if (attPass !== promoter.attendancePassword) {
        throw new LocalApiError('كلمة مرور الحضور المستقلة غير صحيحة', 401);
      }
    } else if (checkMethod === 'SYSTEM_BIOMETRIC') {
      if (!promoter.systemBiometricCode) {
        throw new LocalApiError(
          'لم تقم بإنشاء بصمة حضور مسجلة في النظام بعد. توجه إلى الإعدادات لإنشائها أولاً.',
          400,
        );
      }
      const code = String(body.systemBiometricCode || '').trim();
      if (!code || code !== promoter.systemBiometricCode) {
        throw new LocalApiError('تعذر مطابقة بصمة الحضور المسجلة في النظام — تأكد من الرمز السري للبصمة', 401);
      }
    }
    const { evaluation, workDate } = evaluatePromoterToday(db, promoter);
    if (!evaluation.canCheckIn) {
      throw new LocalApiError(evaluation.checkInBlockedReason || 'لا يمكن تسجيل الحضور الآن', 400);
    }

    const nowIso = new Date().toISOString();
    const status = evaluation.windowState === 'OPEN_LATE_GRACE' ? 'LATE_IN_GRACE' : 'ON_TIME';
    let rec = db.attendance.find((a) => a.promoterId === promoter.id && a.workDate === workDate);
    if (!rec) {
      rec = {
        id: nextId(db),
        promoterId: promoter.id,
        workDate,
        checkInAt: nowIso,
        checkInMethod: checkMethod,
        checkInStatus: status,
        checkOutAt: null,
        checkOutMethod: null,
        attendanceResult: 'PENDING',
        targetSnapshot: evaluation.initialTarget,
        rescanTargetSnapshot: evaluation.rescanTarget,
        initialCountSnapshot: evaluation.initialCount,
        rescanCountSnapshot: evaluation.rescanCount,
        achievementCount: evaluation.totalAchievement,
        achievementPercentage: Math.round(evaluation.percentage),
        offlineSubmitted: Boolean(body.offlineSubmitted),
        adminNote: null,
      };
      db.attendance.push(rec);
    } else {
      rec.checkInAt = nowIso;
      rec.checkInMethod = checkMethod;
      rec.checkInStatus = status;
      rec.rescanTargetSnapshot = evaluation.rescanTarget;
    }

    const updated = evaluatePromoterToday(db, promoter);
    addAudit(db, actor, 'PROMOTER_CHECK_IN', 'ATTENDANCE', rec.id);
    saveDb(db);
    return {
      record: updated.record,
      evaluation: updated.evaluation,
      message: 'تم إثبات حضورك لهذا اليوم بنجاح',
    } as T;
  }

  if (pathname === '/api/attendance/check-out' && method === 'POST') {
    const promoter = db.promoters.find((p) => p.id === actor.promoterId);
    if (!promoter) throw new LocalApiError('ملف المروج غير موجود', 404);
    const checkMethod = String(body.method || 'SYSTEM_BIOMETRIC');
    if (checkMethod === 'ATTENDANCE_PASSWORD') {
      const attPass = String(body.attendancePassword || '');
      if (attPass !== promoter.attendancePassword) {
        throw new LocalApiError('كلمة مرور الحضور المستقلة غير صحيحة', 401);
      }
    } else if (checkMethod === 'SYSTEM_BIOMETRIC') {
      if (!promoter.systemBiometricCode) {
        throw new LocalApiError(
          'لم تقم بإنشاء بصمة حضور مسجلة في النظام بعد. توجه إلى الإعدادات لإنشائها أولاً.',
          400,
        );
      }
      const code = String(body.systemBiometricCode || '').trim();
      if (!code || code !== promoter.systemBiometricCode) {
        throw new LocalApiError('تعذر مطابقة بصمة الحضور المسجلة في النظام — تأكد من الرمز السري للبصمة', 401);
      }
    }
    const { record, evaluation } = evaluatePromoterToday(db, promoter);
    if (!record || !evaluation.canCheckOut) {
      throw new LocalApiError(evaluation.checkOutBlockedReason || 'لا يمكن تسجيل المغادرة الآن', 400);
    }
    record.checkOutAt = new Date().toISOString();
    record.checkOutMethod = checkMethod;
    record.attendanceResult = evaluation.expectedResult;
    const updated = evaluatePromoterToday(db, promoter);
    addAudit(db, actor, 'PROMOTER_CHECK_OUT', 'ATTENDANCE', record.id);
    saveDb(db);
    return {
      record: updated.record,
      evaluation: updated.evaluation,
      message: 'تم تسجيل المغادرة واعتماد نتيجة الدوام بنجاح',
    } as T;
  }

  if (pathname === '/api/attendance/task-mode' && method === 'POST') {
    const promoter = db.promoters.find((p) => p.id === actor.promoterId);
    if (!promoter) throw new LocalApiError('ملف المروج غير موجود', 404);
    const taskMode = String(body.taskMode || '').trim();
    if (taskMode !== 'INITIAL' && taskMode !== 'RESCAN') {
      throw new LocalApiError('يرجى اختيار مهمة صالحة: المسح الأولي أو إعادة المسح', 400);
    }
    const { record, evaluation } = evaluatePromoterToday(db, promoter);
    if (!record || !record.checkInAt || record.checkInStatus === 'NOT_STARTED') {
      throw new LocalApiError('يجب تسجيل بصمة الحضور أولاً قبل تحديد المهمة اليومية', 400);
    }
    if (record.checkOutAt || record.attendanceResult !== 'PENDING') {
      throw new LocalApiError('لا يمكن تعديل المهمة اليومية بعد انتهاء الدوام أو اعتماد حالة اليوم', 400);
    }
    if (evaluation.initialCount > 0 || evaluation.rescanCount > 0) {
      throw new LocalApiError(
        'لا يمكن تعديل المهمة اليومية إطلاقاً بعد إضافة أو مسح أي منفذ في هذا اليوم',
        400,
      );
    }
    record.dailyTaskMode = taskMode;
    const updated = evaluatePromoterToday(db, promoter);
    addAudit(db, actor, 'SET_DAILY_TASK_MODE', 'ATTENDANCE', record.id);
    saveDb(db);
    return {
      record: updated.record,
      evaluation: updated.evaluation,
      schedule: updated.schedule,
      message:
        taskMode === 'INITIAL'
          ? `تم تحديد مهمتك اليومية: المسح الأولي (الهدف ${updated.evaluation.initialTarget} منفذ)`
          : `تم تحديد مهمتك اليومية: إعادة المسح (الهدف ${updated.evaluation.rescanTarget} منفذ)`,
    } as T;
  }

  // ---------------- ADMIN ATTENDANCE, SCHEDULES, TARGETS ----------------
  if (pathname === '/api/attendance' && method === 'GET') {
    const { workDate: today } = getOperationalDateAndTime(db.settings.timezone);
    const workDate = params.get('workDate') || today;
    if (workDate === today) {
      db.promoters.filter((x) => x.status === 'ACTIVE').forEach((p) => evaluatePromoterToday(db, p));
    }
    const records = db.promoters.map((p) => {
      const team = db.teams.find((t) => t.id === p.teamId);
      const sup = db.supervisors.find((s) => s.id === p.supervisorId);
      const sched = getScheduleForPromoter(db, p);
      const rec = db.attendance.find((a) => a.promoterId === p.id && a.workDate === workDate);
      const { initialCount, rescanCount } = getPromoterDailyCounts(db, p.id, workDate);
      const t = getTargetsForPromoterDate(db, p, workDate);
      const targetSnapshot = rec?.targetSnapshot ?? t.target;
      const rescanTargetSnapshot = rec?.rescanTargetSnapshot ?? t.rescanTarget;
      const ach = computeAchievementResult(
        initialCount,
        rescanCount,
        targetSnapshot,
        db.settings.halfDayThreshold,
        db.settings.fullDayThreshold,
        rescanTargetSnapshot,
        rec?.dailyTaskMode ?? null,
      );
      return {
        recordId: rec?.id ?? null,
        promoterId: p.id,
        promoterName: p.fullName,
        phone: p.phone,
        areaName: p.areaName,
        teamName: team?.name || '—',
        supervisorName: sup?.name || '—',
        workDate,
        shiftStartTime: sched.shiftStartTime,
        checkOutAvailableTime: sched.checkOutAvailableTime,
        checkOutCloseTime:
          sched.checkOutCloseTime || (sched.checkOutAvailableTime === '00:00' ? '23:59' : '16:00'),
        checkInAt: rec?.checkInAt ?? null,
        checkInMethod: rec?.checkInMethod ?? null,
        checkInStatus: rec?.checkInStatus ?? 'NOT_STARTED',
        checkOutAt: rec?.checkOutAt ?? null,
        checkOutMethod: rec?.checkOutMethod ?? null,
        attendanceResult: rec?.attendanceResult ?? 'PENDING',
        dailyTaskMode: rec?.dailyTaskMode ?? null,
        targetSnapshot,
        rescanTargetSnapshot,
        initialCount,
        rescanCount,
        initialPercentage: Math.round(ach.initialPercentage),
        rescanPercentage: Math.round(ach.rescanPercentage),
        achievementCount: ach.totalAchievement,
        achievementPercentage: Math.round(ach.percentage),
        offlineSubmitted: rec?.offlineSubmitted ?? false,
        adminNote: rec?.adminNote ?? null,
      };
    });
    return { workDate, records } as T;
  }

  if (pathname === '/api/attendance/admin-adjustment' && method === 'POST') {
    const promoterId = Number(body.promoterId);
    const workDate = String(body.workDate || getOperationalDateAndTime(db.settings.timezone).workDate);
    const checkInStatus = String(body.checkInStatus || 'ON_TIME');
    const attendanceResult = String(body.attendanceResult || 'EXCUSED_LEAVE');
    const reason = String(body.reason || '').trim();
    if (!reason) throw new LocalApiError('يرجى كتابة سبب المعالجة الإدارية', 400);

    let rec = db.attendance.find((a) => a.promoterId === promoterId && a.workDate === workDate);
    if (!rec) {
      const p = db.promoters.find((x) => x.id === promoterId);
      rec = {
        id: nextId(db),
        promoterId,
        workDate,
        checkInAt: new Date().toISOString(),
        checkInMethod: 'ADMIN_OVERRIDE',
        checkInStatus,
        checkOutAt: null,
        checkOutMethod: null,
        attendanceResult,
        targetSnapshot: p?.defaultTarget ?? 20,
        initialCountSnapshot: 0,
        rescanCountSnapshot: 0,
        achievementCount: 0,
        achievementPercentage: 0,
        offlineSubmitted: false,
        adminNote: reason,
      };
      db.attendance.push(rec);
    } else {
      rec.checkInStatus = checkInStatus;
      rec.attendanceResult = attendanceResult;
      rec.adminNote = reason;
    }
    addAudit(db, actor, 'ADMIN_ATTENDANCE_ADJUSTMENT', 'ATTENDANCE', rec.id, reason);
    saveDb(db);
    return { record: rec } as T;
  }

  if (pathname === '/api/schedules' && method === 'GET') {
    return { schedules: db.schedules } as T;
  }

  if (pathname === '/api/schedules' && method === 'POST') {
    const defaultTarget = Number(body.defaultTarget ?? 20);
    const defaultRescanTarget = Number(body.defaultRescanTarget ?? defaultTarget);
    const sched: LocalSchedule = {
      id: nextId(db),
      name: String(body.name || 'جدول دوام جديد'),
      timezone: String(body.timezone || db.settings.timezone),
      checkInOpenTime: String(body.checkInOpenTime || '07:30'),
      shiftStartTime: String(body.shiftStartTime || '08:00'),
      graceMinutes: Number(body.graceMinutes ?? 30),
      checkOutAvailableTime: String(body.checkOutAvailableTime || '15:00'),
      checkOutCloseTime: String(body.checkOutCloseTime || '16:00'),
      workDays: Array.isArray(body.workDays) ? (body.workDays as number[]) : [0, 1, 2, 3, 4, 6],
      checkInMethod: String(body.checkInMethod || 'BIOMETRIC_OR_PASSWORD'),
      checkOutMethod: String(body.checkOutMethod || 'BIOMETRIC_OR_PASSWORD'),
      defaultTarget,
      defaultRescanTarget,
      status: 'ACTIVE',
    };
    db.schedules.push(sched);
    addAudit(db, actor, 'CREATE_SCHEDULE', 'SCHEDULE', sched.id);
    saveDb(db);
    return { schedule: sched } as T;
  }

  const scheduleUpdateMatch = pathname.match(/^\/api\/schedules\/(\d+)$/);
  if (scheduleUpdateMatch && method === 'PATCH') {
    const id = Number(scheduleUpdateMatch[1]);
    const sched = db.schedules.find((s) => s.id === id);
    if (!sched) throw new LocalApiError('الجدول غير موجود', 404);
    if (body.name !== undefined) sched.name = String(body.name);
    if (body.checkInOpenTime !== undefined) sched.checkInOpenTime = String(body.checkInOpenTime);
    if (body.shiftStartTime !== undefined) sched.shiftStartTime = String(body.shiftStartTime);
    if (body.graceMinutes !== undefined) sched.graceMinutes = Number(body.graceMinutes);
    if (body.checkOutAvailableTime !== undefined)
      sched.checkOutAvailableTime = String(body.checkOutAvailableTime);
    if (body.checkOutCloseTime !== undefined)
      sched.checkOutCloseTime = String(body.checkOutCloseTime);
    if (body.defaultTarget !== undefined) sched.defaultTarget = Number(body.defaultTarget);
    if (body.defaultRescanTarget !== undefined)
      sched.defaultRescanTarget = Number(body.defaultRescanTarget);
    if (body.status !== undefined) sched.status = String(body.status);
    addAudit(db, actor, 'UPDATE_WORK_SCHEDULE', 'SCHEDULE', sched.id);
    saveDb(db);
    return { schedule: sched } as T;
  }

  if (scheduleUpdateMatch && method === 'DELETE') {
    const id = Number(scheduleUpdateMatch[1]);
    const idx = db.schedules.findIndex((s) => s.id === id);
    if (idx === -1) throw new LocalApiError('الجدول غير موجود', 404);
    if (db.schedules.length <= 1) {
      throw new LocalApiError('لا يمكن حذف جدول الدوام الوحيد في النظام — أنشئ جدولاً آخر أولاً', 400);
    }
    const fallback =
      db.schedules.find((s) => s.id !== id && s.status === 'ACTIVE') ||
      db.schedules.find((s) => s.id !== id)!;
    for (const p of db.promoters) {
      if (p.scheduleId === id) p.scheduleId = fallback.id;
    }
    db.schedules.splice(idx, 1);
    addAudit(db, actor, 'DELETE_WORK_SCHEDULE', 'SCHEDULE', id);
    saveDb(db);
    return { ok: true, deletedId: id, reassignedToScheduleId: fallback.id } as T;
  }

  if (pathname === '/api/targets' && method === 'GET') {
    const { workDate: today } = getOperationalDateAndTime(db.settings.timezone);
    const workDate = params.get('workDate') || today;
    const targets = db.promoters.map((p) => {
      const override = db.dailyTargets.find((t) => t.promoterId === p.id && t.workDate === workDate);
      const effectiveTarget = override ? override.targetCount : p.defaultTarget;
      const baseRescan = p.defaultRescanTarget ?? p.defaultTarget;
      const effectiveRescanTarget = override?.rescanTargetCount ?? baseRescan;
      const { initialCount, rescanCount } = getPromoterDailyCounts(db, p.id, workDate);
      const ach = computeAchievementResult(
        initialCount,
        rescanCount,
        effectiveTarget,
        db.settings.halfDayThreshold,
        db.settings.fullDayThreshold,
        effectiveRescanTarget,
      );
      return {
        promoterId: p.id,
        promoterName: p.fullName,
        areaName: p.areaName,
        defaultTarget: p.defaultTarget,
        defaultRescanTarget: baseRescan,
        effectiveTarget,
        effectiveRescanTarget,
        targetCount: effectiveTarget,
        rescanTargetCount: effectiveRescanTarget,
        initialCount,
        rescanCount,
        initialPercentage: Math.round(ach.initialPercentage),
        rescanPercentage: Math.round(ach.rescanPercentage),
        totalAchievement: ach.totalAchievement,
        percentage: Math.round(ach.percentage),
        expectedResult: ach.result,
        isCustom: Boolean(override),
      };
    });
    return { workDate, targets } as T;
  }

  if (pathname === '/api/targets' && method === 'POST') {
    const promoterId = Number(body.promoterId);
    const workDate = String(body.workDate || getOperationalDateAndTime(db.settings.timezone).workDate);
    const targetCount = Math.max(1, Number(body.targetCount || 20));
    const rescanTargetCount = Math.max(1, Number(body.rescanTargetCount ?? targetCount));
    const existing = db.dailyTargets.find(
      (t) => t.promoterId === promoterId && t.workDate === workDate,
    );
    if (existing) {
      existing.targetCount = targetCount;
      existing.rescanTargetCount = rescanTargetCount;
    } else {
      db.dailyTargets.push({ id: nextId(db), promoterId, workDate, targetCount, rescanTargetCount });
    }
    if (body.updateDefault) {
      const p = db.promoters.find((x) => x.id === promoterId);
      if (p) {
        p.defaultTarget = targetCount;
        p.defaultRescanTarget = rescanTargetCount;
      }
    }
    const att = db.attendance.find((a) => a.promoterId === promoterId && a.workDate === workDate);
    if (att) {
      att.targetSnapshot = targetCount;
      att.rescanTargetSnapshot = rescanTargetCount;
    }
    addAudit(db, actor, 'SET_DAILY_TARGET', 'TARGET', `${promoterId}:${workDate}`);
    saveDb(db);
    return { ok: true } as T;
  }

  // ---------------- OUTLETS & SCANS ----------------
  if (pathname === '/api/outlets' && method === 'GET') {
    const search = (params.get('search') || '').trim().toLowerCase();
    const availability = (params.get('availability') || '').trim();
    const now = Date.now();
    const allowedOutlets = db.outlets.filter((o) => {
      if (actor.role === 'PROMOTER') {
        const isOwner = o.ownerPromoterId === actor.promoterId;
        const isDelegated = db.delegations.some(
          (d) =>
            d.outletId === o.id &&
            d.assignedPromoterId === actor.promoterId &&
            d.status === 'ACTIVE' &&
            new Date(d.validFrom).getTime() <= now &&
            new Date(d.validUntil).getTime() >= now,
        );
        if (!isOwner && !isDelegated) return false;
      }
      if (availability && o.currentAvailabilityStatus !== availability) return false;
      if (search) {
        const hay = `${o.currentName} ${o.currentOwnerName} ${o.currentOwnerPhone} ${o.currentAreaText} ${o.outletCode}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });
    return { outlets: allowedOutlets.map((o) => enrichOutlet(db, o, actor)) } as T;
  }

  const outletDetailMatch = pathname.match(/^\/api\/outlets\/(\d+)$/);
  if (outletDetailMatch && method === 'GET') {
    const id = Number(outletDetailMatch[1]);
    const outlet = db.outlets.find((o) => o.id === id);
    if (!outlet) throw new LocalApiError('المنفذ غير موجود', 404);
    const history = db.visits
      .filter((v) => v.outletId === id)
      .sort((a, b) => b.receivedAtServer.localeCompare(a.receivedAtServer))
      .map((v) => enrichVisit(db, v));
    const delegations = db.delegations
      .filter((d) => d.outletId === id)
      .map((d) => ({
        ...d,
        assignedPromoterName: db.promoters.find((p) => p.id === d.assignedPromoterId)?.fullName || '—',
      }));
    return {
      outlet: enrichOutlet(db, outlet, actor),
      history,
      delegations,
    } as T;
  }

  if (outletDetailMatch && method === 'PATCH') {
    const id = Number(outletDetailMatch[1]);
    const outlet = db.outlets.find((o) => o.id === id);
    if (!outlet) throw new LocalApiError('المنفذ غير موجود', 404);
    const reason = String(body.reason || '').trim();
    if (!reason) throw new LocalApiError('سبب التعديل الإداري مطلوب', 400);
    if (body.currentName) outlet.currentName = String(body.currentName).trim();
    if (body.currentOwnerName) outlet.currentOwnerName = String(body.currentOwnerName).trim();
    if (body.currentOwnerPhone) outlet.currentOwnerPhone = String(body.currentOwnerPhone).trim();
    if (body.currentAreaText) outlet.currentAreaText = String(body.currentAreaText).trim();
    addAudit(db, actor, 'ADMIN_EDIT_OUTLET', 'OUTLET', outlet.id, reason);
    saveDb(db);
    return { outlet: enrichOutlet(db, outlet, actor) } as T;
  }

  if (pathname === '/api/scans' && method === 'GET') {
    const scanType = params.get('scanType') || '';
    const workDate = params.get('workDate') || '';
    const dateFrom = params.get('dateFrom') || '';
    const dateTo = params.get('dateTo') || '';
    const list = db.visits
      .filter((v) => {
        if (actor.role === 'PROMOTER' && v.performedByPromoterId !== actor.promoterId) return false;
        if (scanType && v.scanType !== scanType) return false;
        if (workDate && v.workDate !== workDate) return false;
        if (dateFrom && v.workDate < dateFrom) return false;
        if (dateTo && v.workDate > dateTo) return false;
        return true;
      })
      .sort((a, b) => b.receivedAtServer.localeCompare(a.receivedAtServer))
      .map((v) => enrichVisit(db, v));
    return { visits: list } as T;
  }

  const scanEditMatch = pathname.match(/^\/api\/scans\/(\d+)$/);
  if (scanEditMatch && method === 'PATCH') {
    const visitId = Number(scanEditMatch[1]);
    const visit = db.visits.find((v) => v.id === visitId);
    if (!visit) throw new LocalApiError('عملية المسح غير موجودة', 404);
    if (visit.approvalStatus === 'VOIDED') throw new LocalApiError('لا يمكن تعديل عملية مسح ملغاة', 400);
    if (actor.role === 'PROMOTER' && visit.performedByPromoterId !== actor.promoterId) {
      throw new LocalApiError('لا تملك صلاحية تعديل هذا المنفذ', 403);
    }
    const outlet = db.outlets.find((o) => o.id === visit.outletId);
    if (!outlet) throw new LocalApiError('المنفذ غير موجود', 404);

    const outletName = String(body.outletName || '').trim();
    const ownerName = String(body.ownerName || '').trim();
    const ownerPhone = String(body.ownerPhone || '').trim();
    const availabilityStatus: AvailabilityStatus =
      body.availabilityStatus === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'AVAILABLE';
    const productSizes: ProductSize[] =
      availabilityStatus === 'UNAVAILABLE'
        ? []
        : Array.isArray(body.productSizes)
          ? (body.productSizes as ProductSize[])
          : [];
    const availabilitySource =
      availabilityStatus === 'UNAVAILABLE'
        ? null
        : ((body.availabilitySource as AvailabilitySource | null) ?? null);
    const competitorName = String(body.competitorName || '').trim();
    const distributorName = String(body.distributorName || '').trim();
    const supervisorName = String(body.supervisorName || '').trim();
    const areaText = String(body.areaText || '').trim();
    const note = String(body.note || '').trim();
    const googleMapsUrl = body.googleMapsUrl ? String(body.googleMapsUrl).trim() : null;
    const latitude = body.latitude ? String(body.latitude).trim() : outlet.latitude ?? null;
    const longitude = body.longitude ? String(body.longitude).trim() : outlet.longitude ?? null;

    if (outletName.length < 2 || ownerName.length < 2 || ownerPhone.length < 7) {
      throw new LocalApiError('يرجى استكمال اسم المنفذ واسم المالك ورقم الهاتف', 400);
    }

    if (typeof body.photoBase64 === 'string' && body.photoBase64.startsWith('data:image/')) {
      const newPhotoId = nextId(db);
      db.photos.push({ id: newPhotoId, dataBase64: body.photoBase64 });
      visit.photoId = newPhotoId;
    }

    visit.availabilityStatus = availabilityStatus;
    visit.productSizes = productSizes;
    visit.availabilitySource = availabilitySource;
    visit.competitorName = competitorName;
    visit.distributorId = body.distributorId ? Number(body.distributorId) : null;
    visit.supervisorId = body.supervisorId ? Number(body.supervisorId) : null;
    visit.distributorNameText = distributorName;
    visit.supervisorNameText = supervisorName;
    visit.googleMapsUrl = googleMapsUrl;
    visit.areaText = areaText;
    visit.note = note;
    visit.snapshotJson = {
      ...(visit.snapshotJson || {}),
      outletCode: outlet.outletCode,
      outletName,
      ownerName,
      ownerPhone,
      availabilityStatus,
      productSizes,
      availabilitySource,
      competitorName,
      distributorName,
      supervisorName,
      areaText,
      googleMapsUrl,
      latitude,
      longitude,
      note,
    };

    outlet.currentName = outletName;
    outlet.currentOwnerName = ownerName;
    outlet.currentOwnerPhone = ownerPhone;
    outlet.currentDistributorId = visit.distributorId;
    outlet.currentSupervisorId = visit.supervisorId;
    outlet.currentDistributorName = distributorName;
    outlet.currentSupervisorName = supervisorName;
    outlet.currentAreaText = areaText;
    outlet.currentAvailabilityStatus = availabilityStatus;
    outlet.currentProductSizes = productSizes;
    outlet.currentAvailabilitySource = availabilitySource;
    outlet.currentCompetitorName = competitorName;
    outlet.currentNote = note;
    outlet.googleMapsUrl = googleMapsUrl;
    outlet.latitude = latitude;
    outlet.longitude = longitude;

    addAudit(db, actor, 'PROMOTER_EDIT_SCAN', 'VISIT', visit.id);
    saveDb(db);
    return { visit: enrichVisit(db, visit) } as T;
  }

  if (pathname === '/api/scans/initial' && method === 'POST') {
    const promoter = db.promoters.find((p) => p.id === actor.promoterId);
    if (!promoter) throw new LocalApiError('حساب المروج غير مرتبط', 403);
    const parsed = scanSubmissionSchema.safeParse(body);
    if (!parsed.success) {
      throw new LocalApiError(parsed.error.issues[0]?.message || 'بيانات المسح غير مكتملة', 400);
    }
    const d = parsed.data;
    const existingIdem = db.visits.find((v) => v.idempotencyKey === d.idempotencyKey);
    if (existingIdem) {
      return { visit: enrichVisit(db, existingIdem) } as T;
    }

    const todayAtt = evaluatePromoterToday(db, promoter);
    if (!d.offlineSubmitted) {
      if (!todayAtt.record?.checkInAt || todayAtt.record.checkInStatus === 'NOT_STARTED') {
        throw new LocalApiError('يرجى تسجيل بصمة الحضور وتحديد المهمة اليومية أولاً قبل إضافة أي منفذ', 400);
      }
      if (!todayAtt.evaluation.dailyTaskMode) {
        throw new LocalApiError('يجب تحديد المهمة اليومية أولاً (المسح الأولي أو إعادة المسح) بعد تسجيل الحضور', 400);
      }
    }
    if (todayAtt.evaluation.dailyTaskMode === 'RESCAN') {
      throw new LocalApiError(
        'مهمتك اليومية المحددة هي «إعادة المسح» فقط — لا يمكن تنفيذ «المسح الأولي» في نفس اليوم',
        403,
      );
    }

    let photoId: number | null = null;
    if (d.photoBase64 && d.photoBase64.startsWith('data:image/')) {
      photoId = nextId(db);
      db.photos.push({ id: photoId, dataBase64: d.photoBase64 });
    }

    const parsedMap = parseGoogleMapsUrl(d.googleMapsUrl);
    const finalLat =
      d.latitude !== undefined && d.latitude !== null && String(d.latitude).trim() !== ''
        ? String(d.latitude)
        : parsedMap.lat !== null
          ? String(parsedMap.lat)
          : null;
    const finalLng =
      d.longitude !== undefined && d.longitude !== null && String(d.longitude).trim() !== ''
        ? String(d.longitude)
        : parsedMap.lng !== null
          ? String(parsedMap.lng)
          : null;
    const finalDistName =
      d.distributorName?.trim() ||
      db.distributors.find((x) => x.id === d.distributorId)?.name ||
      null;
    const finalSupName =
      d.supervisorName?.trim() ||
      db.supervisors.find((x) => x.id === d.supervisorId)?.name ||
      null;

    const nowIso = new Date().toISOString();
    const { workDate } = getOperationalDateAndTime(db.settings.timezone);
    const outlet: LocalOutlet = {
      id: nextId(db),
      outletCode: shortCode('OUT'),
      ownerPromoterId: promoter.id,
      currentName: d.outletName,
      currentOwnerName: d.ownerName,
      currentOwnerPhone: d.ownerPhone,
      currentDistributorId: d.distributorId ?? null,
      currentSupervisorId: d.supervisorId ?? null,
      currentDistributorName: finalDistName,
      currentSupervisorName: finalSupName,
      currentAreaText: d.areaText,
      googleMapsUrl: parsedMap.normalizedUrl,
      currentAvailabilityStatus: d.availabilityStatus,
      currentProductSizes: d.productSizes,
      currentAvailabilitySource: d.availabilitySource,
      currentCompetitorName: d.competitorName,
      currentNote: d.note,
      lastScannedAt: nowIso,
      lastScannedByPromoterId: promoter.id,
      latitude: finalLat,
      longitude: finalLng,
      createdAt: nowIso,
    };
    db.outlets.push(outlet);

    const visit: LocalVisit = {
      id: nextId(db),
      uuid: d.uuid,
      visitCode: shortCode('VIS'),
      outletId: outlet.id,
      scanType: 'INITIAL',
      performedByPromoterId: promoter.id,
      originalOwnerPromoterId: promoter.id,
      delegationId: null,
      workDate,
      visitedAtDevice: d.visitedAtDevice || nowIso,
      receivedAtServer: nowIso,
      availabilityStatus: d.availabilityStatus,
      productSizes: d.productSizes,
      availabilitySource: d.availabilitySource,
      competitorName: d.competitorName,
      distributorId: d.distributorId ?? null,
      supervisorId: d.supervisorId ?? null,
      distributorNameText: finalDistName,
      supervisorNameText: finalSupName,
      areaText: d.areaText,
      googleMapsUrl: parsedMap.normalizedUrl,
      note: d.note,
      photoId,
      approvalStatus: 'APPROVED',
      rejectionReason: null,
      snapshotJson: {
        outletName: d.outletName,
        ownerName: d.ownerName,
        ownerPhone: d.ownerPhone,
        areaText: d.areaText,
        distributorName: finalDistName,
        supervisorName: finalSupName,
        googleMapsUrl: parsedMap.normalizedUrl,
      },
      idempotencyKey: d.idempotencyKey,
      offlineSubmitted: Boolean(d.offlineSubmitted),
    };
    db.visits.push(visit);
    evaluatePromoterToday(db, promoter);
    addAudit(db, actor, 'INITIAL_SCAN', 'VISIT', visit.visitCode);
    saveDb(db);
    return { outlet: enrichOutlet(db, outlet, actor), visit: enrichVisit(db, visit) } as T;
  }

  if (pathname === '/api/scans/rescan' && method === 'POST') {
    const promoter = db.promoters.find((p) => p.id === actor.promoterId);
    if (!promoter) throw new LocalApiError('حساب المروج غير مرتبط', 403);
    const outletId = Number(body.outletId);
    const outlet = db.outlets.find((o) => o.id === outletId);
    if (!outlet) throw new LocalApiError('المنفذ غير موجود', 404);

    const parsed = scanSubmissionSchema.safeParse(body);
    if (!parsed.success) {
      throw new LocalApiError(parsed.error.issues[0]?.message || 'بيانات إعادة المسح غير مكتملة', 400);
    }
    const d = parsed.data;
    const existingIdem = db.visits.find((v) => v.idempotencyKey === d.idempotencyKey);
    if (existingIdem) {
      return { visit: enrichVisit(db, existingIdem) } as T;
    }

    const todayAtt = evaluatePromoterToday(db, promoter);
    if (!d.offlineSubmitted) {
      if (!todayAtt.record?.checkInAt || todayAtt.record.checkInStatus === 'NOT_STARTED') {
        throw new LocalApiError('يرجى تسجيل بصمة الحضور وتحديد المهمة اليومية أولاً قبل إعادة مسح أي منفذ', 400);
      }
      if (!todayAtt.evaluation.dailyTaskMode) {
        throw new LocalApiError('يجب تحديد المهمة اليومية أولاً (المسح الأولي أو إعادة المسح) بعد تسجيل الحضور', 400);
      }
    }
    if (todayAtt.evaluation.dailyTaskMode === 'INITIAL') {
      throw new LocalApiError(
        'مهمتك اليومية المحددة هي «المسح الأولي» فقط — لا يمكن تنفيذ «إعادة المسح» في نفس اليوم',
        403,
      );
    }

    const now = Date.now();
    const activeDelegation =
      outlet.ownerPromoterId !== promoter.id
        ? db.delegations.find(
            (del) =>
              del.outletId === outlet.id &&
              del.assignedPromoterId === promoter.id &&
              del.status === 'ACTIVE' &&
              new Date(del.validFrom).getTime() <= now &&
              new Date(del.validUntil).getTime() >= now,
          )
        : null;

    if (outlet.ownerPromoterId !== promoter.id && !activeDelegation) {
      throw new LocalApiError('غير مصرح لك بإعادة مسح هذا المنفذ بدون تكليف إداري نشط', 403);
    }

    let photoId: number | null = null;
    if (d.photoBase64 && d.photoBase64.startsWith('data:image/')) {
      photoId = nextId(db);
      db.photos.push({ id: photoId, dataBase64: d.photoBase64 });
    }

    const parsedMap = parseGoogleMapsUrl(d.googleMapsUrl);
    const finalDistName =
      d.distributorName?.trim() ||
      db.distributors.find((x) => x.id === d.distributorId)?.name ||
      outlet.currentDistributorName ||
      null;
    const finalSupName =
      d.supervisorName?.trim() ||
      db.supervisors.find((x) => x.id === d.supervisorId)?.name ||
      outlet.currentSupervisorName ||
      null;

    const nowIso = new Date().toISOString();
    const { workDate } = getOperationalDateAndTime(db.settings.timezone);

    outlet.currentName = d.outletName;
    outlet.currentOwnerName = d.ownerName;
    outlet.currentOwnerPhone = d.ownerPhone;
    outlet.currentDistributorId = d.distributorId ?? null;
    outlet.currentSupervisorId = d.supervisorId ?? null;
    outlet.currentDistributorName = finalDistName;
    outlet.currentSupervisorName = finalSupName;
    outlet.currentAreaText = d.areaText;
    if (parsedMap.normalizedUrl) outlet.googleMapsUrl = parsedMap.normalizedUrl;
    outlet.currentAvailabilityStatus = d.availabilityStatus;
    outlet.currentProductSizes = d.productSizes;
    outlet.currentAvailabilitySource = d.availabilitySource;
    outlet.currentCompetitorName = d.competitorName;
    outlet.currentNote = d.note;
    outlet.lastScannedAt = nowIso;
    outlet.lastScannedByPromoterId = promoter.id;
    if (d.latitude !== undefined && d.latitude !== null && String(d.latitude).trim() !== '') {
      outlet.latitude = String(d.latitude);
    } else if (parsedMap.lat !== null) {
      outlet.latitude = String(parsedMap.lat);
    }
    if (d.longitude !== undefined && d.longitude !== null && String(d.longitude).trim() !== '') {
      outlet.longitude = String(d.longitude);
    } else if (parsedMap.lng !== null) {
      outlet.longitude = String(parsedMap.lng);
    }

    const visit: LocalVisit = {
      id: nextId(db),
      uuid: d.uuid,
      visitCode: shortCode('RSC'),
      outletId: outlet.id,
      scanType: 'RESCAN',
      performedByPromoterId: promoter.id,
      originalOwnerPromoterId: outlet.ownerPromoterId,
      delegationId: activeDelegation?.id ?? null,
      workDate,
      visitedAtDevice: d.visitedAtDevice || nowIso,
      receivedAtServer: nowIso,
      availabilityStatus: d.availabilityStatus,
      productSizes: d.productSizes,
      availabilitySource: d.availabilitySource,
      competitorName: d.competitorName,
      distributorId: d.distributorId ?? null,
      supervisorId: d.supervisorId ?? null,
      distributorNameText: finalDistName,
      supervisorNameText: finalSupName,
      areaText: d.areaText,
      googleMapsUrl: parsedMap.normalizedUrl || outlet.googleMapsUrl || null,
      note: d.note,
      photoId,
      approvalStatus: 'APPROVED',
      rejectionReason: null,
      snapshotJson: {
        outletName: d.outletName,
        ownerName: d.ownerName,
        ownerPhone: d.ownerPhone,
        areaText: d.areaText,
        distributorName: finalDistName,
        supervisorName: finalSupName,
        googleMapsUrl: parsedMap.normalizedUrl || outlet.googleMapsUrl || null,
      },
      idempotencyKey: d.idempotencyKey,
      offlineSubmitted: Boolean(d.offlineSubmitted),
    };
    db.visits.push(visit);
    evaluatePromoterToday(db, promoter);
    addAudit(db, actor, 'RESCAN_VISIT', 'VISIT', visit.visitCode);
    saveDb(db);
    return { outlet: enrichOutlet(db, outlet, actor), visit: enrichVisit(db, visit) } as T;
  }

  const voidScanMatch = pathname.match(/^\/api\/scans\/(\d+)\/void$/);
  if (voidScanMatch && method === 'POST') {
    const id = Number(voidScanMatch[1]);
    const visit = db.visits.find((v) => v.id === id);
    if (!visit) throw new LocalApiError('الزيارة غير موجودة', 404);
    const reason = String(body.reason || '').trim();
    if (!reason) throw new LocalApiError('سبب الإبطال مطلوب', 400);
    visit.approvalStatus = 'VOIDED';
    visit.rejectionReason = reason;
    addAudit(db, actor, 'VOID_VISIT', 'VISIT', visit.visitCode, reason);
    saveDb(db);
    return { visit: enrichVisit(db, visit) } as T;
  }

  // ---------------- DELEGATIONS ----------------
  if (pathname === '/api/delegations' && method === 'GET') {
    const list = db.delegations
      .map((d) => ({
        ...d,
        outletName: db.outlets.find((o) => o.id === d.outletId)?.currentName || '—',
        outletCode: db.outlets.find((o) => o.id === d.outletId)?.outletCode || '—',
        ownerPromoterName: db.promoters.find((p) => p.id === d.ownerPromoterId)?.fullName || '—',
        assignedPromoterName: db.promoters.find((p) => p.id === d.assignedPromoterId)?.fullName || '—',
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { delegations: list } as T;
  }

  if (pathname === '/api/delegations' && method === 'POST') {
    const outletId = Number(body.outletId);
    const assignedPromoterId = Number(body.assignedPromoterId);
    const outlet = db.outlets.find((o) => o.id === outletId);
    if (!outlet) throw new LocalApiError('المنفذ غير موجود', 404);
    if (outlet.ownerPromoterId === assignedPromoterId) {
      throw new LocalApiError('هذا المروج هو المالك الأصلي للمنفذ بالفعل', 400);
    }
    const del: LocalDelegation = {
      id: nextId(db),
      delegationCode: shortCode('DLG'),
      outletId,
      ownerPromoterId: outlet.ownerPromoterId,
      assignedPromoterId,
      assignedByAdminId: actor.id,
      reason: String(body.reason || 'تكليف إداري بإعادة المسح'),
      notes: body.notes ? String(body.notes) : null,
      validFrom: body.validFrom ? new Date(String(body.validFrom)).toISOString() : new Date().toISOString(),
      validUntil: body.validUntil
        ? new Date(String(body.validUntil)).toISOString()
        : new Date(Date.now() + 7 * 86400000).toISOString(),
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
      cancellationReason: null,
    };
    db.delegations.push(del);
    const assigned = db.promoters.find((p) => p.id === assignedPromoterId);
    if (assigned) {
      db.notifications.push({
        id: nextId(db),
        userId: assigned.userId,
        title: `تكليف إداري جديد (${del.delegationCode})`,
        body: `تم تكليفك بإعادة مسح منفذ «${outlet.currentName}». السبب: ${del.reason}`,
        type: 'DELEGATION',
        readAt: null,
        createdAt: new Date().toISOString(),
      });
    }
    addAudit(db, actor, 'CREATE_DELEGATION', 'DELEGATION', del.delegationCode, del.reason);
    saveDb(db);
    return { delegation: del } as T;
  }

  const cancelDelMatch = pathname.match(/^\/api\/delegations\/(\d+)\/cancel$/);
  if (cancelDelMatch && method === 'POST') {
    const id = Number(cancelDelMatch[1]);
    const del = db.delegations.find((d) => d.id === id);
    if (!del) throw new LocalApiError('التكليف غير موجود', 404);
    del.status = 'CANCELLED';
    del.cancellationReason = String(body.reason || 'إلغاء إداري');
    addAudit(db, actor, 'CANCEL_DELEGATION', 'DELEGATION', del.delegationCode, del.cancellationReason);
    saveDb(db);
    return { delegation: del } as T;
  }

  // ---------------- PROMOTERS CRUD ----------------
  if (pathname === '/api/promoters' && method === 'GET') {
    const { workDate } = getOperationalDateAndTime(db.settings.timezone);
    const list = db.promoters.map((p) => {
      const u = db.users.find((x) => x.id === p.userId);
      const team = db.teams.find((t) => t.id === p.teamId);
      const sup = db.supervisors.find((s) => s.id === p.supervisorId);
      const sched = db.schedules.find((s) => s.id === p.scheduleId);
      const { record, evaluation } = evaluatePromoterToday(db, p);
      return {
        id: p.id,
        fullName: p.fullName,
        phone: p.phone,
        areaName: p.areaName,
        teamId: p.teamId,
        supervisorId: p.supervisorId,
        scheduleId: p.scheduleId,
        teamName: team?.name || '—',
        supervisorName: sup?.name || '—',
        scheduleName: sched?.name || '—',
        defaultTarget: p.defaultTarget,
        defaultRescanTarget: p.defaultRescanTarget ?? p.defaultTarget,
        status: p.status,
        accountStatus: u?.accountStatus || p.status,
        todayStatus: record?.checkInStatus || 'NOT_STARTED',
        todayResult: record?.attendanceResult || evaluation.expectedResult,
        todayPercentage: Math.round(evaluation.percentage),
        todayAchievementCount: evaluation.totalAchievement,
        workDate,
        lastLoginAt: u?.lastLoginAt ?? null,
        createdAt: p.createdAt,
        adminNotes: p.adminNotes,
      };
    });
    return { promoters: list } as T;
  }

  if (pathname === '/api/promoters' && method === 'POST') {
    const fullName = String(body.fullName || '').trim();
    const phone = String(body.phone || '').trim();
    const password = String(body.password || '');
    const attendancePassword = String(body.attendancePassword || '1234');
    if (!fullName || !phone || password.length < 6) {
      throw new LocalApiError('يرجى إدخال الاسم ورقم الهاتف وكلمة مرور لا تقل عن 6 أحرف', 400);
    }
    if (db.users.some((u) => u.phone === phone)) {
      throw new LocalApiError('رقم الهاتف مسجل مسبقاً لمستخدم آخر', 409);
    }
    const nowIso = new Date().toISOString();
    const userId = nextId(db);
    db.users.push({
      id: userId,
      uid: null,
      phone,
      email: null,
      fullName,
      password,
      role: 'PROMOTER',
      accountStatus: body.status === 'DISABLED' ? 'DISABLED' : 'ACTIVE',
      lastLoginAt: null,
      createdAt: nowIso,
    });
    const defInit = Number(body.defaultTarget || 20);
    const defRescan = Number(body.defaultRescanTarget ?? defInit);
    const promoter: LocalPromoter = {
      id: nextId(db),
      userId,
      fullName,
      phone,
      teamId: body.teamId ? Number(body.teamId) : db.teams[0]?.id ?? null,
      supervisorId: body.supervisorId ? Number(body.supervisorId) : db.supervisors[0]?.id ?? null,
      scheduleId: body.scheduleId ? Number(body.scheduleId) : db.schedules[0]?.id ?? null,
      areaName: String(body.areaName || 'صنعاء — حدة والستين'),
      defaultTarget: defInit,
      defaultRescanTarget: defRescan,
      attendancePassword,
      adminNotes: body.adminNotes ? String(body.adminNotes) : null,
      status: body.status === 'DISABLED' ? 'DISABLED' : 'ACTIVE',
      createdAt: nowIso,
    };
    db.promoters.push(promoter);
    addAudit(db, actor, 'CREATE_PROMOTER', 'PROMOTER', promoter.id);
    saveDb(db);
    return { promoter } as T;
  }

  const promoterDetailMatch = pathname.match(/^\/api\/promoters\/(\d+)$/);
  if (promoterDetailMatch && method === 'GET') {
    const id = Number(promoterDetailMatch[1]);
    const p = db.promoters.find((x) => x.id === id);
    if (!p) throw new LocalApiError('المروج غير موجود', 404);
    const u = db.users.find((x) => x.id === p.userId);
    const ownedOutlets = db.outlets
      .filter((o) => o.ownerPromoterId === id)
      .map((o) => enrichOutlet(db, o, actor));
    const visits = db.visits
      .filter((v) => v.performedByPromoterId === id)
      .sort((a, b) => b.receivedAtServer.localeCompare(a.receivedAtServer))
      .map((v) => enrichVisit(db, v));
    const initialScans = visits.filter((v) => v.scanType === 'INITIAL');
    const rescanVisits = visits.filter((v) => v.scanType === 'RESCAN');
    const attendance = db.attendance
      .filter((a) => a.promoterId === id)
      .sort((a, b) => b.workDate.localeCompare(a.workDate));
    const delegations = db.delegations.filter(
      (d) => d.assignedPromoterId === id || d.ownerPromoterId === id,
    );
    const activeSessions = db.sessions
      .filter((s) => s.userId === p.userId)
      .map((s, idx) => ({
        id: idx + 1,
        deviceName: `متصفح المروج (${s.deviceId.slice(0, 10)})`,
        platform: 'WEB',
        lastSeenAt: s.createdAt,
      }));
    const audits = db.auditLogs
      .filter((l) => l.entityId === String(id) || l.actorUserId === p.userId)
      .slice(0, 30);
    return {
      promoter: {
        ...p,
        accountStatus: u?.accountStatus || p.status,
        lastLoginAt: u?.lastLoginAt ?? null,
        teamName: db.teams.find((t) => t.id === p.teamId)?.name || '—',
        supervisorName: db.supervisors.find((s) => s.id === p.supervisorId)?.name || '—',
        scheduleName: db.schedules.find((s) => s.id === p.scheduleId)?.name || '—',
      },
      ownedOutlets,
      initialScans,
      rescanVisits,
      visits,
      attendance,
      delegations,
      activeSessions,
      audits,
      auditLogs: audits,
    } as T;
  }

  const promoterUpdateMatch = pathname.match(/^\/api\/promoters\/(\d+)$/);
  if (promoterUpdateMatch && method === 'PATCH') {
    const id = Number(promoterUpdateMatch[1]);
    const p = db.promoters.find((x) => x.id === id);
    if (!p) throw new LocalApiError('المروج غير موجود', 404);
    if (body.fullName !== undefined) p.fullName = String(body.fullName);
    if (body.phone !== undefined) p.phone = String(body.phone);
    if (body.teamId !== undefined) p.teamId = body.teamId ? Number(body.teamId) : null;
    if (body.supervisorId !== undefined) p.supervisorId = body.supervisorId ? Number(body.supervisorId) : null;
    if (body.scheduleId !== undefined) p.scheduleId = body.scheduleId ? Number(body.scheduleId) : null;
    if (body.areaName !== undefined) p.areaName = String(body.areaName);
    if (body.defaultTarget !== undefined) p.defaultTarget = Math.max(1, Number(body.defaultTarget));
    if (body.defaultRescanTarget !== undefined)
      p.defaultRescanTarget = Math.max(1, Number(body.defaultRescanTarget));
    if (body.adminNotes !== undefined) p.adminNotes = body.adminNotes ? String(body.adminNotes) : null;
    const u = db.users.find((x) => x.id === p.userId);
    if (u) {
      u.fullName = p.fullName;
      u.phone = p.phone;
    }
    addAudit(db, actor, 'UPDATE_PROMOTER', 'PROMOTER', id, String(body.reason || 'تحديث بيانات المروج'));
    saveDb(db);
    return { promoter: p } as T;
  }

  const promoterStatusMatch = pathname.match(/^\/api\/promoters\/(\d+)\/status$/);
  if (promoterStatusMatch && method === 'PATCH') {
    const id = Number(promoterStatusMatch[1]);
    const p = db.promoters.find((x) => x.id === id);
    if (!p) throw new LocalApiError('المروج غير موجود', 404);
    const nextStatus = body.status === 'DISABLED' ? 'DISABLED' : 'ACTIVE';
    p.status = nextStatus;
    const u = db.users.find((x) => x.id === p.userId);
    if (u) u.accountStatus = nextStatus;
    addAudit(db, actor, 'TOGGLE_PROMOTER_STATUS', 'PROMOTER', id, nextStatus);
    saveDb(db);
    return { ok: true } as T;
  }

  const promoterResetPassMatch = pathname.match(/^\/api\/promoters\/(\d+)\/reset-password$/);
  if (promoterResetPassMatch && method === 'POST') {
    const id = Number(promoterResetPassMatch[1]);
    const p = db.promoters.find((x) => x.id === id);
    const u = p ? db.users.find((x) => x.id === p.userId) : null;
    if (!u) throw new LocalApiError('المروج غير موجود', 404);
    u.password = String(body.newPassword || 'Promo@1234');
    addAudit(db, actor, 'RESET_PROMOTER_PASSWORD', 'PROMOTER', id);
    saveDb(db);
    return { ok: true } as T;
  }

  const promoterResetAttMatch = pathname.match(/^\/api\/promoters\/(\d+)\/reset-attendance-password$/);
  if (promoterResetAttMatch && method === 'POST') {
    const id = Number(promoterResetAttMatch[1]);
    const p = db.promoters.find((x) => x.id === id);
    if (!p) throw new LocalApiError('المروج غير موجود', 404);
    p.attendancePassword = String(body.newPassword || '1234');
    addAudit(db, actor, 'RESET_ATTENDANCE_PASSWORD', 'PROMOTER', id);
    saveDb(db);
    return { ok: true } as T;
  }

  const promoterRevokeMatch = pathname.match(/^\/api\/promoters\/(\d+)\/revoke-sessions$/);
  if (promoterRevokeMatch && method === 'POST') {
    const id = Number(promoterRevokeMatch[1]);
    const p = db.promoters.find((x) => x.id === id);
    if (p) {
      db.sessions = db.sessions.filter((s) => s.userId !== p.userId);
      addAudit(db, actor, 'REVOKE_SESSIONS', 'PROMOTER', id);
      saveDb(db);
    }
    return { ok: true } as T;
  }

  // ---------------- ORG & USERS ----------------
  if (pathname === '/api/teams' && method === 'POST') {
    const team: LocalTeam = {
      id: nextId(db),
      name: String(body.name || '').trim(),
      areaName: String(body.areaName || '').trim(),
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };
    db.teams.push(team);
    saveDb(db);
    return { team } as T;
  }

  if (pathname === '/api/supervisors' && method === 'POST') {
    const sup: LocalSupervisor = {
      id: nextId(db),
      name: String(body.name || '').trim(),
      phone: String(body.phone || '').trim(),
      teamId: body.teamId ? Number(body.teamId) : null,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };
    db.supervisors.push(sup);
    saveDb(db);
    return { supervisor: sup } as T;
  }

  if (pathname === '/api/distributors' && method === 'POST') {
    const dist: LocalDistributor = {
      id: nextId(db),
      name: String(body.name || '').trim(),
      phone: body.phone ? String(body.phone).trim() : null,
      areaName: String(body.areaName || '').trim(),
      supervisorId: body.supervisorId ? Number(body.supervisorId) : null,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };
    db.distributors.push(dist);
    saveDb(db);
    return { distributor: dist } as T;
  }

  if (pathname === '/api/users' && method === 'GET') {
    return {
      users: db.users.map(({ password: _p, ...u }) => u),
    } as T;
  }

  if (pathname === '/api/users' && method === 'POST') {
    const u: LocalUser = {
      id: nextId(db),
      uid: null,
      fullName: String(body.fullName || '').trim(),
      phone: body.phone ? String(body.phone).trim() : null,
      email: body.email ? String(body.email).trim() : null,
      password: String(body.password || 'Admin@1234'),
      role: (body.role as UserRole) || 'ADMIN',
      accountStatus: 'ACTIVE',
      lastLoginAt: null,
      createdAt: new Date().toISOString(),
    };
    db.users.push(u);
    addAudit(db, actor, 'CREATE_ADMIN_USER', 'USER', u.id);
    saveDb(db);
    const { password: _p, ...safe } = u;
    return { user: safe } as T;
  }

  // ---------------- DASHBOARD ----------------
  if (pathname === '/api/dashboard' && method === 'GET') {
    const { workDate: today } = getOperationalDateAndTime(db.settings.timezone);
    const dateFrom = params.get('dateFrom') || today;
    const dateTo = params.get('dateTo') || today;
    const teamId = params.get('teamId') ? Number(params.get('teamId')) : null;
    const supervisorIdFilter = params.get('supervisorId') ? Number(params.get('supervisorId')) : null;
    const promoterIdFilter = params.get('promoterId') ? Number(params.get('promoterId')) : null;

    const scopedPromoters = db.promoters.filter((p) => {
      if (teamId && p.teamId !== teamId) return false;
      if (supervisorIdFilter && p.supervisorId !== supervisorIdFilter) return false;
      if (promoterIdFilter && p.id !== promoterIdFilter) return false;
      return true;
    });
    const scopedIds = new Set(scopedPromoters.map((p) => p.id));

    const scopedVisits = db.visits.filter(
      (v) =>
        scopedIds.has(v.performedByPromoterId) &&
        v.workDate >= dateFrom &&
        v.workDate <= dateTo &&
        v.approvalStatus !== 'VOIDED',
    );
    const approvedVisits = scopedVisits.filter((v) => v.approvalStatus === 'APPROVED');
    const initialScansCount = approvedVisits.filter((v) => v.scanType === 'INITIAL').length;
    const rescanCount = approvedVisits.filter((v) => v.scanType === 'RESCAN').length;

    const todayAtt = db.attendance.filter((a) => scopedIds.has(a.promoterId) && a.workDate === today);
    const presentCount = todayAtt.filter((a) => a.checkInStatus === 'ON_TIME').length;
    const lateCount = todayAtt.filter((a) => a.checkInStatus === 'LATE_IN_GRACE').length;
    const absentCount = todayAtt.filter(
      (a) => a.checkInStatus === 'ABSENT_AUTO' || a.attendanceResult === 'ABSENT',
    ).length;
    const checkedOutCount = todayAtt.filter((a) => Boolean(a.checkOutAt)).length;

    const promoterAchievements = scopedPromoters.map((p) => {
      const pVisits = approvedVisits.filter((v) => v.performedByPromoterId === p.id);
      const { target, rescanTarget } = getTargetsForPromoterDate(db, p, today);
      const initCnt = pVisits.filter((v) => v.scanType === 'INITIAL').length;
      const rescanCnt = pVisits.filter((v) => v.scanType === 'RESCAN').length;
      const ach = computeAchievementResult(
        initCnt,
        rescanCnt,
        target,
        db.settings.halfDayThreshold,
        db.settings.fullDayThreshold,
        rescanTarget,
      );
      const teamName = db.teams.find((t) => t.id === p.teamId)?.name || '—';
      return {
        promoterId: p.id,
        fullName: p.fullName,
        teamName,
        percentage: Math.round(ach.percentage),
        totalAchievement: ach.totalAchievement,
        target,
      };
    });

    const uniqueOutletIds = new Set(approvedVisits.map((v) => v.outletId));
    let availOutlets = 0;
    let unavailOutlets = 0;
    for (const oid of uniqueOutletIds) {
      const o = db.outlets.find((x) => x.id === oid);
      if (o?.currentAvailabilityStatus === 'AVAILABLE') availOutlets += 1;
      else unavailOutlets += 1;
    }

    const dailyMap = new Map<string, { date: string; initial: number; rescan: number }>();
    for (const v of approvedVisits) {
      const row = dailyMap.get(v.workDate) || { date: v.workDate, initial: 0, rescan: 0 };
      if (v.scanType === 'INITIAL') row.initial += 1;
      else row.rescan += 1;
      dailyMap.set(v.workDate, row);
    }

    const teamPerformance = db.teams.map((t) => {
      const memberIds = new Set(db.promoters.filter((p) => p.teamId === t.id).map((p) => p.id));
      const tv = approvedVisits.filter((v) => memberIds.has(v.performedByPromoterId));
      const initial = tv.filter((v) => v.scanType === 'INITIAL').length;
      const rescan = tv.filter((v) => v.scanType === 'RESCAN').length;
      return { teamName: t.name, initial, rescan, total: initial + rescan };
    });

    return {
      dateFrom,
      dateTo,
      today,
      kpis: {
        totalPromoters: scopedPromoters.length,
        activePromoters: scopedPromoters.filter((p) => p.status === 'ACTIVE').length,
        presentCount,
        lateCount,
        absentCount,
        checkedOutCount,
        incompleteCheckoutCount: Math.max(0, presentCount + lateCount - checkedOutCount),
        initialScansCount,
        rescanCount,
        totalVisitsCount: approvedVisits.length,
        pendingReviewCount: scopedVisits.filter((v) => v.approvalStatus === 'PENDING_REVIEW').length,
      },
      charts: {
        attendanceBreakdown: [
          { name: 'في الوقت', value: presentCount, fill: '#15803D' },
          { name: 'متأخر ضمن المهلة', value: lateCount, fill: '#D97706' },
          { name: 'غياب', value: absentCount, fill: '#C81E1E' },
        ],
        scanTypeBreakdown: [
          { name: 'مسح أولي', value: initialScansCount, fill: '#C81E1E' },
          { name: 'إعادة مسح', value: rescanCount, fill: '#D97706' },
        ],
        availabilityBreakdown: [
          { name: 'متوفر', value: availOutlets },
          { name: 'غير متوفر', value: unavailOutlets },
        ],
        teamPerformance,
        dailyTrend: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
        promoterAchievements,
      },
      quickTables: {
        topPromoters: [...promoterAchievements].sort((a, b) => b.percentage - a.percentage).slice(0, 5),
        belowHalfPromoters: promoterAchievements.filter((p) => p.percentage < 50),
        latePromoters: todayAtt
          .filter((a) => a.checkInStatus === 'LATE_IN_GRACE')
          .map((a) => ({
            id: a.id,
            fullName: db.promoters.find((p) => p.id === a.promoterId)?.fullName || '—',
            checkInAt: a.checkInAt,
            workDate: a.workDate,
          })),
        recentScans: approvedVisits
          .slice()
          .sort((a, b) => b.receivedAtServer.localeCompare(a.receivedAtServer))
          .slice(0, 10)
          .map((v) => {
            const ev = enrichVisit(db, v);
            return {
              id: ev.id,
              visitCode: ev.visitCode,
              scanType: ev.scanType,
              outletName: ev.outletName,
              areaText: ev.areaText,
              performedByName: ev.performedByName,
              isDelegated: ev.isDelegated,
              approvalStatus: ev.approvalStatus,
              workDate: ev.workDate,
              createdAt: ev.receivedAtServer,
            };
          }),
        recentAudits: db.auditLogs.slice(0, 8).map((a) => ({
          id: a.id,
          actorName: a.actorName,
          action: a.action,
          entityType: a.entityType,
          reason: a.reason,
          createdAt: a.createdAt,
        })),
      },
    } as T;
  }

  // ---------------- REPORTS ----------------
  if (pathname === '/api/reports/preview' && method === 'POST') {
    const { workDate: today } = getOperationalDateAndTime(db.settings.timezone);
    const dateFrom = String(body.dateFrom || today);
    const dateTo = String(body.dateTo || today);
    const reportType = String(body.reportType || 'COMPREHENSIVE'); // INITIAL | RESCAN | COMPREHENSIVE
    const scanTypeFilter =
      reportType === 'INITIAL'
        ? 'INITIAL'
        : reportType === 'RESCAN'
          ? 'RESCAN'
          : String(body.scanType || 'ALL');
    const areaFilter = String(body.areaText || body.area || '').trim().toLowerCase();
    const availabilitySourceFilter = String(body.availabilitySource || '').trim();
    const distributorIdFilter = body.distributorId ? Number(body.distributorId) : null;
    const supervisorIdFilter = body.supervisorId ? Number(body.supervisorId) : null;
    const promoterIdFilter =
      actor.role === 'PROMOTER'
        ? actor.promoterId
        : body.promoterId
          ? Number(body.promoterId)
          : null;

    const matched = db.visits
      .filter((v) => {
        if (v.approvalStatus !== 'APPROVED') return false;
        if (v.workDate < dateFrom || v.workDate > dateTo) return false;
        if (promoterIdFilter && v.performedByPromoterId !== promoterIdFilter) return false;
        if (scanTypeFilter !== 'ALL' && v.scanType !== scanTypeFilter) return false;
        if (areaFilter && !v.areaText.toLowerCase().includes(areaFilter)) return false;
        if (availabilitySourceFilter && v.availabilitySource !== availabilitySourceFilter) return false;
        if (distributorIdFilter && v.distributorId !== distributorIdFilter) return false;
        if (supervisorIdFilter && v.supervisorId !== supervisorIdFilter) return false;
        return true;
      })
      .sort((a, b) => b.receivedAtServer.localeCompare(a.receivedAtServer));

    const latestPerOutlet = new Map<number, LocalVisit>();
    for (const v of matched) {
      if (!latestPerOutlet.has(v.outletId)) {
        latestPerOutlet.set(v.outletId, v);
      }
    }

    let availableUniqueOutlets = 0;
    let unavailableUniqueOutlets = 0;
    let sizeSmallCount = 0;
    let sizeMediumCount = 0;
    let sizeLargeCount = 0;
    let companyDistributorCount = 0;
    let otherSourceCount = 0;

    for (const latest of latestPerOutlet.values()) {
      if (latest.availabilityStatus === 'AVAILABLE') {
        availableUniqueOutlets += 1;
        if (latest.productSizes.includes('SMALL')) sizeSmallCount += 1;
        if (latest.productSizes.includes('MEDIUM')) sizeMediumCount += 1;
        if (latest.productSizes.includes('LARGE')) sizeLargeCount += 1;
        if (latest.availabilitySource === 'COMPANY_DISTRIBUTOR') companyDistributorCount += 1;
        else if (latest.availabilitySource === 'OTHER_SOURCE') otherSourceCount += 1;
      } else {
        unavailableUniqueOutlets += 1;
      }
    }

    const areaMap = new Map<string, { area: string; visits: number; outletIds: Set<number> }>();
    const promoterMap = new Map<
      number,
      { promoterId: number; promoterName: string; initialCount: number; rescanCount: number; totalVisits: number; outletIds: Set<number> }
    >();

    for (const v of matched) {
      const a = areaMap.get(v.areaText) || { area: v.areaText, visits: 0, outletIds: new Set<number>() };
      a.visits += 1;
      a.outletIds.add(v.outletId);
      areaMap.set(v.areaText, a);

      const pName = db.promoters.find((p) => p.id === v.performedByPromoterId)?.fullName || '—';
      const pm = promoterMap.get(v.performedByPromoterId) || {
        promoterId: v.performedByPromoterId,
        promoterName: pName,
        initialCount: 0,
        rescanCount: 0,
        totalVisits: 0,
        outletIds: new Set<number>(),
      };
      if (v.scanType === 'INITIAL') pm.initialCount += 1;
      else pm.rescanCount += 1;
      pm.totalVisits += 1;
      pm.outletIds.add(v.outletId);
      promoterMap.set(v.performedByPromoterId, pm);
    }

    const initialScansCount = matched.filter((v) => v.scanType === 'INITIAL').length;
    const rescanVisitsCount = matched.filter((v) => v.scanType === 'RESCAN').length;
    const delegatedVisitsCount = matched.filter((v) => Boolean(v.delegationId)).length;
    const promoterName =
      promoterIdFilter !== null
        ? db.promoters.find((p) => p.id === promoterIdFilter)?.fullName
        : undefined;

    const titleMap: Record<string, string> = {
      INITIAL: 'تقرير المسح الأولي (منفصل)',
      RESCAN: 'تقرير إعادة المسح (منفصل)',
      COMPREHENSIVE: 'التقرير الميداني الشامل',
    };
    const dateRangeLabel = dateFrom === dateTo ? dateFrom : `${dateFrom} إلى ${dateTo}`;

    const competitorCounts = new Map<string, number>();
    for (const latest of latestPerOutlet.values()) {
      const cname = (latest.competitorName || '').trim();
      if (cname && cname !== 'لا يوجد' && cname !== '—') {
        competitorCounts.set(cname, (competitorCounts.get(cname) || 0) + 1);
      }
    }
    const topCompetitors = Array.from(competitorCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const byAreaArr = Array.from(areaMap.values()).map((a) => ({
      area: a.area,
      visits: a.visits,
      uniqueOutlets: a.outletIds.size,
    }));

    const insights = generateReportInsights({
      reportType,
      uniqueOutletsCount: latestPerOutlet.size,
      initialScansCount,
      rescanVisitsCount,
      totalVisitsCount: matched.length,
      availableUniqueOutlets,
      unavailableUniqueOutlets,
      sizeSmallCount,
      sizeMediumCount,
      sizeLargeCount,
      companyDistributorCount,
      otherSourceCount,
      topCompetitors,
      byArea: byAreaArr,
    });

    const report: ReportSummary = {
      reportType,
      dateFrom,
      dateTo,
      generatedAt: new Date().toISOString(),
      promoterName,
      filtersApplied: {
        reportType,
        scanType: scanTypeFilter,
        area: areaFilter || null,
        promoterId: promoterIdFilter,
      },
      uniqueOutletsCount: latestPerOutlet.size,
      initialScansCount,
      rescanVisitsCount,
      totalVisitsCount: matched.length,
      delegatedVisitsCount,
      availableUniqueOutlets,
      unavailableUniqueOutlets,
      sizeSmallCount,
      sizeMediumCount,
      sizeLargeCount,
      companyDistributorCount,
      otherSourceCount,
      topCompetitors,
      executiveSummary: insights.executiveSummary,
      recommendations: insights.recommendations,
      byArea: byAreaArr,
      byPromoter: Array.from(promoterMap.values()).map((pm) => ({
        promoterId: pm.promoterId,
        promoterName: pm.promoterName,
        initialCount: pm.initialCount,
        rescanCount: pm.rescanCount,
        totalVisits: pm.totalVisits,
        uniqueOutlets: pm.outletIds.size,
      })),
      records: matched.map((v) => {
        const ev = enrichVisit(db, v);
        return {
          id: ev.id,
          visitCode: ev.visitCode,
          scanType: ev.scanType,
          workDate: ev.workDate,
          visitedAt: ev.visitedAtDevice,
          outletCode: ev.outletCode,
          outletName: ev.outletName,
          ownerName: ev.ownerName,
          ownerPhone: ev.ownerPhone,
          availabilityStatus: ev.availabilityStatus,
          productSizes: ev.productSizes,
          availabilitySource: ev.availabilitySource,
          competitorName: ev.competitorName,
          distributorName: ev.distributorName,
          supervisorName: ev.supervisorName,
          areaText: ev.areaText,
          googleMapsUrl: ev.googleMapsUrl,
          latitude: ev.latitude,
          longitude: ev.longitude,
          note: ev.note,
          performedByName: ev.performedByName,
          originalOwnerName: ev.originalOwnerName,
          isDelegated: ev.isDelegated,
          delegationCode: ev.delegationCode,
          approvalStatus: ev.approvalStatus,
          photoId: ev.photoId,
        };
      }),
      copyText: buildCopyReadyReportText({
        reportType,
        title: titleMap[reportType] || 'التقرير الميداني الشامل',
        dateRangeLabel,
        promoterName,
        uniqueOutletsCount: latestPerOutlet.size,
        initialScansCount,
        rescanVisitsCount,
        totalVisitsCount: matched.length,
        availableUniqueOutlets,
        unavailableUniqueOutlets,
        sizeSmallCount,
        sizeMediumCount,
        sizeLargeCount,
        companyDistributorCount,
        otherSourceCount,
        topCompetitors,
        executiveSummary: insights.executiveSummary,
        recommendations: insights.recommendations,
      }),
    };

    return { report } as T;
  }

  throw new LocalApiError('المسار المطلوب غير موجود', 404);
}
