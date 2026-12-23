import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { hashToken } from "@/lib/auth-utils";
import { hashSessionToken, SESSION_COOKIE } from "@/lib/session";
import { resetRateLimits } from "@/lib/rate-limit";
import { sendEmail } from "@/lib/email";
import { createAccount, createSite, resetDatabase } from "../../test/db";
import { jar, requestHeaders, resetRequest, signInAs } from "../../test/next-request";

vi.mock("next/headers", () => import("../../test/next-request"));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendEmail: vi.fn(async () => true) }));
vi.spyOn(console, "log").mockImplementation(() => {});

const { claimAccount, resendClaimLink } = await import("./claim");
const { addAccountMember, emailShownClaimLink, sendClaimLink } = await import("./people");
const { requestPasswordReset, resetPassword, signInAction } = await import("./auth");
const { claimPreview, readClaim } = await import("@/lib/claim");

const DAY = 24 * 60 * 60 * 1000;

beforeEach(async () => {
  resetRequest();
  resetRateLimits();
  vi.mocked(sendEmail).mockClear();
  requestHeaders.set("cf-connecting-ip", "203.0.113.20");
  vi.stubEnv("NEXTAUTH_URL", "https://forms.example.com");
  vi.stubEnv("SITES_URL", "https://sites.example.com");
  vi.stubEnv("SMTP_FROM_SITES", "Canopy Sites <sites@example.com>");
  await resetDatabase();
});
afterEach(() => vi.unstubAllEnvs());

/** A linked site whose owner hasn't claimed, and a Global Admin signed in. */
async function linkedSite() {
  const { account, user: owner } = await createAccount({ planCode: "SITES" });
  await prisma.user.update({ where: { id: owner.id }, data: { password: null } });
  const site = await createSite(account.id, { productionHostnames: ["thistle.example.com"] });
  const { user: operator } = await createAccount({ planCode: "SITES", roleCode: "GLOBAL_ADMIN" });
  await signInAs(operator.id);
  return { account, owner, site, operator };
}

function tokenOf(url: string): string {
  return new URL(url).searchParams.get("token") ?? "";
}

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

describe("the operator's claim link (PRD D49)", () => {
  it("is a link on the account's home host that the operator copies; nothing is emailed", async () => {
    const { site, owner, operator } = await linkedSite();

    const result = await sendClaimLink(site.accountId, owner.id, "copy");

    expect(result).toMatchObject({ success: true });
    const url = (result as { url: string }).url;
    expect(url).toMatch(/^https:\/\/sites\.example\.com\/claim\?token=[a-f0-9]{64}$/);
    expect(sendEmail).not.toHaveBeenCalled();
    expect(await prisma.passwordToken.findFirstOrThrow({ where: { userId: owner.id } })).toMatchObject({
      purpose: "CLAIM",
      tokenHash: hashToken(tokenOf(url)),
      createdByUserId: operator.id,
      emailedAt: null,
      usedAt: null,
    });
  });

  it("emails from the Sites sender and records when", async () => {
    const { site, owner } = await linkedSite();

    expect(await sendClaimLink(site.accountId, owner.id, "email")).toEqual({ success: true, message: `Sent to ${owner.email}.` });

    const mail = vi.mocked(sendEmail).mock.calls[0][0];
    expect(mail).toMatchObject({ to: owner.email, from: "Canopy Sites <sites@example.com>" });
    expect(mail.subject).toBe("Your Canopy Site is ready");
    expect(mail.html).toContain("Claim my site</a>");
    expect(mail.text).toMatch(/https:\/\/sites\.example\.com\/claim\?token=[a-f0-9]{64}/);
    // The keys picture travels with the message, and the HTML shows it.
    expect(mail.images).toMatchObject([{ cid: "claim-keys", filename: "keys.jpg" }]);
    expect(mail.images?.[0].content.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    expect(mail.html).toContain('src="cid:claim-keys"');
    expect((await prisma.passwordToken.findFirstOrThrow({ where: { userId: owner.id } })).emailedAt).not.toBeNull();
  });

  it("emails the link a dialog shows as it is, so the copied one keeps working", async () => {
    const { site, owner } = await linkedSite();
    const url = ((await sendClaimLink(site.accountId, owner.id, "copy")) as { url: string }).url;

    expect(await emailShownClaimLink(site.accountId, url)).toEqual({ success: true, message: `Sent to ${owner.email}.` });

    expect(vi.mocked(sendEmail).mock.calls[0][0].text).toContain(url);
    expect(await readClaim(tokenOf(url))).toMatchObject({ state: "ready" });
    expect(await prisma.passwordToken.findMany({ where: { userId: owner.id }, select: { emailedAt: true } })).toEqual([{ emailedAt: expect.any(Date) }]);

    // A new emailed link says the earlier one is gone, and the earlier one can no longer be emailed.
    vi.mocked(sendEmail).mockClear();
    expect(await sendClaimLink(site.accountId, owner.id, "email")).toEqual({
      success: true,
      message: `Sent to ${owner.email}. Their earlier link no longer works.`,
    });
    expect(await emailShownClaimLink(site.accountId, url)).toEqual({ error: "That link no longer works. Make a new one." });
    expect(await emailShownClaimLink(site.accountId, "not a link")).toHaveProperty("error");
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it("is the operator's to email: nobody else can", async () => {
    const { site, owner } = await linkedSite();
    const url = ((await sendClaimLink(site.accountId, owner.id, "copy")) as { url: string }).url;
    resetRequest();

    await expect(emailShownClaimLink(site.accountId, url)).rejects.toThrow();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("gives the expiry date in the account's time zone", async () => {
    const { site, owner } = await linkedSite();
    // 22 hours ahead of the site's retired column (Pacific), so the two name different days almost all day.
    await prisma.account.update({ where: { id: site.accountId }, data: { timeZone: "Pacific/Kiritimati" } });
    const expiry = async () =>
      (await prisma.passwordToken.findFirstOrThrow({ where: { userId: owner.id }, orderBy: { createdAt: "desc" } })).expiresAt.toLocaleDateString(
        "en-US",
        { month: "long", day: "numeric", timeZone: "Pacific/Kiritimati" }
      );

    const copied = await sendClaimLink(site.accountId, owner.id, "copy");
    expect((copied as { expires: string }).expires).toBe(await expiry());

    await sendClaimLink(site.accountId, owner.id, "email");
    expect(vi.mocked(sendEmail).mock.calls[0][0].text).toContain(`expires on ${await expiry()}.`);
  });

  it("is refused to a member and to another account's admin, and for an owner who has claimed", async () => {
    const { site, owner } = await linkedSite();
    const added = (await addAccountMember(site.accountId, "partner@example.com")) as { claimUrl: string };
    const member = await prisma.user.findUniqueOrThrow({ where: { email: "partner@example.com" } });
    const { account: other, user: stranger } = await createAccount({ planCode: "SITES" });
    const tokens = await prisma.passwordToken.count();

    const refused = { error: "Only the account's admin can do that." };
    await signInAs(member.id);
    expect(await sendClaimLink(site.accountId, owner.id, "copy")).toEqual(refused);
    expect(await emailShownClaimLink(site.accountId, added.claimUrl)).toEqual(refused);
    await signInAs(stranger.id);
    expect(await sendClaimLink(site.accountId, owner.id, "copy")).toEqual(refused);
    // Their own account is theirs, but not a link to a person on someone else's.
    expect(await sendClaimLink(other.id, member.id, "email")).toEqual({ error: "That person isn't on this account." });
    expect(await emailShownClaimLink(other.id, added.claimUrl)).toEqual({ error: "That link no longer works. Make a new one." });
    expect(await prisma.passwordToken.count()).toBe(tokens);
    expect(sendEmail).not.toHaveBeenCalled();

    // The account's admin sends their own people's.
    await signInAs(owner.id);
    expect(await emailShownClaimLink(site.accountId, added.claimUrl)).toEqual({ success: true, message: "Sent to partner@example.com." });

    const { user: admin } = await createAccount({ roleCode: "GLOBAL_ADMIN" });
    await signInAs(admin.id);
    await prisma.user.update({ where: { id: owner.id }, data: { password: "set" } });
    expect(await sendClaimLink(site.accountId, owner.id, "copy")).toEqual({ error: `${owner.email} has already claimed the account.` });
  });
});

describe("claiming (PRD D49)", () => {
  it("sets the password, signs the owner in to stay signed in, and the link works once", async () => {
    const { site, owner } = await linkedSite();
    const url = ((await sendClaimLink(site.accountId, owner.id, "copy")) as { url: string }).url;
    resetRequest();

    expect(await readClaim(tokenOf(url))).toEqual({ state: "ready", email: owner.email, siteId: site.id, siteName: site.name, owner: true });
    expect(await readClaim(tokenOf(url))).toMatchObject({ state: "ready" }); // reading consumes nothing

    expect(await claimAccount({ token: tokenOf(url), password: "my new password" })).toEqual({ success: true });
    const cookie = jar.get(SESSION_COOKIE)?.value ?? "";
    expect(await prisma.session.findUniqueOrThrow({ where: { id: hashSessionToken(cookie) } })).toMatchObject({
      userId: owner.id,
      rememberMe: true,
    });
    const claimed = await prisma.user.findUniqueOrThrow({ where: { id: owner.id } });
    expect(claimed.password).not.toBeNull();
    expect(claimed.lastLoginAt).not.toBeNull();

    expect(await readClaim(tokenOf(url))).toEqual({ state: "claimed" });
    expect(await claimAccount({ token: tokenOf(url), password: "another password" })).toHaveProperty("error");
    expect(await signInAction({ email: owner.email, password: "my new password", rememberMe: false })).toEqual({
      success: true,
    });
  });

  it("previews with the email's words and the site's name, never the owner's email or the link's token", async () => {
    const { site, owner } = await linkedSite();
    const url = ((await sendClaimLink(site.accountId, owner.id, "copy")) as { url: string }).url;

    const preview = claimPreview(await readClaim(tokenOf(url)), "Canopy Sites");
    expect(preview.title).toBe("Your Canopy Site is ready!");
    expect(preview.description).toBe(`Set your password and start managing ${site.name}.`);
    expect(preview.image).toMatch(new RegExp(`^${site.id}-[0-9a-f]{8}\\.jpg$`));
    expect(JSON.stringify(preview)).not.toContain(owner.email);
    expect(JSON.stringify(preview)).not.toContain(tokenOf(url));
    expect(claimPreview(await readClaim("not-a-token"), "Canopy Sites")).toMatchObject({
      title: "Claim your Canopy Sites account",
      image: "canopy-sites.jpg",
    });
  });

  it("refuses a link after a week, and one a newer link replaced", async () => {
    const { site, owner } = await linkedSite();
    const first = tokenOf(((await sendClaimLink(site.accountId, owner.id, "copy")) as { url: string }).url);
    const second = tokenOf(((await sendClaimLink(site.accountId, owner.id, "copy")) as { url: string }).url);

    expect(await readClaim(first)).toEqual({ state: "expired" });
    expect(await claimAccount({ token: first, password: "my new password" })).toHaveProperty("error");

    await prisma.passwordToken.updateMany({ where: { tokenHash: hashToken(second) }, data: { expiresAt: new Date(Date.now() - DAY) } });
    expect(await readClaim(second)).toEqual({ state: "expired" });
    expect(await claimAccount({ token: second, password: "my new password" })).toHaveProperty("error");
  });

  it("claims once when the same link is submitted twice at once", async () => {
    const { site, owner } = await linkedSite();
    const token = tokenOf(((await sendClaimLink(site.accountId, owner.id, "copy")) as { url: string }).url);

    const results = await Promise.all([
      claimAccount({ token, password: "first new password" }),
      claimAccount({ token, password: "second new password" }),
    ]);

    expect(results.filter((r) => "success" in r)).toHaveLength(1);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: owner.id } })).password).not.toBeNull();
  });

  it("never claims with a reset link, and a claim link never resets", async () => {
    const { site, owner } = await linkedSite();
    const reset = "r".repeat(64);
    await prisma.passwordToken.create({
      data: { userId: owner.id, purpose: "RESET", tokenHash: hashToken(reset), expiresAt: new Date(Date.now() + DAY) },
    });
    expect(await readClaim(reset)).toEqual({ state: "invalid" });
    expect(await claimAccount({ token: reset, password: "my new password" })).toHaveProperty("error");

    const claim = tokenOf(((await sendClaimLink(site.accountId, owner.id, "copy")) as { url: string }).url);
    expect(await resetPassword(form({ token: claim, password: "my new password" }))).toHaveProperty("error");
    expect((await prisma.user.findUniqueOrThrow({ where: { id: owner.id } })).password).toBeNull();
  });
});

describe("before claiming (PRD D49)", () => {
  it("Forgot password sends the claim email, not a reset, with the same answer", async () => {
    const { owner } = await linkedSite();
    resetRequest();
    requestHeaders.set("cf-connecting-ip", "203.0.113.21");

    const answer = await requestPasswordReset(form({ email: owner.email }));

    expect(answer).toEqual(await requestPasswordReset(form({ email: "nobody@example.com" })));
    expect(await prisma.passwordToken.findMany({ where: { userId: owner.id }, select: { purpose: true, createdByUserId: true } })).toEqual([
      { purpose: "CLAIM", createdByUserId: null },
    ]);
    const mail = vi.mocked(sendEmail).mock.calls[0][0];
    expect(mail.text).toMatch(/https:\/\/sites\.example\.com\/claim\?token=/);
    expect(mail.from).toBe("Canopy Sites <sites@example.com>");
  });

  it("a claimed owner's Forgot password is a reset again", async () => {
    const { owner } = await linkedSite();
    await prisma.user.update({ where: { id: owner.id }, data: { password: "set" } });

    await requestPasswordReset(form({ email: owner.email }));

    expect(await prisma.passwordToken.findFirstOrThrow({ where: { userId: owner.id } })).toMatchObject({ purpose: "RESET" });
    expect(vi.mocked(sendEmail).mock.calls[0][0].text).toMatch(/\/reset-password\?token=/);
  });

  it("an expired link sends a new one to the same address, and a used one doesn't", async () => {
    const { site, owner } = await linkedSite();
    const token = tokenOf(((await sendClaimLink(site.accountId, owner.id, "copy")) as { url: string }).url);
    await prisma.passwordToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    resetRequest();

    expect(await resendClaimLink(token)).toEqual({ success: true, message: `A new link is on its way to ${owner.email}.` });
    expect(vi.mocked(sendEmail).mock.calls[0][0].to).toBe(owner.email);
    expect(await prisma.passwordToken.count({ where: { userId: owner.id, usedAt: null, expiresAt: { gt: new Date() } } })).toBe(1);

    await prisma.user.update({ where: { id: owner.id }, data: { password: "set" } });
    expect(await resendClaimLink(token)).toEqual({ error: "This account is already set up. Sign in instead." });
  });
});

describe("a person added to the account (PRD D63)", () => {
  it("has no password and a claim link, which sets their own", async () => {
    const { account } = await linkedSite();

    const result = await addAccountMember(account.id, "partner@example.com", "  Pat   Partner ");

    expect(result).toMatchObject({ success: true, email: "partner@example.com" });
    const url = (result as { claimUrl: string }).claimUrl;
    expect(url).toMatch(/^https:\/\/sites\.example\.com\/claim\?token=/);
    expect(await prisma.user.findUniqueOrThrow({ where: { email: "partner@example.com" } })).toMatchObject({ password: null, name: "Pat Partner" });
    // Their link previews as theirs: they were added, the site isn't theirs to claim.
    expect(claimPreview(await readClaim(tokenOf(url)), "Canopy Sites")).toMatchObject({
      title: "You're in!",
      description: expect.stringContaining("You've been added as a user on the "),
    });

    resetRequest();
    requestHeaders.set("cf-connecting-ip", "203.0.113.20");
    expect(await claimAccount({ token: tokenOf(url), password: "a long password" })).toEqual({ success: true });
    expect((await prisma.user.findUniqueOrThrow({ where: { email: "partner@example.com" } })).password).not.toBeNull();
  });

  it("gets a new link from the operator like the owner does, and only on their own site's account", async () => {
    const { account, site, owner } = await linkedSite();
    await addAccountMember(account.id, "partner@example.com");
    const partner = await prisma.user.findUniqueOrThrow({ where: { email: "partner@example.com" } });

    const copied = await sendClaimLink(site.accountId, partner.id, "copy");
    expect((copied as { url: string }).url).toMatch(/\/claim\?token=/);
    // Adding them made a link and the copy above another, so this one replaces a link that worked.
    expect(await sendClaimLink(site.accountId, partner.id, "email")).toEqual({
      success: true,
      message: "Sent to partner@example.com. Their earlier link no longer works.",
    });
    // Their email says they were added; the handoff of the site is the owner's.
    const mail = vi.mocked(sendEmail).mock.calls[0][0];
    expect(mail.subject).toBe(`You've been added to the ${site.name} website`);
    expect(mail.text).toContain(`You've been added as a user on the ${site.name} website in Canopy Sites`);
    expect(mail.html).toContain("Set my password</a>");
    expect(mail.html).toContain('src="cid:claim-keys"');
    // The owner's own link is untouched by a link made for someone else.
    expect(await prisma.passwordToken.count({ where: { userId: owner.id } })).toBe(0);

    // A person from another account never gets a link through this site.
    const { user: stranger } = await createAccount({ planCode: "SITES" });
    await prisma.user.update({ where: { id: stranger.id }, data: { password: null } });
    expect(await sendClaimLink(site.accountId, stranger.id, "copy")).toEqual({ error: "That person isn't on this account." });
    expect(await prisma.passwordToken.count({ where: { userId: stranger.id } })).toBe(0);
  });
});
