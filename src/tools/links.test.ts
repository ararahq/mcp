import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "../lib/api.js";
import { fakeServer, respondWith } from "./harness.js";
import { registerLinkTools } from "./links.js";

vi.mock("../lib/api.js", () => ({ apiRequest: vi.fn() }));
const mockedApi = vi.mocked(apiRequest);

describe("link tools", () => {
  const { server, call } = fakeServer();
  registerLinkTools(server);
  beforeEach(() => mockedApi.mockReset());

  it("lists links and reads one by code", async () => {
    respondWith(mockedApi, { data: [] });
    await call("list_links", { page: 1, size: 10 });
    expect(mockedApi).toHaveBeenCalledWith("/v1/links?page=1&size=10", expect.anything());

    respondWith(mockedApi, { code: "xK4m2" });
    await call("get_link", { code: "xK4m2" });
    expect(mockedApi).toHaveBeenLastCalledWith("/v1/links/xK4m2", expect.anything());
  });

  it("creates a short link without retrying", async () => {
    respondWith(mockedApi, { code: "ab12" });
    await call("create_short_link", { url: "https://loja.example/promo", name: "Promo" });
    expect(mockedApi).toHaveBeenCalledWith(
      "/v1/short-links",
      expect.objectContaining({
        method: "POST",
        body: { url: "https://loja.example/promo", name: "Promo" },
        retry: false,
      }),
    );
  });

  it("builds the audience of one slice and refuses an unknown slice", async () => {
    respondWith(mockedApi, { phones: ["+5511999998888"] });
    await call("link_audience", { code: "xK4m2", slice: "clicked_no_reply" });
    expect(mockedApi).toHaveBeenCalledWith(
      "/v1/links/xK4m2/slices/clicked_no_reply/audience",
      expect.objectContaining({ method: "POST" }),
    );

    const result = await call("link_audience", { code: "xK4m2", slice: "everyone" });
    expect(result.structuredContent.error?.code).toBe("INVALID_INPUT");
  });
});
