import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { ProductionStatus } from '@/types/domain';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const STATUS_META: Record<
  ProductionStatus,
  { label: string; badgeClass: string; dotClass: string; colorHex: string }
> = {
  APPROVED: {
    label: 'Approved',
    badgeClass: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/25',
    dotClass: 'bg-emerald-500',
    colorHex: '#10b981',
  },
  PENDING_APPROVAL: {
    label: 'Pending Approval',
    badgeClass: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/30',
    dotClass: 'bg-amber-500',
    colorHex: '#f59e0b',
  },
  RESUBMITTED: {
    label: 'Resubmitted',
    badgeClass: 'bg-yellow-50 text-yellow-800 ring-1 ring-inset ring-yellow-600/35',
    dotClass: 'bg-yellow-500',
    colorHex: '#eab308',
  },
  REJECTED: {
    label: 'Rejected',
    badgeClass: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/25',
    dotClass: 'bg-rose-500',
    colorHex: '#ef4444',
  },
  NOT_SUBMITTED: {
    label: 'Not Submitted',
    badgeClass: 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-500/20',
    dotClass: 'bg-slate-400',
    colorHex: '#94a3b8',
  },
};

export const ROLE_LABELS = {
  ADMIN: 'Main Admin',
  INCHARGE: 'Zone In-charge',
  SUPERIOR: 'Line Supervisor',
} as const;
