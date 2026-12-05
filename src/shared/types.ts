export type UserRole = 'SUPER_ADMIN' | 'ADMIN' | 'SUPERVISOR' | 'AUDITOR' | 'PROMOTER';
export type AccountStatus = 'ACTIVE' | 'DISABLED';
export type ScanType = 'INITIAL' | 'RESCAN';
export type ProductSize = 'SMALL' | 'MEDIUM' | 'LARGE';
export type AvailabilityStatus = 'AVAILABLE' | 'UNAVAILABLE';
export type AvailabilitySource = 'COMPANY_DISTRIBUTOR' | 'OTHER_SOURCE';
export type ApprovalStatus = 'APPROVED' | 'PENDING_REVIEW' | 'REJECTED' | 'VOIDED';
export type CheckInStatus =
  | 'NOT_STARTED'
  | 'ON_TIME'
  | 'LATE_IN_GRACE'
  | 'ABSENT_AUTO'
  | 'PENDING_VERIFICATION';
export type AttendanceResult =
  | 'PENDING'
  | 'FULL_DAY'
  | 'HALF_DAY'
  | 'ABSENT'
  | 'EXCUSED_LEAVE'
  | 'FIELD_MISSION';
export type DelegationStatus = 'SCHEDULED' | 'ACTIVE' | 'COMPLETED' | 'EXPIRED' | 'CANCELLED';

export interface AuthUser {
  id: number;
  uid: string | null;
  phone: string | null;
  email: string | null;
  fullName: string;
  role: UserRole;
  accountStatus: AccountStatus;
  promoterId: number | null;
  teamId: number | null;
  supervisorId: number | null;
  defaultTarget: number | null;
  defaultRescanTarget?: number | null;
  areaName: string | null;
  systemBiometricRegistered?: boolean;
  systemBiometricLabel?: string | null;
  systemBiometricRegisteredAt?: string | null;
  permissions: string[];
}

export interface SystemPolicySettings {
  timezone: string;
  halfDayThreshold: number;
  fullDayThreshold: number;
  allowGalleryUpload: boolean;
  offlineAttendancePolicy: 'PENDING_VERIFICATION' | 'BLOCK_OFFLINE';
  policyVersion: string;
  competitorsList: string[];
  allowManualCompetitor: boolean;
  allowNoNotesShortcut: boolean;
}

export interface AttendanceEvaluation {
  workDate: string;
  nowTimeStr: string;
  checkInOpenTime: string;
  shiftStartTime: string;
  graceMinutes: number;
  lastAllowedTime: string;
  checkOutAvailableTime: string;
  checkOutCloseTime: string;
  windowState:
    | 'NOT_OPEN'
    | 'OPEN_ON_TIME'
    | 'OPEN_LATE_GRACE'
    | 'MISSED_GRACE'
    | 'CHECKED_IN'
    | 'READY_CHECKOUT'
    | 'CHECKOUT_CLOSED'
    | 'CHECKED_OUT'
    | 'ABSENT'
    | 'EXCUSED';
  canCheckIn: boolean;
  canCheckOut: boolean;
  checkInBlockedReason: string | null;
  checkOutBlockedReason: string | null;
  lateAbsenceLiteralMessage: string | null;
  expectedResult: AttendanceResult;
  // Exclusive daily task mode (chosen after check-in; editable only while 0 outlets scanned)
  dailyTaskMode: 'INITIAL' | 'RESCAN' | null;
  canChangeDailyTaskMode: boolean;
  activeTaskTarget: number;
  activeTaskCount: number;
  // Separate primary daily targets (Initial Scan vs Rescan — NOT merged)
  target: number; // Alias for initialTarget (backward-compatible)
  initialTarget: number;
  initialCount: number;
  initialPercentage: number;
  initialRemaining: number;
  rescanTarget: number;
  rescanCount: number;
  rescanPercentage: number;
  rescanRemaining: number;
  totalAchievement: number;
  percentage: number;
  remainingToTarget: number;
}

export interface OfflineOutboxItem {
  id: string; // UUID
  idempotencyKey: string;
  type: 'INITIAL_SCAN' | 'RESCAN' | 'CHECK_IN' | 'CHECK_OUT';
  createdAtDevice: string;
  payload: Record<string, unknown>;
  status: 'PENDING' | 'SYNCING' | 'SYNCED' | 'FAILED' | 'NEEDS_REVIEW';
  attempts: number;
  lastError: string | null;
  summaryLabel: string;
}

export interface ReportSummary {
  reportType: string;
  dateFrom: string;
  dateTo: string;
  generatedAt: string;
  promoterName?: string;
  filtersApplied: Record<string, string | number | null | undefined>;
  uniqueOutletsCount: number;
  initialScansCount: number;
  rescanVisitsCount: number;
  totalVisitsCount: number;
  delegatedVisitsCount: number;
  availableUniqueOutlets: number;
  unavailableUniqueOutlets: number;
  sizeSmallCount: number;
  sizeMediumCount: number;
  sizeLargeCount: number;
  companyDistributorCount: number;
  otherSourceCount: number;
  topCompetitors?: Array<{ name: string; count: number }>;
  executiveSummary?: string;
  recommendations?: string[];
  byArea: Array<{ area: string; visits: number; uniqueOutlets: number }>;
  byPromoter: Array<{
    promoterId: number;
    promoterName: string;
    initialCount: number;
    rescanCount: number;
    totalVisits: number;
    uniqueOutlets: number;
  }>;
  records: Array<{
    id: number;
    visitCode: string;
    scanType: ScanType;
    workDate: string;
    visitedAt: string;
    outletCode: string;
    outletName: string;
    ownerName: string;
    ownerPhone: string;
    availabilityStatus: AvailabilityStatus;
    productSizes: string[];
    availabilitySource: string | null;
    competitorName: string;
    distributorName: string;
    supervisorName: string;
    areaText: string;
    googleMapsUrl?: string | null;
    latitude?: string | null;
    longitude?: string | null;
    note: string;
    performedByName: string;
    originalOwnerName: string;
    isDelegated: boolean;
    delegationCode: string | null;
    approvalStatus: string;
    photoId: number | null;
  }>;
  copyText: string;
}
