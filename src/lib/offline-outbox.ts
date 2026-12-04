import { apiRequest } from './api.ts';
import type { OfflineOutboxItem } from '../shared/types.ts';

const OUTBOX_KEY = 'ringo_offline_outbox_v1';

export function getOutboxItems(): OfflineOutboxItem[] {
  try {
    const raw = localStorage.getItem(OUTBOX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOutboxItems(items: OfflineOutboxItem[]) {
  try {
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(items));
  } catch {
    // storage quota exceeded fallback: trim synced items
    const trimmed = items.filter((i) => i.status !== 'SYNCED');
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(trimmed));
  }
}

export function enqueueOutboxItem(
  item: Omit<OfflineOutboxItem, 'status' | 'attempts' | 'lastError'>,
): OfflineOutboxItem[] {
  const existing = getOutboxItems();
  const next: OfflineOutboxItem = {
    ...item,
    status: 'PENDING',
    attempts: 0,
    lastError: null,
  };
  const updated = [next, ...existing];
  saveOutboxItems(updated);
  return updated;
}

export function clearSyncedOutboxItems(): OfflineOutboxItem[] {
  const remaining = getOutboxItems().filter((i) => i.status !== 'SYNCED');
  saveOutboxItems(remaining);
  return remaining;
}

export async function syncOutboxQueue(): Promise<{
  items: OfflineOutboxItem[];
  syncedCount: number;
  failedCount: number;
}> {
  const items = getOutboxItems();
  // Process oldest pending/failed first (FIFO)
  const orderedIndices = items
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => item.status === 'PENDING' || item.status === 'FAILED')
    .reverse();

  let syncedCount = 0;
  let failedCount = 0;

  for (const { idx } of orderedIndices) {
    const current = items[idx];
    current.status = 'SYNCING';
    current.attempts += 1;
    saveOutboxItems(items);

    try {
      if (current.type === 'INITIAL_SCAN') {
        await apiRequest('/api/scans/initial', {
          method: 'POST',
          body: { ...current.payload, offlineSubmitted: true },
        });
        current.status = 'SYNCED';
        current.lastError = null;
        syncedCount++;
      } else if (current.type === 'RESCAN') {
        const res = await apiRequest<{ visit?: { approvalStatus?: string; rejectionReason?: string } }>(
          '/api/scans/rescan',
          {
            method: 'POST',
            body: { ...current.payload, offlineSubmitted: true },
          },
        );
        if (res.visit?.approvalStatus === 'PENDING_REVIEW') {
          current.status = 'NEEDS_REVIEW';
          current.lastError = res.visit.rejectionReason || 'تحتاج مراجعة الإدارة';
        } else {
          current.status = 'SYNCED';
          current.lastError = null;
        }
        syncedCount++;
      } else if (current.type === 'CHECK_IN') {
        await apiRequest('/api/attendance/check-in', {
          method: 'POST',
          body: {
            ...current.payload,
            offlineSubmitted: true,
            deviceRecordedAt: current.createdAtDevice,
          },
        });
        current.status = 'NEEDS_REVIEW';
        current.lastError = 'مسجل دون اتصال — بانتظار تحقق الإدارة';
        syncedCount++;
      }
    } catch (e) {
      current.status = 'FAILED';
      current.lastError = (e as Error).message || 'فشل الإرسال إلى الخادم';
      failedCount++;
    }
    saveOutboxItems(items);
  }

  return { items: [...items], syncedCount, failedCount };
}
