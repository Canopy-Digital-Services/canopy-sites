import { requireAuth, getCurrentMembership } from "@/lib/auth-utils";
import { isActing } from "@/lib/act-as";
import { getAccountOwnerEmail } from "@/lib/data-access/memberships";
import { AccountDashboard } from "@/components/account/account-dashboard";
import { PeopleCard } from "@/components/people/people-card";
import { personRows } from "@/components/people/person-rows";
import { PageContent } from "@/components/patterns/page-content";
import { getAccountEntitlements } from "@/lib/data-access/entitlements";
import { getAccountSite } from "@/lib/data-access/sites";
import { getAccountTimeZone } from "@/lib/data-access/accounts";
import { isTimeZone, timeZoneOptions, UNKNOWN_TIME_ZONE } from "@/lib/time-zone";

export default async function AccountPage() {
  const session = await requireAuth();
  const { accountId, role } = await getCurrentMembership();
  const entitlements = await getAccountEntitlements(accountId);
  const site = await getAccountSite(accountId);
  // Acting as the client (PRD D49), the page is the owner's: their email, and no password or deletion.
  const acting = isActing(session);
  const email = acting ? await getAccountOwnerEmail(accountId) : session.user.email;
  // A stored zone the runtime doesn't know reads as UTC, which is what the emails fall back to.
  const stored = await getAccountTimeZone(accountId);
  const timeZone = isTimeZone(stored) ? stored : UNKNOWN_TIME_ZONE;
  // The account's people are its admin's to manage (PRD D63), and the operator's.
  const people = acting || role === "OWNER" ? await personRows(accountId, timeZone, false) : null;

  return (
    <PageContent>
      <AccountDashboard
        email={email ?? ""}
        timeZone={timeZone}
        timeZones={timeZoneOptions(timeZone)}
        planDisplayName={entitlements.planDisplayName}
        publishedFormsCount={entitlements.publishedFormsCount}
        maxPublishedForms={entitlements.maxPublishedForms}
        totalFormsCount={entitlements.totalFormsCount}
        hasSite={site !== null}
        acting={acting}
        people={people ? <PeopleCard accountId={accountId} account={site?.name ?? email ?? ""} people={people} /> : null}
      />
    </PageContent>
  );
}
