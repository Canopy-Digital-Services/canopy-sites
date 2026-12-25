// UI: see docs/UX_PATTERNS.md for layout and component conventions.
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LocalTime } from "@/components/local-time";
import { listOwnHelpRequests } from "@/lib/site-tools/help-requests";

const STATUS = {
  OPEN: { label: "With Michael", dot: "bg-primary" },
  DONE: { label: "Done", dot: "bg-success" },
  DECLINED: { label: "Not done", dot: "bg-muted-foreground" },
} as const;

/** What the owner sent Canopy and where each stands, with Michael's note when there is one (PRD D34). */
export async function SentRequests({ accountId }: { accountId: string }) {
  const requests = await listOwnHelpRequests(accountId);
  if (requests.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading">Sent to Michael</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="space-y-3">
          {requests.map((r) => (
            <li key={r.id} className="space-y-1 text-sm">
              <p>{r.summary}</p>
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className={`h-2 w-2 shrink-0 rounded-full ${STATUS[r.status as keyof typeof STATUS].dot}`} />
                <span>
                  {STATUS[r.status as keyof typeof STATUS].label}
                  {r.sentAt ? (
                    <>
                      {" · "}
                      <LocalTime value={r.sentAt.toISOString()} format="date" />
                    </>
                  ) : null}
                </span>
              </p>
              {r.note ? <p className="whitespace-pre-wrap text-muted-foreground">{r.note}</p> : null}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
