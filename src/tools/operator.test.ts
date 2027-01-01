import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "../lib/api.js";
import { fakeServer, respondWith } from "./harness.js";
import { registerOperatorTools } from "./operator.js";

vi.mock("../lib/api.js", () => ({ apiRequest: vi.fn() }));
vi.mock("../lib/operator-access.js", () => ({ assertOperatorAllowed: vi.fn() }));
const mockedApi = vi.mocked(apiRequest);

describe("api key tools", () => {
  const { server, call } = fakeServer();
  registerOperatorTools(server);
  beforeEach(() => mockedApi.mockReset());

  it.each([
    ["SEND", "SEND"],
    ["READ", "READ"],
    ["SEND_ONLY", "SEND"],
  ])("creates a %s key with the scope the API knows", async (asked, sent) => {
    respondWith(mockedApi, { plainTextKey: "example" });
    await call("create_api_key", { name: "Loja", scope: asked });
    expect(mockedApi).toHaveBeenCalledWith(
      "/v1/api-keys",
      expect.objectContaining({ body: { name: "Loja", scope: sent }, retry: false }),
    );
  });

  it("lists the last four characters and permissions, never other fields", async () => {
    respondWith(mockedApi, [
      { id: "k1", lastFour: "abcd", permissions: ["READ"], expired: false, extra: "no" },
    ]);
    const result = await call("list_api_keys");
    expect(result.structuredContent.data).toEqual([
      { id: "k1", lastFour: "abcd", permissions: ["READ"], expired: false },
    ]);
  });
});
