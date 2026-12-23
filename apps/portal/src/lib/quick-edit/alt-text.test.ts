import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimits } from "@/lib/rate-limit";

// The Claude API is another service; stand in for it.
const create = vi.hoisted(() => vi.fn());
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create };
  },
}));

const { ALT_TEXT_MAX, ALT_TEXTS_PER_HOUR, writeAltText } = await import("./alt-text");

const says = (text: string, stop_reason = "end_turn") => ({
  stop_reason,
  content: text ? [{ type: "text", text }] : [],
  usage: { input_tokens: 1000, output_tokens: 20 },
});
const write = () => writeAltText("acct", "gallery/photo-1/alt", Buffer.from("jpeg"));

beforeEach(() => {
  resetRateLimits();
  vi.stubEnv("ANTHROPIC_API_KEY", "test");
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  create.mockReset();
});

describe("writeAltText", () => {
  it("is what the model wrote, on one line and out of its quotation marks, with its cost logged", async () => {
    create.mockResolvedValue(says('"A red bike\n on a stand"'));
    expect(await write()).toBe("A red bike on a stand");
    // The field's own words in the contract.
    expect(create.mock.calls[0][0].system).toContain("it does not sell");
    expect(JSON.parse(vi.mocked(console.log).mock.calls[0][0])).toMatchObject({ event: "alt_text", accountId: "acct", input: 1000, output: 20, costUsd: 0.00011 });
  });

  it("asks once more for one that is too long, then goes without", async () => {
    create.mockResolvedValueOnce(says("x".repeat(ALT_TEXT_MAX + 1))).mockResolvedValueOnce(says("A red bike"));
    expect(await write()).toBe("A red bike");
    create.mockReset();
    create.mockResolvedValue(says("x".repeat(ALT_TEXT_MAX + 1)));
    expect(await write()).toBeNull();
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("is null when the model declines, says nothing, is cut off, or can't be reached", async () => {
    for (const answer of [says("I can't", "refusal"), says(""), says("A red", "max_tokens")]) {
      create.mockResolvedValueOnce(answer);
      expect(await write()).toBeNull();
    }
    create.mockRejectedValueOnce(new Error("no answer"));
    expect(await write()).toBeNull();
  });

  it("tries a call that failed once more by itself, and no more than once", async () => {
    // The client itself, so its own retry runs; only the network is stood in for.
    const { default: Client } = await vi.importActual<typeof import("@anthropic-ai/sdk")>("@anthropic-ai/sdk");
    const fetch = vi.fn<typeof globalThis.fetch>();
    const client = new Client({ apiKey: "test", fetch });
    create.mockImplementation((...args: Parameters<typeof client.messages.create>) => client.messages.create(...args));
    const timedOut = () => Promise.reject(new DOMException("aborted", "AbortError"));

    fetch.mockImplementationOnce(timedOut).mockImplementationOnce(async () => Response.json(says("A red bike")));
    expect(await write()).toBe("A red bike");
    expect(fetch).toHaveBeenCalledTimes(2);

    fetch.mockReset();
    fetch.mockImplementation(timedOut);
    expect(await write()).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("stops asking past the hour's limit", async () => {
    create.mockResolvedValue(says("A red bike"));
    for (let i = 0; i < ALT_TEXTS_PER_HOUR; i++) await write();
    expect(await write()).toBeNull();
    expect(create).toHaveBeenCalledTimes(ALT_TEXTS_PER_HOUR);
  });
});
