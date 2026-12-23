import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimits } from "@/lib/rate-limit";
import { sendEmail } from "@/lib/email";
import { createAccount, resetDatabase } from "../../test/db";
import { resetRequest, signInAs } from "../../test/next-request";

vi.mock("next/headers", () => import("../../test/next-request"));
vi.mock("@/lib/email", () => ({ sendEmail: vi.fn(async () => true) }));

const { submitContactMessage } = await import("./contact");

beforeEach(async () => {
  resetRequest();
  resetRateLimits();
  vi.mocked(sendEmail).mockClear();
  vi.stubEnv("NEXTAUTH_URL", "https://forms.example.com");
  vi.stubEnv("SITES_URL", "https://sites.example.com");
  vi.stubEnv("SMTP_FROM_SITES", "Canopy Sites <sites@example.com>");
  vi.stubEnv("FEEDBACK_RECIPIENT_EMAIL", "feedback@example.com");
  await resetDatabase();
});
afterEach(() => vi.unstubAllEnvs());

describe("contact mail", () => {
  it.each([
    { planCode: "SITES", kind: "support", tag: "[Canopy Sites support] Hello", url: "https://sites.example.com" },
    { planCode: "PAID", kind: "feedback", tag: "[Canopy Forms feedback] Hello", url: "https://forms.example.com" },
  ] as const)("names a $planCode account's product and links its host, from the Sites sender", async ({ planCode, kind, tag, url }) => {
    const { user } = await createAccount({ planCode });
    await signInAs(user.id);

    const result = await submitContactMessage({ kind, message: "Hello", pathname: "/forms", search: "q=a" });

    expect(result).toEqual({ success: true });
    const mail = vi.mocked(sendEmail).mock.calls[0][0];
    expect(mail.subject).toBe(tag);
    expect(mail.text).toContain(`Page: ${url}/forms?q=a\n`);
    expect(mail.from).toBe("Canopy Sites <sites@example.com>");
    expect(mail.replyTo).toBe(user.email);
  });
});
