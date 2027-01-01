import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "../lib/api.js";
import { AraraError } from "../lib/errors.js";
import { fakeServer, respondWith } from "./harness.js";
import { registerNumberTools } from "./numbers.js";

vi.mock("../lib/api.js", () => ({ apiRequest: vi.fn() }));
const mockedApi = vi.mocked(apiRequest);

describe("number tools", () => {
  const { server, call, tools } = fakeServer();
  registerNumberTools(server);
  beforeEach(() => mockedApi.mockReset());

  it("lists the numbers", async () => {
    respondWith(mockedApi, { data: [] });
    await call("list_numbers");
    expect(mockedApi).toHaveBeenCalledWith("/v1/organizations/me/numbers", expect.anything());
  });

  it("starts connecting an own number and points to the Meta sign-up", async () => {
    respondWith(mockedApi, { embedLink: "https://meta.example/signup" });
    const result = await call("connect_own_number", { contactNumber: "+5511999998888" });
    expect(mockedApi).toHaveBeenCalledWith(
      "/v1/whatsapp/onboarding/gupshup/start",
      expect.objectContaining({ body: { contactNumber: "+5511999998888" }, retry: false }),
    );
    expect(result.content[0]?.text).toContain("sign-up link");
  });

  it("marks the new number as a destructive open-world purchase", async () => {
    const hints = tools.get("request_new_number")?.config.annotations;
    expect(hints?.destructiveHint).toBe(true);
    expect(hints?.openWorldHint).toBe(true);
    expect(hints?.idempotentHint).toBe(false);

    respondWith(mockedApi, { state: "PAYMENT_REQUIRED", checkoutUrl: "https://pay.example" });
    await call("request_new_number", { areaCode: 11 });
    expect(mockedApi).toHaveBeenCalledWith(
      "/v1/onboarding/whatsapp/start",
      expect.objectContaining({ body: { areaCode: 11 }, retry: false }),
    );
  });

  it("hands over the checkout link when the number has to be paid first", async () => {
    const payment = {
      state: "PAYMENT_REQUIRED",
      checkoutUrl: "https://pay.example",
      priceCents: 1,
    };
    mockedApi.mockImplementationOnce((_path, options) =>
      Promise.resolve(options.schema.parse(options.accept?.(402, payment))),
    );
    const result = await call("request_new_number", { areaCode: 11 });
    expect(result.structuredContent.data).toEqual(payment);
    expect(result.content[0]?.text).toContain("https://pay.example");
  });

  it("refuses an area code that does not exist", async () => {
    const result = await call("request_new_number", { areaCode: 5 });
    expect(result.structuredContent.error?.code).toBe("INVALID_INPUT");
  });

  it("reads every connection side and turns a 404 into nothing in progress", async () => {
    const notFound = new AraraError("NOT_FOUND", "Not found", 404, false);
    respondWith(mockedApi, { status: "LIVE" });
    mockedApi.mockRejectedValueOnce(notFound).mockRejectedValueOnce(notFound);
    const result = await call("number_connection_status");
    expect(mockedApi).toHaveBeenNthCalledWith(
      1,
      "/v1/whatsapp/onboarding/gupshup/status",
      expect.anything(),
    );
    expect(result.structuredContent.data).toEqual({
      ownNumber: { status: "LIVE" },
      newNumber: null,
      progress: null,
    });
  });

  it("finishes the connection", async () => {
    respondWith(mockedApi, { status: "LIVE" });
    await call("finish_number_connection");
    expect(mockedApi).toHaveBeenCalledWith(
      "/v1/whatsapp/onboarding/gupshup/complete",
      expect.objectContaining({ method: "POST", retry: false }),
    );
  });
});
