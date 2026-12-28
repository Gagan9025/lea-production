import type {
  AccessLevel,
  AllocationMode,
  AuditLog,
  DatabaseState,
  HourlyProduction,
  HourlySlotRow,
  NotificationItem,
  ProductionLine,
  ProductionStatus,
  RoleCode,
  Shift,
  ShiftHourSlot,
  User,
  Zone,
} from '@/types/domain';
import { buildEmptyDatabase, buildSeedDatabase } from './seedData';
import {
  buildOvertimeSlots,
  calculateHourlyTargets,
  calculateProductionMetrics,
  formatSubmissionId,
  generateTempPassword,
  getTodayISO,
  round3,
} from '@/lib/calculations';
import { firebaseEnabled } from '@/lib/firebase';
import {
  clearAndSeedFirestore,
  commitBatchOps,
  isFirestoreReady,
  startFirestoreSync,
  type BatchWriteOp,
} from './firestoreSync';

const SYNC_COLLECTION_MAP: Array<[keyof DatabaseState, string]> = [
  ['roles', 'roles'],
  ['permissions', 'permissions'],
  ['zones', 'zones'],
  ['users', 'users'],
  ['productionLines', 'production_lines'],
  ['shifts', 'shifts'],
  ['dailyTargets', 'daily_targets'],
  ['hourlyTargets', 'hourly_targets'],
  ['shortageReasons', 'shortage_reasons'],
  ['hourlyProduction', 'hourly_production'],
  ['productionApprovals', 'production_approvals'],
  ['productionRevisions', 'production_revisions'],
  ['auditLogs', 'audit_logs'],
  ['notifications', 'notifications'],
];

const STORAGE_KEY = 'prodtrack_industrial_db_v8';
const SESSION_KEY = 'prodtrack_industrial_session_v1';
const CHANNEL_NAME = 'prodtrack_industrial_realtime_v1';

type Listener = (event?: { type: string; payload?: any }) => void;

const listeners = new Set<Listener>();
let broadcastChannel: BroadcastChannel | null = null;

if (typeof window !== 'undefined') {
  try {
    if ('BroadcastChannel' in window) {
      broadcastChannel = new BroadcastChannel(CHANNEL_NAME);
      broadcastChannel.onmessage = (msg) => {
        memoryCache = null; // Force reload from localStorage
        listeners.forEach((fn) => fn(msg.data));
      };
    }
  } catch {
    broadcastChannel = null; // Restricted WebView fallback
  }
  // Fallback cross-tab listener
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) {
      memoryCache = null;
      listeners.forEach((fn) => fn({ type: 'storage.sync' }));
    }
  });
}

let memoryCache: DatabaseState | null = null;
let persistTimer: number | null = null;

function persistLocalSafe(state: DatabaseState, immediate = false): void {
  const write = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      // Never crash an installed PWA if storage quota is full or blocked
      console.warn('[LocalStorage persist skipped]', err);
    }
  };
  if (persistTimer !== null) {
    window.clearTimeout(persistTimer);
    persistTimer = null;
  }
  if (immediate || typeof window === 'undefined') {
    write();
  } else {
    persistTimer = window.setTimeout(write, 250);
  }
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function loadState(): DatabaseState {
  if (memoryCache) return memoryCache;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DatabaseState;
      if (parsed && parsed.version === 1 && Array.isArray(parsed.users)) {
        memoryCache = parsed;
        return parsed;
      }
    }
  } catch {
    // Fallback to seed on malformed storage
  }
  const seeded = buildSeedDatabase();
  saveState(seeded, { type: 'db.seeded' }, { skipRemoteSync: true });
  return seeded;
}

function computeFirestoreDiffOps(prev: DatabaseState | null, next: DatabaseState): BatchWriteOp[] {
  const ops: BatchWriteOp[] = [];
  for (const [stateKey, colName] of SYNC_COLLECTION_MAP) {
    const prevList = ((prev?.[stateKey] as Array<{ id: string }>) || []);
    const nextList = ((next[stateKey] as Array<{ id: string }>) || []);
    const prevMap = new Map<string, string>();
    for (const item of prevList) {
      prevMap.set(item.id, JSON.stringify(item));
    }
    for (const item of nextList) {
      const nextJson = JSON.stringify(item);
      if (prevMap.get(item.id) !== nextJson) {
        ops.push({ collectionName: colName, id: item.id, data: item });
      }
    }
  }
  if (!prev || prev.submissionCounter !== next.submissionCounter || prev.version !== next.version) {
    ops.push({
      collectionName: 'meta',
      id: 'config',
      data: {
        version: next.version,
        submissionCounter: next.submissionCounter,
        updatedAt: new Date().toISOString(),
      },
    });
  }
  return ops;
}

function saveState(
  next: DatabaseState,
  event: { type: string; payload?: any },
  options?: { skipRemoteSync?: boolean },
): void {
  const prev = memoryCache;
  memoryCache = next;
  // Debounce disk writes during rapid multi-collection Firestore startup bursts
  persistLocalSafe(next, event.type !== 'firebase.sync');
  listeners.forEach((fn) => fn(event));
  try {
    broadcastChannel?.postMessage(event);
  } catch {
    // Ignore BroadcastChannel errors in restricted WebViews
  }

  // Persist diff atomically to live Cloud Firestore ONLY after initial probe/seed completes
  if (firebaseEnabled && !options?.skipRemoteSync && isFirestoreReady()) {
    const ops = computeFirestoreDiffOps(prev, next);
    if (ops.length > 0) {
      void commitBatchOps(ops).catch((err) => {
        console.warn('[Firestore sync error]', err);
      });
    }
  }
}

export function initRealtimeBackend(forceRetry = false): void {
  if (!firebaseEnabled) return;
  void startFirestoreSync({
    forceRetry,
    getInitialSeed: () => loadState(),
    onCollectionUpdate: (key, items, meta) => {
      const current = { ...loadState() } as DatabaseState;
      let sorted = items;
      if (key === 'auditLogs' || key === 'notifications') {
        sorted = [...(items as any[])].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        ) as any;
      } else if (key === 'productionLines') {
        sorted = [...(items as any[])].sort((a, b) =>
          String(a.lineCode).localeCompare(String(b.lineCode)),
        ) as any;
      } else if (key === 'zones') {
        sorted = [...(items as any[])].sort((a, b) =>
          String(a.zoneCode).localeCompare(String(b.zoneCode)),
        ) as any;
      } else if (key === 'users') {
        sorted = [...(items as any[])].sort((a, b) =>
          String(a.userCode).localeCompare(String(b.userCode)),
        ) as any;
      }
      (current as any)[key] = sorted;
      saveState(
        current,
        {
          type: 'firebase.sync',
          payload: {
            key,
            isRemoteLiveChange: Boolean(meta?.isRemoteLiveChange),
            changedCount: meta?.changedCount ?? 0,
            changedSample: meta?.changedSample,
          },
        },
        { skipRemoteSync: true },
      );
    },
    onMetaUpdate: (meta) => {
      const current = { ...loadState() };
      let changed = false;
      if (typeof meta.submissionCounter === 'number' && meta.submissionCounter > current.submissionCounter) {
        current.submissionCounter = meta.submissionCounter;
        changed = true;
      }
      if (typeof meta.version === 'number' && meta.version !== current.version) {
        current.version = meta.version;
        changed = true;
      }
      if (changed) {
        saveState(current, { type: 'firebase.sync', payload: { key: 'meta' } }, { skipRemoteSync: true });
      }
    },
  });
}

function cloneState(): DatabaseState {
  return JSON.parse(JSON.stringify(loadState())) as DatabaseState;
}

function appendAudit(
  db: DatabaseState,
  actor: User | null,
  action: string,
  entityType: string,
  entityId: string,
  lineId: string | null,
  details: string,
): void {
  const entry: AuditLog = {
    id: uid('aud'),
    actorId: actor?.id ?? null,
    actorCode: actor?.userCode ?? 'ANONYMOUS',
    actorName: actor?.fullName ?? 'System / Anonymous',
    actorRole: actor?.roleCode ?? 'SYSTEM',
    action,
    entityType,
    entityId,
    lineId,
    details,
    createdAt: new Date().toISOString(),
  };
  db.auditLogs.unshift(entry);
}

function notifyUsers(
  db: DatabaseState,
  userIds: string[],
  title: string,
  message: string,
  type: NotificationItem['type'],
  entityType?: string,
  entityId?: string,
  lineId?: string | null,
): void {
  const uniqueIds = Array.from(new Set(userIds));
  const now = new Date().toISOString();
  for (const userId of uniqueIds) {
    db.notifications.unshift({
      id: uid('notif'),
      userId,
      title,
      message,
      type,
      entityType,
      entityId,
      lineId: lineId ?? null,
      isRead: false,
      createdAt: now,
    });
  }
}

export function canAccessLine(user: User, lineId: string): boolean {
  if (user.roleCode === 'ADMIN') return true;
  return user.assignedLineIds.includes(lineId);
}

function assertAdmin(actor: User): void {
  if (actor.roleCode !== 'ADMIN') {
    throw new Error('Unauthorized: Only Main Admin can perform this action.');
  }
}

function assertLineAccess(actor: User, lineId: string): void {
  if (!canAccessLine(actor, lineId)) {
    throw new Error('Access Denied: You are not assigned to this production line.');
  }
}

function requireActiveActor(db: DatabaseState, actorId: string): User {
  const actor = db.users.find((u) => u.id === actorId);
  if (!actor) throw new Error('Session expired. Please sign in again.');
  if (!actor.isActive) throw new Error('Account has been deactivated by Admin.');
  return actor;
}

export function subscribeRealtime(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function getDbSnapshot(): DatabaseState {
  return loadState();
}

export function resetDemoDatabase(): void {
  const empty = buildEmptyDatabase();
  saveState(empty, { type: 'db.reset' }, { skipRemoteSync: true });
  if (firebaseEnabled) {
    void clearAndSeedFirestore(empty).catch((err) => {
      console.warn('[Firestore clear error]', err);
    });
  }
}

export function loadDemoDatabase(): void {
  const seeded = buildSeedDatabase();
  saveState(seeded, { type: 'db.demoLoaded' }, { skipRemoteSync: true });
  if (firebaseEnabled) {
    void clearAndSeedFirestore(seeded).catch((err) => {
      console.warn('[Firestore demo seed error]', err);
    });
  }
}

// =========================================================================
// AUTHENTICATION
// =========================================================================

// Use sessionStorage so opening the app fresh / a second time on mobile always
// shows the Login Page with ALL IDs visible, while keeping refresh logged in.
function getSessionStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) return window.sessionStorage;
  } catch {
    // Restricted WebView
  }
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    // Storage disabled
  }
  return null;
}

export function getCurrentSessionUser(): User | null {
  try {
    const ss = getSessionStorage();
    const userId = ss?.getItem(SESSION_KEY);
    if (!userId) return null;
    const user = loadState().users.find((u) => u.id === userId && u.isActive);
    return user ? { ...user } : null;
  } catch {
    return null;
  }
}

export function signIn(identifier: string, password: string): User {
  const db = cloneState();
  const normalized = identifier.trim().toLowerCase();
  const user = db.users.find(
    (u) => u.userCode.toLowerCase() === normalized || u.email.toLowerCase() === normalized,
  );

  if (!user) {
    appendAudit(db, null, 'LOGIN_FAILED', 'AUTH', identifier.trim(), null, 'Unknown user ID or email.');
    saveState(db, { type: 'audit.updated' });
    throw new Error('Invalid User ID / Email or password.');
  }
  if (!user.isActive) {
    appendAudit(db, user, 'LOGIN_BLOCKED', 'AUTH', user.userCode, null, 'Attempted sign-in on deactivated account.');
    saveState(db, { type: 'audit.updated' });
    throw new Error('This account is deactivated. Contact Main Admin.');
  }
  if (user.password !== password) {
    appendAudit(db, user, 'LOGIN_FAILED', 'AUTH', user.userCode, null, 'Incorrect password provided.');
    saveState(db, { type: 'audit.updated' });
    throw new Error('Invalid User ID / Email or password.');
  }

  user.lastLoginAt = new Date().toISOString();
  try {
    getSessionStorage()?.setItem(SESSION_KEY, user.id);
  } catch {
    // Keep in-memory session active even if storage is blocked
  }
  appendAudit(db, user, 'LOGIN_SUCCESS', 'AUTH', user.userCode, null, `Signed in as ${user.roleCode}.`);
  saveState(db, { type: 'auth.signedIn', payload: { userId: user.id } });
  return { ...user };
}

export function signOut(actorId?: string): void {
  const db = cloneState();
  const actor = actorId ? db.users.find((u) => u.id === actorId) ?? null : null;
  if (actor) {
    appendAudit(db, actor, 'LOGOUT', 'AUTH', actor.userCode, null, 'User signed out.');
    saveState(db, { type: 'auth.signedOut' });
  }
  try {
    getSessionStorage()?.removeItem(SESSION_KEY);
  } catch {
    // Ignore storage removal errors
  }
  try {
    localStorage.removeItem(SESSION_KEY); // Also clean up any older persisted session
  } catch {
    // ignore
  }
}

export function changePassword(actorId: string, currentPassword: string, newPassword: string): User {
  if (newPassword.trim().length < 8) {
    throw new Error('New password must be at least 8 characters.');
  }
  const db = cloneState();
  const actor = requireActiveActor(db, actorId);
  if (actor.password !== currentPassword) {
    throw new Error('Current password is incorrect.');
  }
  actor.password = newPassword;
  actor.mustChangePassword = false;
  actor.tempPasswordLabel = undefined;
  actor.updatedAt = new Date().toISOString();
  appendAudit(db, actor, 'PASSWORD_CHANGED', 'USER', actor.userCode, null, 'User updated their account password.');
  saveState(db, { type: 'users.updated' });
  return { ...actor };
}

// =========================================================================
// ADMIN: USER MANAGEMENT
// =========================================================================

function syncInchargeLinesFromZones(db: DatabaseState): void {
  db.users
    .filter((u) => u.roleCode === 'INCHARGE' && u.assignedZoneIds && u.assignedZoneIds.length > 0)
    .forEach((u) => {
      const zoneSet = new Set(u.assignedZoneIds);
      u.assignedLineIds = db.productionLines
        .filter((l) => l.zoneId && zoneSet.has(l.zoneId))
        .map((l) => l.id);
    });
}

export interface CreateUserInput {
  userCode: string;
  fullName: string;
  email: string;
  roleCode: RoleCode;
  accessLevel: AccessLevel;
  canApprove: boolean;
  assignedLineIds: string[];
  assignedZoneIds?: string[];
  temporaryPassword?: string;
}

export function createUser(actorId: string, input: CreateUserInput): { user: User; tempPassword: string } {
  const db = cloneState();
  const actor = requireActiveActor(db, actorId);
  assertAdmin(actor);

  const code = input.userCode.trim().toUpperCase();
  const email = input.email.trim().toLowerCase();
  if (!code || !input.fullName.trim() || !email) {
    throw new Error('User ID, employee name, and email are required.');
  }
  if (db.users.some((u) => u.userCode.toLowerCase() === code.toLowerCase())) {
    throw new Error(`User ID "${code}" already exists.`);
  }
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    throw new Error(`Email "${email}" is already assigned to another account.`);
  }

  let resolvedZoneIds: string[] = [];
  let resolvedLineIds: string[] = input.assignedLineIds;

  if (input.roleCode === 'SUPERIOR') {
    if (input.assignedLineIds.length > 1) {
      throw new Error('Each Line Supervisor can be assigned to at most ONE specific production line.');
    }
    if (db.productionLines.length > 0 && input.assignedLineIds.length !== 1) {
      throw new Error('Each Line Supervisor must be assigned to exactly ONE specific production line.');
    }
  } else if (input.roleCode === 'INCHARGE') {
    resolvedZoneIds = input.assignedZoneIds || [];
    if (resolvedZoneIds.length > 0) {
      const zoneSet = new Set(resolvedZoneIds);
      resolvedLineIds = db.productionLines
        .filter((l) => l.zoneId && zoneSet.has(l.zoneId))
        .map((l) => l.id);
    }
    // Allow creating Zone In-charge first when no zones/lines exist yet (can assign later)
    if (resolvedZoneIds.length === 0 && input.assignedLineIds.length === 0 && db.zones.length > 0) {
      throw new Error('Please assign at least one Zone (or production line) for Zone In-charge.');
    }
  } else {
    resolvedZoneIds = db.zones.map((z) => z.id);
    resolvedLineIds = db.productionLines.map((l) => l.id);
  }

  const tempPassword = input.temporaryPassword?.trim() || generateTempPassword();
  const now = new Date().toISOString();
  const user: User = {
    id: uid('u'),
    userCode: code,
    fullName: input.fullName.trim(),
    email,
    password: tempPassword,
    roleCode: input.roleCode,
    accessLevel: input.roleCode === 'ADMIN' ? 'VIEW_EDIT' : input.accessLevel,
    canApprove: input.roleCode === 'SUPERIOR' ? false : input.canApprove,
    isActive: true,
    mustChangePassword: true,
    tempPasswordLabel: tempPassword,
    assignedZoneIds: input.roleCode === 'INCHARGE' ? resolvedZoneIds : undefined,
    assignedLineIds: resolvedLineIds,
    createdBy: actor.userCode,
    createdAt: now,
    updatedAt: now,
  };

  db.users.push(user);
  appendAudit(
    db,
    actor,
    'USER_CREATED',
    'USER',
    user.userCode,
    null,
    `Created ${user.roleCode} account (${user.accessLevel}, approve=${user.canApprove}) assigned to ${user.roleCode === 'INCHARGE' && resolvedZoneIds.length > 0
      ? `${resolvedZoneIds.length} zone(s) / ${user.assignedLineIds.length} line(s)`
      : `${user.assignedLineIds.length} line(s)`
    }.`,
  );
  saveState(db, { type: 'users.updated' });
  return { user: { ...user }, tempPassword };
}

export function updateUser(
  actorId: string,
  targetUserId: string,
  patch: Partial<Pick<User, 'fullName' | 'email' | 'roleCode' | 'accessLevel' | 'canApprove' | 'assignedLineIds' | 'assignedZoneIds'>>,
): User {
  const db = cloneState();
  const actor = requireActiveActor(db, actorId);
  assertAdmin(actor);
  const target = db.users.find((u) => u.id === targetUserId);
  if (!target) throw new Error('User not found.');

  const nextRole = patch.roleCode ?? target.roleCode;
  const nextZoneIds = patch.assignedZoneIds ?? target.assignedZoneIds ?? [];
  let nextLines = patch.assignedLineIds ?? target.assignedLineIds;

  if (nextRole === 'SUPERIOR') {
    if (nextLines.length > 1) {
      throw new Error('Each Line Supervisor can be assigned to at most ONE specific production line.');
    }
    if (db.productionLines.length > 0 && nextLines.length !== 1) {
      throw new Error('Each Line Supervisor must be assigned to exactly ONE specific production line.');
    }
  }
  if (nextRole === 'INCHARGE') {
    if (nextZoneIds.length > 0) {
      const zoneSet = new Set(nextZoneIds);
      nextLines = db.productionLines
        .filter((l) => l.zoneId && zoneSet.has(l.zoneId))
        .map((l) => l.id);
    } else if (nextLines.length === 0 && db.zones.length > 0) {
      throw new Error('Please assign at least one Zone (or production line) for Zone In-charge.');
    }
  }

  if (patch.email) {
    const email = patch.email.trim().toLowerCase();
    if (db.users.some((u) => u.id !== target.id && u.email.toLowerCase() === email)) {
      throw new Error(`Email "${email}" is already in use.`);
    }
    target.email = email;
  }
  if (patch.fullName !== undefined) target.fullName = patch.fullName.trim();
  if (patch.roleCode !== undefined) target.roleCode = patch.roleCode;
  if (patch.accessLevel !== undefined) target.accessLevel = target.roleCode === 'ADMIN' ? 'VIEW_EDIT' : patch.accessLevel;
  if (patch.canApprove !== undefined) target.canApprove = target.roleCode === 'SUPERIOR' ? false : patch.canApprove;
  target.assignedZoneIds = target.roleCode === 'INCHARGE' ? nextZoneIds : undefined;
  target.assignedLineIds =
    target.roleCode === 'ADMIN' ? db.productionLines.map((l) => l.id) : nextLines;
  target.updatedAt = new Date().toISOString();

  appendAudit(
    db,
    actor,
    'USER_UPDATED',
    'USER',
    target.userCode,
    null,
    `Updated permissions: role=${target.roleCode}, access=${target.accessLevel}, canApprove=${target.canApprove}, lines=${target.assignedLineIds.length}.`,
  );
  saveState(db, { type: 'users.updated' });
  return { ...target };
}

export function toggleUserActive(actorId: string, targetUserId: string): User {
  const db = cloneState();
  const actor = requireActiveActor(db, actorId);
  assertAdmin(actor);
  const target = db.users.find((u) => u.id === targetUserId);
  if (!target) throw new Error('User not found.');
  if (target.id === actor.id) throw new Error('Main Admin cannot deactivate their own account.');

  target.isActive = !target.isActive;
  target.updatedAt = new Date().toISOString();

  appendAudit(
    db,
    actor,
    target.isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
    'USER',
    target.userCode,
    null,
    `${target.fullName} account ${target.isActive ? 'activated' : 'deactivated'}.`,
  );
  saveState(db, { type: 'users.updated' });
  return { ...target };
}

export function resetUserPassword(actorId: string, targetUserId: string): { user: User; tempPassword: string } {
  const db = cloneState();
  const actor = requireActiveActor(db, actorId);
  assertAdmin(actor);
  const target = db.users.find((u) => u.id === targetUserId);
  if (!target) throw new Error('User not found.');

  const tempPassword = generateTempPassword();
  target.password = tempPassword;
  target.mustChangePassword = true;
  target.tempPasswordLabel = tempPassword;
  target.updatedAt = new Date().toISOString();

  appendAudit(db, actor, 'PASSWORD_RESET', 'USER', target.userCode, null, `Generated temporary password reset for ${target.fullName}.`);
  saveState(db, { type: 'users.updated' });
  return { user: { ...target }, tempPassword };
}

// =========================================================================
// ADMIN: PRODUCTION LINES
// =========================================================================

export function createZone(
  actorId: string,
  input: { zoneCode: string; name: string; description: string },
): Zone {
  const db = cloneState();
  const actor = requireActiveActor(db, actorId);
  assertAdmin(actor);
  const code = input.zoneCode.trim().toUpperCase();
  if (!code || !input.name.trim()) throw new Error('Zone code and name are required.');
  if (db.zones.some((z) => z.zoneCode.toUpperCase() === code)) {
    throw new Error(`Zone code "${code}" already exists.`);
  }
  const now = new Date().toISOString();
  const zone: Zone = {
    id: uid('zone'),
    zoneCode: code,
    name: input.name.trim(),
    description: input.description.trim(),
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };
  db.zones.push(zone);
  appendAudit(db, actor, 'ZONE_CREATED', 'ZONE', zone.zoneCode, null, `Created zone ${zone.name}.`);
  saveState(db, { type: 'zones.updated' });
  return zone;
}

export function createProductionLine(
  actorId: string,
  input: { lineCode: string; name: string; zoneId?: string; department: string; description: string; capacityPerHour: number },
): ProductionLine {
  const db = cloneState();
  const actor = requireActiveActor(db, actorId);
  assertAdmin(actor);

  const lineCode = input.lineCode.trim().toUpperCase();
  if (!lineCode || !input.name.trim()) throw new Error('Line code and name are required.');
  if (db.productionLines.some((l) => l.lineCode.toUpperCase() === lineCode)) {
    throw new Error(`Production line code "${lineCode}" already exists.`);
  }

  const now = new Date().toISOString();
  const line: ProductionLine = {
    id: uid('line'),
    lineCode,
    name: input.name.trim(),
    zoneId: input.zoneId || db.zones[0]?.id,
    department: input.department.trim() || 'Production',
    description: input.description.trim(),
    capacityPerHour: Math.max(1, Number(input.capacityPerHour) || 80),
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };
  db.productionLines.push(line);

  // Auto-grant Main Admin accounts visibility & sync Zone In-charges
  db.users
    .filter((u) => u.roleCode === 'ADMIN')
    .forEach((u) => {
      if (!u.assignedLineIds.includes(line.id)) u.assignedLineIds.push(line.id);
    });
  syncInchargeLinesFromZones(db);

  appendAudit(db, actor, 'LINE_CREATED', 'PRODUCTION_LINE', line.lineCode, line.id, `Created production line ${line.name} (${line.department}).`);
  saveState(db, { type: 'lines.updated' });
  return line;
}

export function updateProductionLine(
  actorId: string,
  lineId: string,
  patch: Partial<Pick<ProductionLine, 'name' | 'zoneId' | 'department' | 'description' | 'capacityPerHour' | 'isActive'>>,
): ProductionLine {
  const db = cloneState();
  const actor = requireActiveActor(db, actorId);
  assertAdmin(actor);
  const line = db.productionLines.find((l) => l.id === lineId);
  if (!line) throw new Error('Production line not found.');

  if (patch.name !== undefined) line.name = patch.name.trim();
  if (patch.zoneId !== undefined) line.zoneId = patch.zoneId;
  if (patch.department !== undefined) line.department = patch.department.trim();
  if (patch.description !== undefined) line.description = patch.description.trim();
  if (patch.capacityPerHour !== undefined) line.capacityPerHour = Math.max(1, Number(patch.capacityPerHour) || 1);
  if (patch.isActive !== undefined) line.isActive = patch.isActive;
  line.updatedAt = new Date().toISOString();

  syncInchargeLinesFromZones(db);
  appendAudit(db, actor, 'LINE_UPDATED', 'PRODUCTION_LINE', line.lineCode, line.id, `Updated line ${line.name} (zone=${line.zoneId || 'none'}, active=${line.isActive}).`);
  saveState(db, { type: 'lines.updated' });
  return line;
}

// =========================================================================
// ADMIN: SHIFTS & WORKING HOURS
// =========================================================================

export function saveShift(
  actorId: string,
  input: {
    id?: string;
    shiftCode: string;
    name: string;
    startTime: string;
    endTime: string;
    breakLabel: string;
    breakStart: string;
    breakEnd: string;
    hourSlots: ShiftHourSlot[];
    isDefault?: boolean;
    isActive?: boolean;
  },
): Shift {
  const db = cloneState();
  const actor = requireActiveActor(db, actorId);
  assertAdmin(actor);

  if (!input.name.trim() || !input.shiftCode.trim()) throw new Error('Shift code and name are required.');
  if (!input.hourSlots.length) throw new Error('Shift must have at least one production hour slot.');

  const now = new Date().toISOString();
  const orderedSlots = [...input.hourSlots]
    .sort((a, b) => a.hourNo - b.hourNo)
    .map((s, idx) => ({ ...s, hourNo: idx + 1, label: s.label.trim() || `H${idx + 1}` }));

  if (input.isDefault) {
    db.shifts.forEach((s) => {
      s.isDefault = false;
    });
  }

  let shift: Shift;
  if (input.id) {
    const existing = db.shifts.find((s) => s.id === input.id);
    if (!existing) throw new Error('Shift not found.');
    existing.shiftCode = input.shiftCode.trim().toUpperCase();
    existing.name = input.name.trim();
    existing.startTime = input.startTime;
    existing.endTime = input.endTime;
    existing.breakLabel = input.breakLabel.trim() || 'Lunch Break';
    existing.breakStart = input.breakStart;
    existing.breakEnd = input.breakEnd;
    existing.hourSlots = orderedSlots;
    existing.totalHours = orderedSlots.length;
    existing.isDefault = input.isDefault ?? existing.isDefault;
    existing.isActive = input.isActive ?? existing.isActive;
    existing.updatedAt = now;
    shift = existing;
    appendAudit(db, actor, 'SHIFT_UPDATED', 'SHIFT', shift.shiftCode, null, `Updated shift ${shift.name} (${shift.totalHours} production hours).`);
  } else {
    const code = input.shiftCode.trim().toUpperCase();
    if (db.shifts.some((s) => s.shiftCode.toUpperCase() === code)) {
      throw new Error(`Shift code "${code}" already exists.`);
    }
    shift = {
      id: uid('shift'),
      shiftCode: code,
      name: input.name.trim(),
      startTime: input.startTime,
      endTime: input.endTime,
      breakLabel: input.breakLabel.trim() || 'Lunch Break',
      breakStart: input.breakStart,
      breakEnd: input.breakEnd,
      totalHours: orderedSlots.length,
      hourSlots: orderedSlots,
      isDefault: Boolean(input.isDefault),
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    db.shifts.push(shift);
    appendAudit(db, actor, 'SHIFT_CREATED', 'SHIFT', shift.shiftCode, null, `Created shift ${shift.name} (${shift.totalHours} production hours).`);
  }

  saveState(db, { type: 'shifts.updated' });
  return shift;
}

// =========================================================================
// ADMIN: DAILY & HOURLY TARGET CONFIGURATION
// =========================================================================

export function upsertDailyTarget(
  actorId: string,
  input: {
    productionDate: string;
    lineId: string;
    shiftId: string;
    dailyTarget: number;
    allocationMode: AllocationMode;
    otHours?: number;
    otTarget?: number;
    notes?: string;
  },
): void {
  const db = cloneState();
  const actor = requireActiveActor(db, actorId);
  assertAdmin(actor);

  const line = db.productionLines.find((l) => l.id === input.lineId);
  const shift = db.shifts.find((s) => s.id === input.shiftId);
  if (!line || !shift) throw new Error('Invalid production line or shift.');
  const dailyTargetVal = Number(input.dailyTarget);
  if (!Number.isFinite(dailyTargetVal) || dailyTargetVal < 0) {
    throw new Error('Daily target must be a valid non-negative number.');
  }

  const otHoursVal = Math.max(0, Math.min(8, Math.floor(Number(input.otHours) || 0)));
  const otTargetVal = otHoursVal > 0 ? Math.max(0, Number(input.otTarget) || 0) : 0;

  const now = new Date().toISOString();
  const existing = db.dailyTargets.find(
    (dt) =>
      dt.productionDate === input.productionDate &&
      dt.lineId === input.lineId &&
      dt.shiftId === input.shiftId,
  );

  const regularComputed = calculateHourlyTargets(
    dailyTargetVal,
    shift.hourSlots,
    input.allocationMode,
  );
  const regularCumEnd =
    regularComputed[regularComputed.length - 1]?.cumulativeTarget ?? 0;

  const otSlots = buildOvertimeSlots(shift.endTime, shift.hourSlots.length, otHoursVal);
  const otComputed =
    otSlots.length > 0
      ? calculateHourlyTargets(otTargetVal, otSlots, input.allocationMode).map((slot) => ({
        ...slot,
        cumulativeTarget: round3(regularCumEnd + slot.cumulativeTarget),
        isOvertime: true,
      }))
      : [];

  const computed = [...regularComputed, ...otComputed];
  const totalHoursCombined = shift.hourSlots.length + otSlots.length;

  let dtId: string;
  if (existing) {
    existing.dailyTarget = dailyTargetVal;
    existing.totalHours = totalHoursCombined;
    existing.otHours = otHoursVal;
    existing.otTarget = otTargetVal;
    existing.allocationMode = input.allocationMode;
    existing.notes = input.notes ?? existing.notes;
    existing.updatedBy = actor.id;
    existing.updatedAt = now;
    dtId = existing.id;
  } else {
    dtId = `dt-${input.productionDate}-${input.lineId}-${input.shiftId}`;
    db.dailyTargets.push({
      id: dtId,
      productionDate: input.productionDate,
      lineId: input.lineId,
      shiftId: input.shiftId,
      dailyTarget: dailyTargetVal,
      totalHours: totalHoursCombined,
      otHours: otHoursVal,
      otTarget: otTargetVal,
      allocationMode: input.allocationMode,
      notes: input.notes || '',
      createdBy: actor.id,
      updatedBy: actor.id,
      createdAt: now,
      updatedAt: now,
    });
  }

  // Update or insert hourly targets (Regular + OT)
  for (const ch of computed) {
    const existingHt = db.hourlyTargets.find(
      (ht) =>
        ht.productionDate === input.productionDate &&
        ht.lineId === input.lineId &&
        ht.shiftId === input.shiftId &&
        ht.hourNo === ch.hourNo,
    );
    if (existingHt) {
      existingHt.targetQty = ch.targetQty;
      existingHt.cumulativeTarget = ch.cumulativeTarget;
      existingHt.hourLabel = ch.label;
      existingHt.startTime = ch.startTime;
      existingHt.endTime = ch.endTime;
      existingHt.isOvertime = Boolean(ch.isOvertime);
    } else {
      db.hourlyTargets.push({
        id: `ht-${input.productionDate}-${input.lineId}-${input.shiftId}-h${ch.hourNo}`,
        dailyTargetId: dtId,
        productionDate: input.productionDate,
        lineId: input.lineId,
        shiftId: input.shiftId,
        hourNo: ch.hourNo,
        hourLabel: ch.label,
        startTime: ch.startTime,
        endTime: ch.endTime,
        targetQty: ch.targetQty,
        cumulativeTarget: ch.cumulativeTarget,
        isOvertime: Boolean(ch.isOvertime),
      });
    }
  }

  // Remove unsubmitted OT target slots above the new totalHoursCombined (keep submitted history intact)
  const submittedHours = new Set(
    db.hourlyProduction
      .filter(
        (hp) =>
          hp.productionDate === input.productionDate &&
          hp.lineId === input.lineId &&
          hp.shiftId === input.shiftId,
      )
      .map((hp) => hp.hourNo),
  );
  db.hourlyTargets = db.hourlyTargets.filter(
    (ht) =>
      !(
        ht.productionDate === input.productionDate &&
        ht.lineId === input.lineId &&
        ht.shiftId === input.shiftId &&
        ht.hourNo > totalHoursCombined &&
        !submittedHours.has(ht.hourNo)
      ),
  );

  const assignedUsers = db.users
    .filter((u) => u.isActive && u.roleCode === 'SUPERIOR' && u.assignedLineIds.includes(line.id))
    .map((u) => u.id);

  const otNote =
    otHoursVal > 0 ? ` + ${otHoursVal} OT hr(s) (${otTargetVal} OT units)` : '';

  notifyUsers(
    db,
    assignedUsers,
    `Target Updated — ${line.name}`,
    `${actor.fullName} set target for ${line.name} (${input.productionDate}): ${dailyTargetVal} regular${otNote}.`,
    'TARGET',
    'DAILY_TARGET',
    dtId,
    line.id,
  );

  appendAudit(
    db,
    actor,
    otHoursVal > 0 ? 'TARGET_AND_OT_CONFIGURED' : 'TARGET_CONFIGURED',
    'DAILY_TARGET',
    dtId,
    line.id,
    `${line.name} on ${input.productionDate}: daily=${dailyTargetVal}${otNote}, mode=${input.allocationMode}.`,
  );
  saveState(db, { type: 'target.updated', payload: { lineId: line.id, date: input.productionDate } });
}

// =========================================================================
// QUERY HELPERS (RBAC & LINE-SCOPED)
// =========================================================================

export function assignLineSupervisor(
  actorId: string,
  lineId: string,
  supervisorUserId: string,
): void {
  const db = cloneState();
  const actor = requireActiveActor(db, actorId);
  assertAdmin(actor);

  const line = db.productionLines.find((l) => l.id === lineId);
  if (!line) throw new Error('Production line not found.');
  const supervisor = db.users.find((u) => u.id === supervisorUserId);
  if (!supervisor) throw new Error('Selected user not found.');
  if (supervisor.roleCode !== 'SUPERIOR') {
    throw new Error('Only a Line Supervisor account can be assigned as a line supervisor.');
  }

  supervisor.assignedLineIds = [line.id];
  supervisor.updatedAt = new Date().toISOString();

  appendAudit(
    db,
    actor,
    'LINE_SUPERVISOR_ASSIGNED',
    'PRODUCTION_LINE',
    line.lineCode,
    line.id,
    `Assigned ${supervisor.fullName} (${supervisor.userCode}) exclusively to ${line.name}.`,
  );
  saveState(db, { type: 'users.updated', payload: { lineId: line.id } });
}

export function getAccessibleLines(user: User, db = loadState()): ProductionLine[] {
  if (user.roleCode === 'ADMIN') return db.productionLines;
  if (user.roleCode === 'SUPERIOR') {
    const specificLineId = user.assignedLineIds[0];
    return specificLineId ? db.productionLines.filter((l) => l.id === specificLineId) : [];
  }
  if (user.roleCode === 'INCHARGE' && user.assignedZoneIds && user.assignedZoneIds.length > 0) {
    const zoneSet = new Set(user.assignedZoneIds);
    return db.productionLines.filter(
      (l) => (l.zoneId && zoneSet.has(l.zoneId)) || user.assignedLineIds.includes(l.id),
    );
  }
  return db.productionLines.filter((l) => user.assignedLineIds.includes(l.id));
}

export function getHourlySlots(
  user: User,
  productionDate: string,
  lineId: string,
  shiftId: string,
): HourlySlotRow[] {
  assertLineAccess(user, lineId);
  const db = loadState();
  const line = db.productionLines.find((l) => l.id === lineId);
  const shift = db.shifts.find((s) => s.id === shiftId);
  if (!line || !shift) return [];

  const targets = db.hourlyTargets
    .filter((ht) => ht.productionDate === productionDate && ht.lineId === lineId && ht.shiftId === shiftId)
    .sort((a, b) => a.hourNo - b.hourNo);

  const prodByHour = new Map<number, HourlyProduction>();
  db.hourlyProduction
    .filter((hp) => hp.productionDate === productionDate && hp.lineId === lineId && hp.shiftId === shiftId)
    .forEach((hp) => prodByHour.set(hp.hourNo, hp));

  const dailyTargetTotal = targets.reduce((sum, t) => sum + t.targetQty, 0);
  let cumApproved = 0;
  let cumAllSubmitted = 0;

  return targets.map((ht) => {
    const prod = prodByHour.get(ht.hourNo) ?? null;
    const status: ProductionStatus = prod ? prod.status : 'NOT_SUBMITTED';

    if (prod) {
      if (prod.status === 'APPROVED') cumApproved = round3(cumApproved + prod.actualQty);
      if (prod.status !== 'REJECTED') cumAllSubmitted = round3(cumAllSubmitted + prod.actualQty);
    }

    return {
      productionDate,
      lineId: line.id,
      lineName: line.name,
      lineCode: line.lineCode,
      shiftId: shift.id,
      shiftName: shift.name,
      hourlyTargetId: ht.id,
      hourNo: ht.hourNo,
      hourLabel: ht.hourLabel,
      startTime: ht.startTime,
      endTime: ht.endTime,
      targetQty: ht.targetQty,
      cumulativeTarget: ht.cumulativeTarget,
      production: prod,
      status,
      actualQty: prod ? prod.actualQty : null,
      shortageQty: prod ? prod.shortageQty : 0,
      excessQty: prod ? prod.excessQty : 0,
      achievementPct: prod ? prod.achievementPct : null,
      cumulativeActualApproved: cumApproved,
      cumulativeActualAllSubmitted: cumAllSubmitted,
      remainingDailyTargetApproved: round3(Math.max(0, dailyTargetTotal - cumApproved)),
    };
  });
}

// =========================================================================
// LINE SUPERIOR: SUBMIT & RESUBMIT PRODUCTION (WITH STRICT VALIDATION)
// =========================================================================

export interface SubmitProductionInput {
  productionDate: string;
  lineId: string;
  shiftId: string;
  hourNo: number;
  actualQty: number;
  shortageReasonId: string | null;
  shortageRemarks: string;
}

export function submitHourlyProduction(actorId: string, input: SubmitProductionInput): HourlyProduction {
  const db = cloneState();
  const actor = requireActiveActor(db, actorId);

  if (actor.accessLevel !== 'VIEW_EDIT') {
    throw new Error('Permission Denied: Your account has View Only access and cannot submit production.');
  }
  assertLineAccess(actor, input.lineId);

  const line = db.productionLines.find((l) => l.id === input.lineId);
  if (!line) throw new Error('Production line not found.');

  const ht = db.hourlyTargets.find(
    (t) =>
      t.productionDate === input.productionDate &&
      t.lineId === input.lineId &&
      t.shiftId === input.shiftId &&
      t.hourNo === input.hourNo,
  );
  if (!ht) {
    throw new Error('No hourly target is configured for this line, date, and shift. Contact Main Admin.');
  }

  const actualQty = Number(input.actualQty);
  if (!Number.isFinite(actualQty) || actualQty < 0) {
    throw new Error('Actual production must be a valid number greater than or equal to 0.');
  }

  const metrics = calculateProductionMetrics(ht.targetQty, actualQty);
  const remarks = (input.shortageRemarks || '').trim();

  // EXACT MANDATORY VALIDATION RULES
  if (metrics.shortageRequired) {
    if (!input.shortageReasonId) {
      throw new Error(
        `Shortage reason is compulsory when actual production (${actualQty}) is below target (${ht.targetQty}).`,
      );
    }
    const reasonExists = db.shortageReasons.some((r) => r.id === input.shortageReasonId && r.isActive);
    if (!reasonExists) {
      throw new Error('Please select a valid active shortage reason.');
    }
    if (remarks.length < 5) {
      throw new Error(
        'Detailed remarks (minimum 5 characters) are compulsory whenever production is below target or zero.',
      );
    }
  }

  const now = new Date().toISOString();
  const needsApproval = metrics.shortageRequired; // Only drops below target require approval for reason
  const existing = db.hourlyProduction.find(
    (hp) =>
      hp.productionDate === input.productionDate &&
      hp.lineId === input.lineId &&
      hp.shiftId === input.shiftId &&
      hp.hourNo === input.hourNo,
  );

  let record: HourlyProduction;
  let isResubmit = false;

  if (existing) {
    if (existing.isLocked || existing.status === 'APPROVED') {
      throw new Error(
        `Submission ${existing.submissionId} is APPROVED and locked against ordinary editing. Contact Main Admin for an authorized correction.`,
      );
    }
    isResubmit = existing.status === 'REJECTED';
    const prevActual = existing.actualQty;
    const prevReason = existing.shortageReasonId;
    const prevRemarks = existing.shortageRemarks;
    const prevStatus = existing.status;

    const nextStatus: HourlyProduction['status'] = !needsApproval
      ? 'APPROVED'
      : isResubmit
        ? 'RESUBMITTED'
        : 'PENDING_APPROVAL';

    existing.targetQty = metrics.targetQty;
    existing.actualQty = metrics.actualQty;
    existing.shortageQty = metrics.shortageQty;
    existing.excessQty = metrics.excessQty;
    existing.achievementPct = metrics.achievementPct;
    existing.shortageReasonId = needsApproval ? input.shortageReasonId : null;
    existing.shortageRemarks = needsApproval ? remarks : '';
    existing.status = nextStatus;
    existing.isLocked = !needsApproval;
    existing.approvedBy = !needsApproval ? actor.id : null;
    existing.approvedAt = !needsApproval ? now : null;
    existing.revisionNumber += 1;
    existing.submittedAt = now;
    existing.updatedBy = actor.id;
    existing.updatedAt = now;
    if (isResubmit || !needsApproval) {
      existing.rejectionReason = '';
    }
    record = existing;

    db.productionRevisions.push({
      id: uid('pr'),
      hourlyProductionId: record.id,
      submissionId: record.submissionId,
      revisionNumber: record.revisionNumber,
      action: !needsApproval ? 'APPROVED' : isResubmit ? 'RESUBMITTED' : 'SUBMITTED',
      targetQty: record.targetQty,
      previousActualQty: prevActual,
      newActualQty: record.actualQty,
      previousShortageReasonId: prevReason,
      newShortageReasonId: record.shortageReasonId,
      previousRemarks: prevRemarks,
      newRemarks: record.shortageRemarks,
      previousStatus: prevStatus,
      newStatus: record.status,
      reasonForChange: !needsApproval
        ? 'Target met/exceeded — auto-approved without approval queue'
        : isResubmit
          ? 'Corrected drop reason and resubmitted after rejection'
          : 'Updated pending drop submission',
      changedBy: actor.id,
      changedByName: actor.fullName,
      changedAt: now,
    });

    db.productionApprovals.push({
      id: uid('pa'),
      hourlyProductionId: record.id,
      submissionId: record.submissionId,
      revisionNumber: record.revisionNumber,
      action: !needsApproval ? 'APPROVED' : isResubmit ? 'RESUBMITTED' : 'SUBMITTED',
      actorId: actor.id,
      actorCode: actor.userCode,
      actorName: actor.fullName,
      actorRole: actor.roleCode,
      previousStatus: prevStatus,
      newStatus: record.status,
      remarks: !needsApproval
        ? 'Target reached — no reason or approval required.'
        : remarks,
      createdAt: now,
    });
  } else {
    const seq = db.submissionCounter++;
    const submissionId = formatSubmissionId(input.productionDate, line.lineCode, input.hourNo, seq);
    const initialStatus: HourlyProduction['status'] = !needsApproval ? 'APPROVED' : 'PENDING_APPROVAL';
    record = {
      id: uid('hp'),
      submissionId,
      hourlyTargetId: ht.id,
      productionDate: input.productionDate,
      lineId: input.lineId,
      shiftId: input.shiftId,
      hourNo: input.hourNo,
      hourLabel: ht.hourLabel,
      targetQty: metrics.targetQty,
      actualQty: metrics.actualQty,
      shortageQty: metrics.shortageQty,
      excessQty: metrics.excessQty,
      achievementPct: metrics.achievementPct,
      shortageReasonId: needsApproval ? input.shortageReasonId : null,
      shortageRemarks: needsApproval ? remarks : '',
      status: initialStatus,
      revisionNumber: 1,
      isLocked: !needsApproval,
      lineSuperiorId: actor.id,
      submittedAt: now,
      approvedBy: !needsApproval ? actor.id : null,
      approvedAt: !needsApproval ? now : null,
      rejectionReason: '',
      createdBy: actor.id,
      updatedBy: actor.id,
      createdAt: now,
      updatedAt: now,
    };
    db.hourlyProduction.push(record);

    db.productionRevisions.push({
      id: uid('pr'),
      hourlyProductionId: record.id,
      submissionId: record.submissionId,
      revisionNumber: 1,
      action: !needsApproval ? 'APPROVED' : 'SUBMITTED',
      targetQty: record.targetQty,
      previousActualQty: null,
      newActualQty: record.actualQty,
      previousShortageReasonId: null,
      newShortageReasonId: record.shortageReasonId,
      previousRemarks: '',
      newRemarks: record.shortageRemarks,
      previousStatus: 'NOT_SUBMITTED',
      newStatus: initialStatus,
      reasonForChange: !needsApproval
        ? 'Target met/exceeded — auto-approved'
        : 'Initial hourly drop submission',
      changedBy: actor.id,
      changedByName: actor.fullName,
      changedAt: now,
    });

    db.productionApprovals.push({
      id: uid('pa'),
      hourlyProductionId: record.id,
      submissionId: record.submissionId,
      revisionNumber: 1,
      action: !needsApproval ? 'APPROVED' : 'SUBMITTED',
      actorId: actor.id,
      actorCode: actor.userCode,
      actorName: actor.fullName,
      actorRole: actor.roleCode,
      previousStatus: 'NOT_SUBMITTED',
      newStatus: initialStatus,
      remarks: !needsApproval
        ? 'Target reached — no reason or approval required.'
        : remarks,
      createdAt: now,
    });
  }

  // Notify authorized Zone In-charges & Main Admin
  const recipients = db.users
    .filter(
      (u) =>
        u.isActive &&
        u.id !== actor.id &&
        (u.roleCode === 'ADMIN' || (u.roleCode === 'INCHARGE' && u.assignedLineIds.includes(line.id))),
    )
    .map((u) => u.id);

  if (needsApproval) {
    notifyUsers(
      db,
      recipients,
      `Drop Approval Required — ${line.name} ${ht.hourLabel}`,
      `${actor.fullName} reported a drop of ${metrics.shortageQty} units (${record.actualQty}/${record.targetQty}). Please review & approve the reason.`,
      isResubmit ? 'RESUBMITTED' : 'SUBMITTED',
      'HOURLY_PRODUCTION',
      record.id,
      line.id,
    );
  } else {
    notifyUsers(
      db,
      recipients,
      `Target Met — ${line.name} ${ht.hourLabel}`,
      `${actor.fullName} logged ${record.actualQty}/${record.targetQty} units (${record.achievementPct}%). Auto-approved (no reason needed).`,
      'APPROVED',
      'HOURLY_PRODUCTION',
      record.id,
      line.id,
    );
  }

  appendAudit(
    db,
    actor,
    !needsApproval
      ? 'PRODUCTION_AUTO_APPROVED'
      : isResubmit
        ? 'PRODUCTION_RESUBMITTED'
        : 'PRODUCTION_SUBMITTED',
    'HOURLY_PRODUCTION',
    record.submissionId,
    line.id,
    `${line.name} ${ht.hourLabel} (${input.productionDate}): actual=${record.actualQty}/${record.targetQty}, shortage=${record.shortageQty}, status=${record.status}, rev=#${record.revisionNumber}.`,
  );

  saveState(db, {
    type: !needsApproval
      ? 'production.approved'
      : isResubmit
        ? 'production.resubmitted'
        : 'production.submitted',
    payload: { id: record.id, lineId: line.id },
  });
  return { ...record };
}

// =========================================================================
// PRODUCTION IN-CHARGE: APPROVE / REJECT WORKFLOW
// =========================================================================

export function reviewHourlyProduction(
  actorId: string,
  hourlyProductionId: string,
  decision: 'APPROVE' | 'REJECT',
  remarks: string,
): HourlyProduction {
  const db = cloneState();
  const actor = requireActiveActor(db, actorId);

  if (!actor.canApprove || (actor.roleCode !== 'INCHARGE' && actor.roleCode !== 'ADMIN')) {
    throw new Error('Unauthorized: You do not have approval permission for production records.');
  }

  const record = db.hourlyProduction.find((hp) => hp.id === hourlyProductionId);
  if (!record) throw new Error('Production submission not found.');
  assertLineAccess(actor, record.lineId);

  if (record.isLocked || record.status === 'APPROVED') {
    throw new Error(`Submission ${record.submissionId} is already approved and locked.`);
  }
  if (record.status !== 'PENDING_APPROVAL' && record.status !== 'RESUBMITTED') {
    throw new Error(`Cannot review record with status "${record.status}".`);
  }

  const trimmed = (remarks || '').trim();
  if (decision === 'REJECT' && trimmed.length < 5) {
    throw new Error('Rejection remarks (minimum 5 characters) are mandatory.');
  }

  const prevStatus = record.status;
  const now = new Date().toISOString();
  const line = db.productionLines.find((l) => l.id === record.lineId)!;

  if (decision === 'APPROVE') {
    record.status = 'APPROVED';
    record.isLocked = true;
    record.approvedBy = actor.id;
    record.approvedAt = now;
    record.rejectionReason = '';
  } else {
    record.status = 'REJECTED';
    record.isLocked = false;
    record.approvedBy = null;
    record.approvedAt = null;
    record.rejectionReason = trimmed;
  }
  record.updatedBy = actor.id;
  record.updatedAt = now;

  db.productionApprovals.push({
    id: uid('pa'),
    hourlyProductionId: record.id,
    submissionId: record.submissionId,
    revisionNumber: record.revisionNumber,
    action: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
    actorId: actor.id,
    actorCode: actor.userCode,
    actorName: actor.fullName,
    actorRole: actor.roleCode,
    previousStatus: prevStatus,
    newStatus: record.status,
    remarks: trimmed || (decision === 'APPROVE' ? 'Approved.' : ''),
    createdAt: now,
  });

  // Notify Line Superior & Admins
  const admins = db.users.filter((u) => u.isActive && u.roleCode === 'ADMIN' && u.id !== actor.id).map((u) => u.id);
  notifyUsers(
    db,
    [record.lineSuperiorId, ...admins],
    `${line.name} ${record.hourLabel} ${decision === 'APPROVE' ? 'Approved' : 'Rejected'}`,
    decision === 'APPROVE'
      ? `${actor.fullName} approved submission ${record.submissionId} (${record.actualQty}/${record.targetQty} units). Record is now locked.`
      : `${actor.fullName} rejected submission ${record.submissionId}: "${trimmed}"`,
    decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
    'HOURLY_PRODUCTION',
    record.id,
    record.lineId,
  );

  appendAudit(
    db,
    actor,
    decision === 'APPROVE' ? 'PRODUCTION_APPROVED' : 'PRODUCTION_REJECTED',
    'HOURLY_PRODUCTION',
    record.submissionId,
    record.lineId,
    `${line.name} ${record.hourLabel} (${record.productionDate}) ${decision === 'APPROVE' ? 'approved & locked' : `rejected: ${trimmed}`}.`,
  );

  saveState(db, {
    type: decision === 'APPROVE' ? 'production.approved' : 'production.rejected',
    payload: { id: record.id, lineId: record.lineId },
  });
  return { ...record };
}

// =========================================================================
// MAIN ADMIN: AUTHORIZED CORRECTION ON APPROVED (LOCKED) RECORD
// =========================================================================

export function adminOverrideApprovedRecord(
  actorId: string,
  hourlyProductionId: string,
  input: {
    actualQty: number;
    shortageReasonId: string | null;
    shortageRemarks: string;
    reasonForChange: string;
  },
): HourlyProduction {
  const db = cloneState();
  const actor = requireActiveActor(db, actorId);
  assertAdmin(actor);

  const record = db.hourlyProduction.find((hp) => hp.id === hourlyProductionId);
  if (!record) throw new Error('Production record not found.');

  const changeReason = input.reasonForChange.trim();
  if (changeReason.length < 8) {
    throw new Error('Authorized correction reason (minimum 8 characters) is compulsory for locked records.');
  }

  const metrics = calculateProductionMetrics(record.targetQty, input.actualQty);
  const remarks = input.shortageRemarks.trim();
  if (metrics.shortageRequired && (!input.shortageReasonId || remarks.length < 5)) {
    throw new Error('Shortage reason and detailed remarks are required when corrected quantity is below target.');
  }

  const now = new Date().toISOString();
  const prevActual = record.actualQty;
  const prevReason = record.shortageReasonId;
  const prevRemarks = record.shortageRemarks;
  const prevStatus = record.status;

  record.actualQty = metrics.actualQty;
  record.shortageQty = metrics.shortageQty;
  record.excessQty = metrics.excessQty;
  record.achievementPct = metrics.achievementPct;
  record.shortageReasonId = metrics.shortageRequired ? input.shortageReasonId : input.shortageReasonId || null;
  record.shortageRemarks = remarks;
  record.revisionNumber += 1;
  record.updatedBy = actor.id;
  record.updatedAt = now;

  db.productionRevisions.push({
    id: uid('pr'),
    hourlyProductionId: record.id,
    submissionId: record.submissionId,
    revisionNumber: record.revisionNumber,
    action: 'AUTHORIZED_CORRECTION',
    targetQty: record.targetQty,
    previousActualQty: prevActual,
    newActualQty: record.actualQty,
    previousShortageReasonId: prevReason,
    newShortageReasonId: record.shortageReasonId,
    previousRemarks: prevRemarks,
    newRemarks: record.shortageRemarks,
    previousStatus: prevStatus,
    newStatus: record.status,
    reasonForChange: changeReason,
    changedBy: actor.id,
    changedByName: actor.fullName,
    changedAt: now,
  });

  db.productionApprovals.push({
    id: uid('pa'),
    hourlyProductionId: record.id,
    submissionId: record.submissionId,
    revisionNumber: record.revisionNumber,
    action: 'AUTHORIZED_CORRECTION',
    actorId: actor.id,
    actorCode: actor.userCode,
    actorName: actor.fullName,
    actorRole: actor.roleCode,
    previousStatus: prevStatus,
    newStatus: record.status,
    remarks: changeReason,
    createdAt: now,
  });

  appendAudit(
    db,
    actor,
    'AUTHORIZED_CORRECTION',
    'HOURLY_PRODUCTION',
    record.submissionId,
    record.lineId,
    `Admin corrected approved record from ${prevActual} to ${record.actualQty}. Reason: ${changeReason}`,
  );

  saveState(db, { type: 'production.approved', payload: { id: record.id, lineId: record.lineId } });
  return { ...record };
}

// =========================================================================
// NOTIFICATIONS
// =========================================================================

export function markNotificationRead(userId: string, notifId: string): void {
  const db = cloneState();
  const n = db.notifications.find((item) => item.id === notifId && item.userId === userId);
  if (!n || n.isRead) return;
  n.isRead = true;
  saveState(db, { type: 'notification.read' });
}

export function markAllNotificationsRead(userId: string): void {
  const db = cloneState();
  let changed = false;
  db.notifications.forEach((n) => {
    if (n.userId === userId && !n.isRead) {
      n.isRead = true;
      changed = true;
    }
  });
  if (changed) saveState(db, { type: 'notification.read' });
}

export { getTodayISO };
