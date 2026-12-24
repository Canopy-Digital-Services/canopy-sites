import { describe, expect, it } from "vitest";
import { contactOf } from "./submission-contact";

const field = (name: string, type: string, options: unknown = null) => ({ name, type, options });

describe("contactOf", () => {
  it("takes the first answered question of each type", () => {
    const fields = [
      field("home", "PHONE"),
      field("mobile", "PHONE"),
      field("who", "NAME"),
      field("email", "EMAIL"),
      field("other", "EMAIL"),
    ];
    expect(
      contactOf(fields, {
        home: { number: "" },
        mobile: { number: "+12015550123", extension: "4" },
        who: { first: "Ann", last: "Lee" },
        email: " Ann@Example.com ",
        other: "b@example.com",
      })
    ).toEqual({ name: "Ann Lee", email: "ann@example.com", phone: "+12015550123" });
  });

  it("keeps nothing where there is no usable answer", () => {
    const fields = [field("email", "EMAIL"), field("phone", "PHONE"), field("text", "TEXT")];
    expect(contactOf(fields, { email: "not an address", phone: { number: "call me" }, text: "Ann" })).toEqual({
      name: null,
      email: null,
      phone: null,
    });
  });
});
