import { beforeEach, describe, expect, it } from "vitest";
import { createAccount, createForm, resetDatabase } from "../../../test/db";
import { accountHasForm } from "./forms";

beforeEach(resetDatabase);

describe("accountHasForm", () => {
  it("is false for an account with no form, and true once it has one, published or not", async () => {
    const { account, user } = await createAccount({ planCode: "SITES" });
    expect(await accountHasForm(account.id)).toBe(false);

    await createForm(account.id, user.id, { published: false });
    expect(await accountHasForm(account.id)).toBe(true);
  });

  it("never counts another account's form", async () => {
    const { account: a } = await createAccount({ planCode: "SITES" });
    const { account: b, user: userB } = await createAccount({ planCode: "SITES" });
    await createForm(b.id, userB.id, { published: true });

    expect(await accountHasForm(a.id)).toBe(false);
    expect(await accountHasForm(b.id)).toBe(true);
  });

  it("refuses an account id that isn't a string", async () => {
    await expect(accountHasForm({ not: "" } as unknown as string)).rejects.toThrow();
  });
});
