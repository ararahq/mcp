import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CRM_ANSWER_TTL_MS,
  CRM_CHECK_TIMEOUT_MS,
  clearCrmTeamCache,
  isCrmTeamBearer,
  isCrmTeamMember,
} from "../lib/crm-team.js";
import { apiRequest } from "../lib/api.js";
import { AraraError } from "../lib/errors.js";
import { policyFromEnv } from "./policy.js";
import { createWebHandler } from "./web.js";

vi.mock("../lib/api.js", () => ({ apiRequest: vi.fn() }));
const mockedApi = vi.mocked(apiRequest);

const policy = policyFromEnv({ MCP_ALLOWED_HOSTS: "mcp.test", ARARA_API_URL: "https://api.test" });
const handler = createWebHandler({ policy, loadPanel: () => Promise.resolve("<p></p>") });

const rpc = async (method: string, params: Record<string, unknown> = {}): Promise<string> => {
  const response = await handler(
    new Request("https://mcp.test/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: "Bearer good",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  return response.text();
};

const member = () => mockedApi.mockResolvedValue({ vendedor: { nome: "Alcides" } });
const customer = () =>
  mockedApi.mockRejectedValue(new AraraError("CRM_FORBIDDEN", "no", 403, false));

describe("CRM tools on the hosted connector", () => {
  const originalFetch = globalThis.fetch;
  beforeEach(() => {
    clearCrmTeamCache();
    mockedApi.mockReset();
    globalThis.fetch = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ name: "A", email: "a@ararahq.com" }))),
    );
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.useRealTimers();
  });

  it("lists them for the team and asks the API once within the TTL", async () => {
    member();
    expect(await rpc("tools/list")).toContain("crm_set_next_steps");
    expect(await rpc("tools/list")).toContain("crm_log_activity");
    expect(mockedApi).toHaveBeenCalledTimes(1);
  });

  it("hides them from a customer and keeps the rest", async () => {
    customer();
    const tools = await rpc("tools/list");
    expect(tools).not.toContain("crm_");
    expect(tools).toContain("send_whatsapp");
    expect(await rpc("tools/call", { name: "crm_list_accounts", arguments: {} })).toContain(
      "not found",
    );
  });

  it("does not check on requests that cannot reach a CRM tool", async () => {
    member();
    await rpc("resources/list");
    await rpc("tools/call", { name: "nope", arguments: {} });
    expect(mockedApi).not.toHaveBeenCalled();
  });

  it("hides them when the check fails", async () => {
    mockedApi.mockRejectedValue(new AraraError("UPSTREAM_ERROR", "down", 503, true));
    expect(await rpc("tools/list")).not.toContain("crm_");
  });

  it("hides them when the check is too slow", async () => {
    vi.useFakeTimers();
    mockedApi.mockReturnValue(new Promise(() => undefined));
    const answer = isCrmTeamMember();
    await vi.advanceTimersByTimeAsync(CRM_CHECK_TIMEOUT_MS);
    expect(await answer).toBe(false);
  });

  it("keeps one answer per bearer and asks again after the TTL", async () => {
    vi.useFakeTimers();
    member();
    expect(await isCrmTeamBearer("seller")).toBe(true);
    customer();
    expect(await isCrmTeamBearer("customer")).toBe(false);
    expect(await isCrmTeamBearer("seller")).toBe(true);
    await vi.advanceTimersByTimeAsync(CRM_ANSWER_TTL_MS + 1);
    expect(await isCrmTeamBearer("seller")).toBe(false);
  });
});
