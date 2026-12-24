"use server";

import { claimThrottled, THROTTLED_MESSAGE } from "@/lib/auth-throttle";
import { confirmAddress } from "@/lib/notify-addresses";

/** The confirm page's button. Signed out: the token in the emailed link is the credential. */
export async function confirmFormEmails(token: string): Promise<{ success: true } | { error: string }> {
  if (await claimThrottled()) return { error: THROTTLED_MESSAGE };
  return (await confirmAddress(String(token ?? ""))) ? { success: true } : { error: "This link no longer works." };
}
