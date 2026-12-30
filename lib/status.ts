/**
 * Single source of truth for status labels, colors, and action labels.
 * Used by: RTQueuePanel, RealtimeFeed, ReportsList, laporan, dashboard, analytics, peta, exportToExcel.
 */

export type ReportStatus =
  | 'pending'
  | 'in_progress'
  | 'awaiting_verification'
  | 'resolved'
  | 'completed'
  | 'rejected'
  | 'cancelled';

export type HistoryAction =
  | 'accept'
  | 'reject'
  | 'escalate'
  | 'work_done'
  | 'verify_done'
  | 'verify_not_done'
  | 'cancel'
  | null;

// Status label mapping (Indonesian)
export const STATUS_LABELS: Record<ReportStatus, string> = {
  pending: 'Menunggu',
  in_progress: 'Diproses',
  awaiting_verification: 'Menunggu verifikasi',
  resolved: 'Selesai',
  completed: 'Selesai',
  rejected: 'Ditolak',
  cancelled: 'Dibatalkan',
};

// Status color mapping (for badges, chips, map pins)
export const STATUS_COLORS: Record<ReportStatus, { bg: string; text: string }> = {
  pending: { bg: '#FEF3C7', text: '#92400E' },      // amber/yellow
  in_progress: { bg: '#DBEAFE', text: '#1E40AF' },  // blue
  awaiting_verification: { bg: '#F3E8FF', text: '#7C3AED' }, // purple
  resolved: { bg: '#D1FAE5', text: '#065F46' },     // green
  completed: { bg: '#D1FAE5', text: '#065F46' },    // green (alias)
  rejected: { bg: '#FEE2E2', text: '#991B1B' },     // red
  cancelled: { bg: '#F3F4F6', text: '#374151' },    // gray
};

// History action labels (Indonesian)
export const ACTION_LABELS: Record<Exclude<HistoryAction, null>, string> = {
  accept: 'Diterima',
  reject: 'Ditolak',
  escalate: 'Diteruskan ke RW',
  work_done: 'Sudah dikerjakan',
  verify_done: 'Sudah beres',
  verify_not_done: 'Belum beres',
  cancel: 'Dibatalkan',
};

// Escalation marker label
export const ESCALATION_LABEL = 'Diteruskan ke RW';

/**
 * Get display label for a report status.
 * Falls back to raw status if unknown.
 */
export function labelStatus(status: string): string {
  return STATUS_LABELS[status as ReportStatus] ?? status;
}

/**
 * Get colors for a report status.
 * Falls back to pending colors if unknown.
 */
export function colorStatus(status: string): { bg: string; text: string } {
  return STATUS_COLORS[status as ReportStatus] ?? STATUS_COLORS.pending;
}

/**
 * Get display label for a history action.
 * Falls back to raw action if unknown.
 */
export function labelAction(action: string | null): string {
  if (!action) return '-';
  return ACTION_LABELS[action as Exclude<HistoryAction, null>] ?? action;
}

/**
 * Check if a report is escalated (has escalatedAt).
 */
export function isEscalated(report: { escalated_at?: string | null; escalatedAt?: string | null }): boolean {
  return !!(report.escalated_at ?? report.escalatedAt);
}

/**
 * Get all valid status values for filters/dropdowns.
 * Note: 'completed' is normalized to 'resolved' for display/filter purposes.
 * The raw value 'completed' is preserved in storage and ledger.
 */
export function getAllStatuses(): ReportStatus[] {
  return ['pending', 'in_progress', 'awaiting_verification', 'resolved', 'rejected', 'cancelled'];
}

/**
 * Normalize status for local filtering/display.
 * Maps 'completed' to 'resolved' so that "Selesai" filter includes both.
 */
export function normalizeStatus(status: string): ReportStatus {
  if (status === 'completed') return 'resolved';
  return status as ReportStatus;
}

/**
 * Get statuses considered "active" (not final).
 * Used for default filters in queues.
 */
export function getActiveStatuses(): ReportStatus[] {
  return ['pending', 'in_progress', 'awaiting_verification'];
}

/**
 * Get statuses for admin_rw escalated filter.
 */
export function getEscalatedFilterParam(): string {
  return 'escalated=1';
}