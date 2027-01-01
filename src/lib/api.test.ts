import axios from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { runWithAccessToken } from "../auth/context.js";
import { apiRequest } from "./api.js";

const refusal = (code: string, retryAfter?: string) =>
  new axios.AxiosError("limited", "ERR_BAD_RESPONSE", undefined, undefined, {
    status: 429,
    data: { error: { code, message: "Wait.", details: {} } },
    headers: retryAfter === undefined ? {} : { "retry-after": retryAfter },
    statusText: "Too Many Requests",
    config: {},
  } as never);

const send = () =>
  runWithAccessToken("test-token", () =>
    apiRequest("/v1/messages", {
      method: "POST",
      body: {},
      schema: z.unknown(),
      idempotencyKey: "key-1",
    }),
  );

describe("apiRequest accepted refusals", () => {
  afterEach(() => vi.restoreAllMocks());

  const paymentRequired = new axios.AxiosError("pay", "ERR_BAD_REQUEST", undefined, undefined, {
    status: 402,
    data: { state: "PAYMENT_REQUIRED" },
    headers: {},
    statusText: "Payment Required",
    config: {},
  } as never);

  it("returns the body of a refusal the caller accepts", async () => {
    vi.spyOn(axios, "request").mockRejectedValue(paymentRequired);
    const result = runWithAccessToken("test-token", () =>
      apiRequest("/x", {
        method: "POST",
        schema: z.object({ state: z.string() }),
        accept: (status, body) => (status === 402 ? body : undefined),
      }),
    );
    await expect(result).resolves.toEqual({ state: "PAYMENT_REQUIRED" });
  });
});

describe("apiRequest retries", () => {
  afterEach(() => vi.restoreAllMocks());

  it("does not retry the marketing frequency limit", async () => {
    const request = vi
      .spyOn(axios, "request")
      .mockRejectedValue(refusal("MARKETING_FREQUENCY_EXCEEDED"));
    await expect(send()).rejects.toMatchObject({ code: "MARKETING_FREQUENCY_EXCEEDED" });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("hands back a limit that asks for hours instead of retrying early", async () => {
    const request = vi
      .spyOn(axios, "request")
      .mockRejectedValue(refusal("SEND_RATE_LIMITED", "3600"));
    await expect(send()).rejects.toMatchObject({ retryAfterSeconds: 3600 });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("still retries a short rate limit with the same key", async () => {
    const request = vi
      .spyOn(axios, "request")
      .mockRejectedValueOnce(refusal("RATE_LIMIT_EXCEEDED", "0"))
      .mockResolvedValueOnce({ data: { ok: true } });
    await expect(send()).resolves.toEqual({ ok: true });
    expect(request).toHaveBeenCalledTimes(2);
  });
});
