import type { AllocationMode, ShiftHourSlot } from '@/types/domain';

export function round3(n: number): number {
  return Math.round((n + Number.EPSILON) * 1000) / 1000;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export interface ComputedHourTarget extends ShiftHourSlot {
  targetQty: number;
  cumulativeTarget: number;
  isOvertime?: boolean;
}

/** Adds whole hours to an HH:mm 24-hour string (wraps at 24:00) */
export function addHoursToTime(hhmm: string, addHrs: number): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = (Number(hStr) + addHrs) % 24;
  return `${String(h).padStart(2, '0')}:${mStr || '00'}`;
}

/** Builds sequential OT slots right after regular working hours (e.g. OT1: 17:00-18:00, OT2: 18:00-19:00) */
export function buildOvertimeSlots(
  regularEndTime: string,
  baseHourCount: number,
  otHours: number,
): ShiftHourSlot[] {
  const count = Math.max(0, Math.min(8, Math.floor(Number(otHours) || 0)));
  return Array.from({ length: count }, (_, idx) => ({
    hourNo: baseHourCount + idx + 1,
    label: `OT${idx + 1}`,
    startTime: addHoursToTime(regularEndTime, idx),
    endTime: addHoursToTime(regularEndTime, idx + 1),
  }));
}

/**
 * Exact target distribution matching industrial rules:
 * Daily Target = 705, Hours = 8, WHOLE_BALANCED:
 *   H1..H7 = 88, H8 = 89 -> Total = 705
 * Daily Target = 705, Hours = 8, DECIMAL:
 *   H1..H8 = 88.125 -> Total = 705
 */
export function calculateHourlyTargets(
  dailyTarget: number,
  slots: ShiftHourSlot[],
  mode: AllocationMode = 'WHOLE_BALANCED',
): ComputedHourTarget[] {
  const ordered = [...slots].sort((a, b) => a.hourNo - b.hourNo);
  const n = ordered.length;
  if (n === 0) return [];
  const safeTarget = Math.max(0, Number(dailyTarget) || 0);

  const qtys: number[] = [];
  if (mode === 'WHOLE_BALANCED') {
    const intDaily = Math.round(safeTarget);
    const base = Math.floor(intDaily / n);
    const remainder = intDaily - base * n;
    for (let i = 0; i < n; i++) {
      qtys.push(i >= n - remainder ? base + 1 : base);
    }
  } else {
    const each = round3(safeTarget / n);
    let running = 0;
    for (let i = 0; i < n; i++) {
      if (i === n - 1) {
        qtys.push(round3(Math.max(0, safeTarget - running)));
      } else {
        qtys.push(each);
        running += each;
      }
    }
  }

  let cumulative = 0;
  return ordered.map((slot, idx) => {
    const targetQty = qtys[idx];
    cumulative = round3(cumulative + targetQty);
    return {
      ...slot,
      targetQty,
      cumulativeTarget: cumulative,
    };
  });
}

export interface ProductionMetrics {
  targetQty: number;
  actualQty: number;
  shortageQty: number;
  excessQty: number;
  achievementPct: number;
  shortageRequired: boolean;
}

export function calculateProductionMetrics(targetQty: number, actualQty: number): ProductionMetrics {
  const target = round3(Math.max(0, Number(targetQty) || 0));
  const actual = round3(Math.max(0, Number(actualQty) || 0));
  const shortageQty = actual < target ? round3(target - actual) : 0;
  const excessQty = actual > target ? round3(actual - target) : 0;
  const achievementPct = target > 0 ? round2((actual / target) * 100) : actual > 0 ? 100 : 100;

  return {
    targetQty: target,
    actualQty: actual,
    shortageQty,
    excessQty,
    achievementPct,
    shortageRequired: actual < target,
  };
}

export function formatNumber(value: number | null | undefined, maxDecimals = 3): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  }).format(value);
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${value.toFixed(1)}%`;
}

export function formatTime12h(time24: string): string {
  if (!time24 || !time24.includes(':')) return time24;
  const [hStr, mStr] = time24.split(':');
  const h = Number(hStr);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${period}`;
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function formatSubmissionId(
  productionDate: string,
  lineCode: string,
  hourNo: number,
  seq: number,
): string {
  const datePart = productionDate.replace(/-/g, '');
  const linePart = lineCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  const seqPart = String(seq).padStart(4, '0');
  return `SUB-${datePart}-${linePart}-H${hourNo}-${seqPart}`;
}

export function generateTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const specials = '@#$!';
  let pwd = '';
  const arr = new Uint8Array(9);
  crypto.getRandomValues(arr);
  for (let i = 0; i < 8; i++) {
    pwd += chars[arr[i] % chars.length];
  }
  pwd += specials[arr[8] % specials.length];
  pwd += String((arr[0] % 9) + 1);
  return pwd;
}
