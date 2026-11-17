// Regression: Slack interactive/system DM auth must honor pairing when allowFrom is empty.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SlackMonitorContext } from "./context.js";

const readChannelIngressStoreAllowFromForDmPolicyMock = vi.hoisted(() => vi.fn());

vi.mock("openclaw/plugin-sdk/channel-ingress-runtime", async () => {
  const actual = await vi.importActual<
    typeof import("openclaw/plugin-sdk/channel-ingress-runtime")
  >("openclaw/plugin-sdk/channel-ingress-runtime");
  return {
    ...actual,
    readChannelIngressStoreAllowFromForDmPolicy: (...args: unknown[]) =>
      readChannelIngressStoreAllowFromForDmPolicyMock(...args),
  };
});

describe("Slack DM interactive/system auth pairing bypass regression", () => {
  let authorizeSlackSystemEventSender: typeof import("./auth.js").authorizeSlackSystemEventSender;
  let clearSlackAllowFromCacheForTest: typeof import("./auth.js").clearSlackAllowFromCacheForTest;

  beforeAll(async () => {
    ({ authorizeSlackSystemEventSender, clearSlackAllowFromCacheForTest } =
      await import("./auth.js"));
  });

  beforeEach(() => {
    clearSlackAllowFromCacheForTest();
    readChannelIngressStoreAllowFromForDmPolicyMock.mockReset();
    readChannelIngressStoreAllowFromForDmPolicyMock.mockResolvedValue([]);
  });

  function makeCtx(overrides?: { dmPolicy?: string; allowFrom?: string[] }) {
    return {
      allowFrom: overrides?.allowFrom ?? [],
      accountId: "main",
      dmPolicy: overrides?.dmPolicy ?? "pairing",
      dmEnabled: true,
      allowNameMatching: false,
      channelsConfig: {},
      channelsConfigKeys: [],
      defaultRequireMention: true,
      isChannelAllowed: () => true,
      resolveUserName: async () => ({}),
      resolveChannelName: async () => ({ name: "dm", type: "im" as const }),
    } as unknown as SlackMonitorContext;
  }

  it("denies unpaired DM interactive click under default pairing + empty allowFrom", async () => {
    const result = await authorizeSlackSystemEventSender({
      ctx: makeCtx({ dmPolicy: "pairing", allowFrom: [] }),
      senderId: "U_ATTACKER",
      channelId: "D_ATTACKER",
      expectedSenderId: "U_ATTACKER",
      interactiveEvent: true,
    });
    expect(result).toEqual({
      allowed: false,
      reason: "sender-not-allowlisted",
      channelType: "im",
      channelName: "dm",
    });
  });

  it("denies unpaired DM reaction/system event under default pairing + empty allowFrom", async () => {
    const result = await authorizeSlackSystemEventSender({
      ctx: makeCtx({ dmPolicy: "pairing", allowFrom: [] }),
      senderId: "U_ATTACKER",
      channelId: "D_ATTACKER",
    });
    expect(result).toEqual({
      allowed: false,
      reason: "sender-not-allowlisted",
      channelType: "im",
      channelName: "dm",
    });
  });

  it("allows paired/store sender for DM interactive under pairing + empty config allowFrom", async () => {
    readChannelIngressStoreAllowFromForDmPolicyMock.mockResolvedValue(["U_OWNER"]);
    const result = await authorizeSlackSystemEventSender({
      ctx: makeCtx({ dmPolicy: "pairing", allowFrom: [] }),
      senderId: "U_OWNER",
      channelId: "D_OWNER",
      expectedSenderId: "U_OWNER",
      interactiveEvent: true,
    });
    expect(result).toEqual({
      allowed: true,
      channelType: "im",
      channelName: "dm",
    });
  });

  it("denies unpaired attacker when allowFrom has owner only", async () => {
    const result = await authorizeSlackSystemEventSender({
      ctx: makeCtx({ dmPolicy: "pairing", allowFrom: ["U_OWNER"] }),
      senderId: "U_ATTACKER",
      channelId: "D_ATTACKER",
      expectedSenderId: "U_ATTACKER",
      interactiveEvent: true,
    });
    expect(result.allowed).toBe(false);
  });

  it("allows DM interactive when dmPolicy=open and allowFrom includes wildcard", async () => {
    const result = await authorizeSlackSystemEventSender({
      ctx: makeCtx({ dmPolicy: "open", allowFrom: ["*"] }),
      senderId: "U_ANYONE",
      channelId: "D_ANY",
      expectedSenderId: "U_ANYONE",
      interactiveEvent: true,
    });
    expect(result).toEqual({
      allowed: true,
      channelType: "im",
      channelName: "dm",
    });
  });

  it("denies DM interactive when dmPolicy=open but allowFrom lacks wildcard", async () => {
    const result = await authorizeSlackSystemEventSender({
      ctx: makeCtx({ dmPolicy: "open", allowFrom: [] }),
      senderId: "U_ANYONE",
      channelId: "D_ANY",
      expectedSenderId: "U_ANYONE",
      interactiveEvent: true,
    });
    expect(result.allowed).toBe(false);
  });
});
