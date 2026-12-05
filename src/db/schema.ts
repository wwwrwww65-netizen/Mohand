import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. Users (Admins, Supervisors, Auditors, Promoters)
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').unique(), // Firebase Auth UID (nullable for phone/password-only promoters)
  phone: text('phone').unique(),
  email: text('email').unique(),
  fullName: text('full_name').notNull(),
  passwordHash: text('password_hash'),
  role: text('role').notNull().default('PROMOTER'), // SUPER_ADMIN | ADMIN | SUPERVISOR | AUDITOR | PROMOTER
  accountStatus: text('account_status').notNull().default('ACTIVE'), // ACTIVE | DISABLED
  failedLoginAttempts: integer('failed_login_attempts').notNull().default(0),
  lockedUntil: timestamp('locked_until'),
  lastLoginAt: timestamp('last_login_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 2. Devices & Sessions (supports admin session revocation)
export const userSessions = pgTable('user_sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  deviceIdentifier: text('device_identifier').notNull(),
  deviceName: text('device_name').notNull(),
  platform: text('platform').notNull().default('WEB'), // ANDROID | WEB
  isTrusted: boolean('is_trusted').notNull().default(true),
  lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
  revokedAt: timestamp('revoked_at'),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 3. Teams & Operational Areas
export const teams = pgTable('teams', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  areaName: text('area_name').notNull(),
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | INACTIVE
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 4. Supervisors
export const supervisors = pgTable('supervisors', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  teamId: integer('team_id').references(() => teams.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | INACTIVE
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 5. Distributors
export const distributors = pgTable('distributors', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  phone: text('phone'),
  areaName: text('area_name').notNull(),
  supervisorId: integer('supervisor_id').references(() => supervisors.id, {
    onDelete: 'set null',
  }),
  status: text('status').notNull().default('ACTIVE'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 6. Work Schedules
export const workSchedules = pgTable('work_schedules', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  timezone: text('timezone').notNull().default('Asia/Aden'),
  checkInOpenTime: text('check_in_open_time').notNull().default('07:30'), // HH:mm
  shiftStartTime: text('shift_start_time').notNull().default('08:00'), // HH:mm
  graceMinutes: integer('grace_minutes').notNull().default(30),
  checkOutAvailableTime: text('check_out_available_time').notNull().default('15:00'), // HH:mm
  checkOutCloseTime: text('check_out_close_time').notNull().default('16:00'), // HH:mm
  workDays: jsonb('work_days').$type<number[]>().notNull().default([0, 1, 2, 3, 4, 6]), // 0=Sun..6=Sat
  checkInMethod: text('check_in_method').notNull().default('BIOMETRIC_OR_PASSWORD'),
  checkOutMethod: text('check_out_method').notNull().default('BIOMETRIC_OR_PASSWORD'),
  defaultTarget: integer('default_target').notNull().default(20),
  defaultRescanTarget: integer('default_rescan_target').notNull().default(20),
  effectiveFrom: text('effective_from'),
  effectiveTo: text('effective_to'),
  status: text('status').notNull().default('ACTIVE'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 7. Promoters
export const promoters = pgTable('promoters', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull().unique(),
  photoUrl: text('photo_url'),
  teamId: integer('team_id').references(() => teams.id, { onDelete: 'set null' }),
  supervisorId: integer('supervisor_id').references(() => supervisors.id, {
    onDelete: 'set null',
  }),
  scheduleId: integer('schedule_id').references(() => workSchedules.id, {
    onDelete: 'set null',
  }),
  areaName: text('area_name').notNull().default('صنعاء — حدة والستين'),
  defaultTarget: integer('default_target').notNull().default(20),
  defaultRescanTarget: integer('default_rescan_target').notNull().default(20),
  adminNotes: text('admin_notes'),
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | DISABLED
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 8. Separate Attendance Credentials (distinct from Account Password)
export const attendanceCredentials = pgTable('attendance_credentials', {
  id: serial('id').primaryKey(),
  promoterId: integer('promoter_id')
    .references(() => promoters.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  attendancePasswordHash: text('attendance_password_hash').notNull(),
  systemBiometricCodeHash: text('system_biometric_code_hash'),
  systemBiometricLabel: text('system_biometric_label'),
  systemBiometricRegisteredAt: timestamp('system_biometric_registered_at'),
  failedAttempts: integer('failed_attempts').notNull().default(0),
  lockedUntil: timestamp('locked_until'),
  resetByUserId: integer('reset_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 9. Schedule Exceptions (Holidays, Custom Hours, Custom Target, Leave, Mission)
export const scheduleExceptions = pgTable('schedule_exceptions', {
  id: serial('id').primaryKey(),
  promoterId: integer('promoter_id').references(() => promoters.id, {
    onDelete: 'cascade',
  }),
  teamId: integer('team_id').references(() => teams.id, { onDelete: 'cascade' }),
  workDate: text('work_date').notNull(), // YYYY-MM-DD
  exceptionType: text('exception_type').notNull(), // HOLIDAY | CUSTOM_HOURS | CUSTOM_TARGET | LEAVE | MISSION
  overrideValues: jsonb('override_values').$type<Record<string, unknown>>().notNull().default({}),
  reason: text('reason').notNull(),
  createdByUserId: integer('created_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 10. Daily Targets (historical snapshot-safe per promoter/date)
export const dailyTargets = pgTable(
  'daily_targets',
  {
    id: serial('id').primaryKey(),
    promoterId: integer('promoter_id')
      .references(() => promoters.id, { onDelete: 'cascade' })
      .notNull(),
    workDate: text('work_date').notNull(), // YYYY-MM-DD
    targetCount: integer('target_count').notNull(),
    rescanTargetCount: integer('rescan_target_count').notNull().default(20),
    policyVersion: text('policy_version').notNull().default('1.0'),
    createdByUserId: integer('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('daily_targets_promoter_date_idx').on(table.promoterId, table.workDate)],
);

// 11. Attendance Records (one per promoter per work_date)
export const attendanceRecords = pgTable(
  'attendance_records',
  {
    id: serial('id').primaryKey(),
    promoterId: integer('promoter_id')
      .references(() => promoters.id, { onDelete: 'cascade' })
      .notNull(),
    workDate: text('work_date').notNull(), // YYYY-MM-DD
    checkInAt: timestamp('check_in_at'),
    checkInMethod: text('check_in_method'), // BIOMETRIC | ATTENDANCE_PASSWORD | ADMIN_OVERRIDE
    checkInStatus: text('check_in_status').notNull().default('NOT_STARTED'), // NOT_STARTED | ON_TIME | LATE_IN_GRACE | ABSENT_AUTO | PENDING_VERIFICATION
    checkOutAt: timestamp('check_out_at'),
    checkOutMethod: text('check_out_method'),
    attendanceResult: text('attendance_result').notNull().default('PENDING'), // PENDING | FULL_DAY | HALF_DAY | ABSENT | EXCUSED_LEAVE | FIELD_MISSION
    dailyTaskMode: text('daily_task_mode'), // INITIAL | RESCAN | null (chosen once after check-in; locked once >= 1 scan is recorded)
    targetSnapshot: integer('target_snapshot').notNull().default(20),
    rescanTargetSnapshot: integer('rescan_target_snapshot').notNull().default(20),
    initialCountSnapshot: integer('initial_count_snapshot').notNull().default(0),
    rescanCountSnapshot: integer('rescan_count_snapshot').notNull().default(0),
    achievementCount: integer('achievement_count').notNull().default(0),
    achievementPercentage: integer('achievement_percentage').notNull().default(0), // stored as 0..999 rounded integer or tenths? Let's store integer rounded % (e.g. 85)
    sourceDeviceId: text('source_device_id'),
    offlineSubmitted: boolean('offline_submitted').notNull().default(false),
    deviceRecordedAt: timestamp('device_recorded_at'),
    adminNote: text('admin_note'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('attendance_records_promoter_date_idx').on(table.promoterId, table.workDate),
  ],
);

// 12. Outlets (Commercial Points of Sale - ownerPromoterId NEVER changes on rescan)
export const outlets = pgTable('outlets', {
  id: serial('id').primaryKey(),
  outletCode: text('outlet_code').notNull().unique(),
  ownerPromoterId: integer('owner_promoter_id')
    .references(() => promoters.id, { onDelete: 'restrict' })
    .notNull(),
  currentName: text('current_name').notNull(),
  currentOwnerName: text('current_owner_name').notNull(),
  currentOwnerPhone: text('current_owner_phone').notNull(),
  currentDistributorId: integer('current_distributor_id').references(() => distributors.id, {
    onDelete: 'set null',
  }),
  currentSupervisorId: integer('current_supervisor_id').references(() => supervisors.id, {
    onDelete: 'set null',
  }),
  currentDistributorName: text('current_distributor_name').notNull().default(''),
  currentSupervisorName: text('current_supervisor_name').notNull().default(''),
  currentAreaText: text('current_area_text').notNull(),
  currentAvailabilityStatus: text('current_availability_status').notNull().default('AVAILABLE'), // AVAILABLE | UNAVAILABLE
  currentProductSizes: jsonb('current_product_sizes').$type<string[]>().notNull().default([]),
  currentAvailabilitySource: text('current_availability_source'), // COMPANY_DISTRIBUTOR | OTHER_SOURCE | null
  currentCompetitorName: text('current_competitor_name').notNull().default(''),
  currentNote: text('current_note').notNull().default(''),
  lastScannedAt: timestamp('last_scanned_at'),
  lastScannedByPromoterId: integer('last_scanned_by_promoter_id').references(() => promoters.id, {
    onDelete: 'set null',
  }),
  // Location & Google Maps link fields
  googleMapsUrl: text('google_maps_url'),
  latitude: text('latitude'),
  longitude: text('longitude'),
  locationAccuracy: text('location_accuracy'),
  locationCapturedAt: timestamp('location_captured_at'),
  currentStatus: text('current_status').notNull().default('ACTIVE'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 13. Outlet Delegations (Admin-only temporary authorization to rescan another promoter's outlet)
export const outletDelegations = pgTable('outlet_delegations', {
  id: serial('id').primaryKey(),
  delegationCode: text('delegation_code').notNull().unique(),
  outletId: integer('outlet_id')
    .references(() => outlets.id, { onDelete: 'cascade' })
    .notNull(),
  ownerPromoterId: integer('owner_promoter_id')
    .references(() => promoters.id, { onDelete: 'restrict' })
    .notNull(),
  assignedPromoterId: integer('assigned_promoter_id')
    .references(() => promoters.id, { onDelete: 'restrict' })
    .notNull(),
  assignedByAdminId: integer('assigned_by_admin_id')
    .references(() => users.id, { onDelete: 'set null' })
    .notNull(),
  reason: text('reason').notNull(),
  notes: text('notes'),
  validFrom: timestamp('valid_from').notNull(),
  validUntil: timestamp('valid_until').notNull(),
  status: text('status').notNull().default('ACTIVE'), // SCHEDULED | ACTIVE | COMPLETED | EXPIRED | CANCELLED
  createdAt: timestamp('created_at').defaultNow().notNull(),
  cancelledAt: timestamp('cancelled_at'),
  cancelledByUserId: integer('cancelled_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  cancellationReason: text('cancellation_reason'),
});

// 14. Visit Photos (stored privately in DB, served only through RBAC-checked API)
export const visitPhotos = pgTable('visit_photos', {
  id: serial('id').primaryKey(),
  uuid: text('uuid').notNull().unique(),
  mimeType: text('mime_type').notNull().default('image/jpeg'),
  dataBase64: text('data_base64').notNull(),
  sizeBytes: integer('size_bytes').notNull().default(0),
  uploadedByUserId: integer('uploaded_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 15. Outlet Scan Visits (Immutable historical record with full Snapshot JSON)
export const outletScanVisits = pgTable('outlet_scan_visits', {
  id: serial('id').primaryKey(),
  uuid: text('uuid').notNull().unique(),
  visitCode: text('visit_code').notNull().unique(),
  outletId: integer('outlet_id')
    .references(() => outlets.id, { onDelete: 'restrict' })
    .notNull(),
  scanType: text('scan_type').notNull(), // INITIAL | RESCAN
  performedByPromoterId: integer('performed_by_promoter_id')
    .references(() => promoters.id, { onDelete: 'restrict' })
    .notNull(),
  originalOwnerPromoterId: integer('original_owner_promoter_id')
    .references(() => promoters.id, { onDelete: 'restrict' })
    .notNull(),
  delegationId: integer('delegation_id').references(() => outletDelegations.id, {
    onDelete: 'set null',
  }),
  workDate: text('work_date').notNull(), // YYYY-MM-DD in operational timezone
  visitedAtDevice: timestamp('visited_at_device').notNull(),
  receivedAtServer: timestamp('received_at_server').defaultNow().notNull(),
  availabilityStatus: text('availability_status').notNull(), // AVAILABLE | UNAVAILABLE
  productSizes: jsonb('product_sizes').$type<string[]>().notNull().default([]), // ['SMALL', 'MEDIUM', 'LARGE']
  availabilitySource: text('availability_source'), // COMPANY_DISTRIBUTOR | OTHER_SOURCE | null
  competitorName: text('competitor_name').notNull(),
  distributorId: integer('distributor_id').references(() => distributors.id, {
    onDelete: 'set null',
  }),
  supervisorId: integer('supervisor_id').references(() => supervisors.id, {
    onDelete: 'set null',
  }),
  distributorNameText: text('distributor_name_text').notNull().default(''),
  supervisorNameText: text('supervisor_name_text').notNull().default(''),
  googleMapsUrl: text('google_maps_url'),
  areaText: text('area_text').notNull(),
  note: text('note').notNull(),
  photoId: integer('photo_id').references(() => visitPhotos.id, { onDelete: 'set null' }),
  imageStatus: text('image_status').notNull().default('UPLOADED'), // UPLOADED | PENDING
  approvalStatus: text('approval_status').notNull().default('APPROVED'), // APPROVED | PENDING_REVIEW | REJECTED | VOIDED
  rejectionReason: text('rejection_reason'),
  snapshotJson: jsonb('snapshot_json').$type<Record<string, unknown>>().notNull(),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  offlineSubmitted: boolean('offline_submitted').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 16. Audit Logs (Immutable trail of sensitive actions)
export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  actorName: text('actor_name').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  oldValues: jsonb('old_values').$type<Record<string, unknown> | null>(),
  newValues: jsonb('new_values').$type<Record<string, unknown> | null>(),
  reason: text('reason'),
  ipAddress: text('ip_address'),
  deviceId: text('device_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 17. Notifications
export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  type: text('type').notNull().default('INFO'), // INFO | SUCCESS | WARNING | DANGER | DELEGATION
  entityType: text('entity_type'),
  entityId: text('entity_id'),
  readAt: timestamp('read_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 18. System Settings
export const systemSettings = pgTable('system_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  value: jsonb('value').$type<unknown>().notNull(),
  updatedByUserId: integer('updated_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  promoter: one(promoters, {
    fields: [users.id],
    references: [promoters.userId],
  }),
  sessions: many(userSessions),
  notifications: many(notifications),
}));

export const promotersRelations = relations(promoters, ({ one, many }) => ({
  user: one(users, {
    fields: [promoters.userId],
    references: [users.id],
  }),
  team: one(teams, {
    fields: [promoters.teamId],
    references: [teams.id],
  }),
  supervisor: one(supervisors, {
    fields: [promoters.supervisorId],
    references: [supervisors.id],
  }),
  schedule: one(workSchedules, {
    fields: [promoters.scheduleId],
    references: [workSchedules.id],
  }),
  ownedOutlets: many(outlets),
  attendanceRecords: many(attendanceRecords),
}));
