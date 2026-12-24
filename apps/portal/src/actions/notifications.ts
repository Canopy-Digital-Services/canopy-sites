"use server";

import { getCurrentAccountId } from "@/lib/auth-utils";
import {
  clearNotificationsForAccount,
  dismissStoredNotification,
  listNotificationsForAccount,
  type NotificationListItem,
} from "@/lib/data-access/notifications";

export async function listMyNotifications(): Promise<NotificationListItem[]> {
  const accountId = await getCurrentAccountId();
  return listNotificationsForAccount(accountId);
}

/**
 * Dismisses a stored notification (a limit reached). A form's unread
 * submissions are no row to dismiss: they leave the bell as they are read.
 */
export async function dismissNotification(id: string): Promise<void> {
  const accountId = await getCurrentAccountId();
  await dismissStoredNotification(accountId, id);
}

/** "Clear all": dismisses every notification and marks every unread submission read. */
export async function dismissAllNotifications(): Promise<void> {
  const accountId = await getCurrentAccountId();
  await clearNotificationsForAccount(accountId);
}
