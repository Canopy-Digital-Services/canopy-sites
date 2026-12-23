import { listPeopleAccess } from "@/lib/claim";
import { SITES_TABS } from "@/lib/sites-tabs";
import { clock } from "@/lib/welcome-video-limits";

/** A person as the people card shows them; dates are formatted on the server. */
export type PersonRow = {
  userId: string;
  name: string | null;
  email: string;
  owner: boolean;
  claimed: boolean;
  claimedAt: string | null;
  link: string | null;
  lastSignIn: string | null;
  /** How far they have played each welcome video, as "Watched Quick Edit 4:12 of 5:03 · Editor 0:40 of 2:10"; null until they play one, and for anyone but the operator. */
  watched: string | null;
};

/** A person's welcome videos in the tabs' order, or null when they have played none. */
function watchedLine(watched: { tab: string; seconds: number; of: number }[]): string | null {
  const parts = SITES_TABS.flatMap(({ id, label }) =>
    watched.filter((w) => w.tab === id).map((w) => `${label} ${clock(w.seconds)} of ${clock(w.of)}`),
  );
  return parts.length ? `Watched ${parts.join(" · ")}` : null;
}

/**
 * The account's people for its people card (PRD D63), with times in the
 * account's zone. Who made a claim link and how far a person got in the
 * welcome videos are the operator's to see.
 */
export async function personRows(accountId: string, timeZone: string, operator: boolean): Promise<PersonRow[]> {
  const when = (d: Date) => d.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone });
  return (await listPeopleAccess(accountId)).map((person) => {
    const by = operator ? (person.link?.by ? ` by ${person.link.by}` : " at their request") : "";
    return {
      userId: person.userId,
      name: person.name,
      email: person.email,
      owner: person.role === "OWNER",
      claimed: person.claimed,
      claimedAt: person.claimedAt && when(person.claimedAt),
      link: person.link && `${person.link.emailedAt ? "emailed" : "copied"} ${when(person.link.emailedAt ?? person.link.createdAt)}${by}`,
      lastSignIn: person.lastLoginAt && when(person.lastLoginAt),
      watched: operator ? watchedLine(person.watched) : null,
    };
  });
}
