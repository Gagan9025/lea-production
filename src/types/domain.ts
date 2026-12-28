export type RoleCode = 'ADMIN' | 'INCHARGE' | 'SUPERIOR';

export type AccessLevel = 'VIEW_ONLY' | 'VIEW_EDIT';

export type AllocationMode = 'WHOLE_BALANCED' | 'DECIMAL';

export type ProductionStatus =
  | 'NOT_SUBMITTED'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'RESUBMITTED';

export type ApprovalAction =
  | 'SUBMITTED'
  | 'RESUBMITTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'AUTHORIZED_CORRECTION';

export interface Role {
  id: string;
  code: RoleCode;
  name: string;
  description: string;
}

export interface Permission {
  id: string;
  code: string;
  name: string;
  category: string;
}

export interface Zone {
  id: string;
  zoneCode: string;
  name: string;
  description: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface User {
  id: string;
  userCode: string;
  fullName: string;
  email: string;
  /** Stored only in local demo adapter; Firebase Auth replaces this completely */
  password?: string;
  roleCode: RoleCode;
  accessLevel: AccessLevel;
  canApprove: boolean;
  isActive: boolean;
  mustChangePassword: boolean;
  tempPasswordLabel?: string;
  assignedLineIds: string[];
  /** Used for Zone-wise In-charges (INCHARGE) to group their lines */
  assignedZoneIds?: string[];
  lastLoginAt?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProductionLine {
  id: string;
  lineCode: string;
  name: string;
  zoneId?: string;
  department: string;
  description: string;
  capacityPerHour: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ShiftHourSlot {
  hourNo: number;
  label: string;
  startTime: string; // HH:mm (24h)
  endTime: string;   // HH:mm (24h)
}

export interface Shift {
  id: string;
  shiftCode: string;
  name: string;
  startTime: string;
  endTime: string;
  breakLabel: string;
  breakStart: string;
  breakEnd: string;
  totalHours: number;
  hourSlots: ShiftHourSlot[];
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DailyTarget {
  id: string;
  productionDate: string; // YYYY-MM-DD
  lineId: string;
  shiftId: string;
  dailyTarget: number;
  totalHours: number;
  /** Optional line-wise overtime hours (e.g. 0, 1, 2, 3) after regular end time */
  otHours?: number;
  /** Optional line-wise overtime target units distributed across OT1, OT2, ... */
  otTarget?: number;
  allocationMode: AllocationMode;
  notes: string;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface HourlyTarget {
  id: string;
  dailyTargetId: string;
  productionDate: string;
  lineId: string;
  shiftId: string;
  hourNo: number;
  hourLabel: string;
  startTime: string;
  endTime: string;
  targetQty: number;
  cumulativeTarget: number;
  isOvertime?: boolean;
}

export interface ShortageReason {
  id: string;
  code: string;
  name: string;
  description: string;
  isActive: boolean;
  sortOrder: number;
}

export interface HourlyProduction {
  id: string;
  submissionId: string;
  hourlyTargetId: string;
  productionDate: string;
  lineId: string;
  shiftId: string;
  hourNo: number;
  hourLabel: string;
  targetQty: number;
  actualQty: number;
  shortageQty: number;
  excessQty: number;
  achievementPct: number;
  shortageReasonId: string | null;
  shortageRemarks: string;
  status: Exclude<ProductionStatus, 'NOT_SUBMITTED'>;
  revisionNumber: number;
  isLocked: boolean;
  lineSuperiorId: string;
  submittedAt: string;
  approvedBy: string | null;
  approvedAt: string | null;
  rejectionReason: string;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProductionApproval {
  id: string;
  hourlyProductionId: string;
  submissionId: string;
  revisionNumber: number;
  action: ApprovalAction;
  actorId: string;
  actorCode: string;
  actorName: string;
  actorRole: RoleCode;
  previousStatus: ProductionStatus | null;
  newStatus: ProductionStatus;
  remarks: string;
  createdAt: string;
}

export interface ProductionRevision {
  id: string;
  hourlyProductionId: string;
  submissionId: string;
  revisionNumber: number;
  action: ApprovalAction;
  targetQty: number;
  previousActualQty: number | null;
  newActualQty: number;
  previousShortageReasonId: string | null;
  newShortageReasonId: string | null;
  previousRemarks: string;
  newRemarks: string;
  previousStatus: ProductionStatus | null;
  newStatus: ProductionStatus;
  reasonForChange: string;
  changedBy: string;
  changedByName: string;
  changedAt: string;
}

export interface AuditLog {
  id: string;
  actorId: string | null;
  actorCode: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  lineId: string | null;
  details: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'INFO' | 'SUBMITTED' | 'RESUBMITTED' | 'APPROVED' | 'REJECTED' | 'ALERT' | 'TARGET';
  entityType?: string;
  entityId?: string;
  lineId?: string | null;
  isRead: boolean;
  createdAt: string;
}

/** Combined view model for a single hourly slot (whether submitted or NOT_SUBMITTED) */
export interface HourlySlotRow {
  productionDate: string;
  lineId: string;
  lineName: string;
  lineCode: string;
  shiftId: string;
  shiftName: string;
  hourlyTargetId: string;
  hourNo: number;
  hourLabel: string;
  startTime: string;
  endTime: string;
  targetQty: number;
  cumulativeTarget: number;
  production: HourlyProduction | null;
  status: ProductionStatus;
  actualQty: number | null;
  shortageQty: number;
  excessQty: number;
  achievementPct: number | null;
  cumulativeActualApproved: number;
  cumulativeActualAllSubmitted: number;
  remainingDailyTargetApproved: number;
}

export interface DatabaseState {
  version: number;
  roles: Role[];
  permissions: Permission[];
  zones: Zone[];
  users: User[];
  productionLines: ProductionLine[];
  shifts: Shift[];
  dailyTargets: DailyTarget[];
  hourlyTargets: HourlyTarget[];
  shortageReasons: ShortageReason[];
  hourlyProduction: HourlyProduction[];
  productionApprovals: ProductionApproval[];
  productionRevisions: ProductionRevision[];
  auditLogs: AuditLog[];
  notifications: NotificationItem[];
  submissionCounter: number;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  description?: string;
}
