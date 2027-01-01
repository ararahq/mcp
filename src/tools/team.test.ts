import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "../lib/api.js";
import { AraraError } from "../lib/errors.js";
import { fakeServer, respondWith } from "./harness.js";
import { registerTeamTools } from "./team.js";

vi.mock("../lib/api.js", () => ({ apiRequest: vi.fn() }));
const mockedApi = vi.mocked(apiRequest);

const MEMBER = "7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

describe("team tools", () => {
  const { server, call, tools } = fakeServer();
  registerTeamTools(server);
  beforeEach(() => mockedApi.mockReset());

  it("lists the team", async () => {
    respondWith(mockedApi, { members: [], invitations: [] });
    await call("list_team");
    expect(mockedApi).toHaveBeenCalledWith("/v1/team/overview", expect.anything());
  });

  it("invites as AGENT when no role is given", async () => {
    respondWith(mockedApi, { invited: 1 });
    await call("invite_members", { emails: ["ana@empresa.com.br"] });
    expect(mockedApi).toHaveBeenCalledWith(
      "/v1/team/invitations",
      expect.objectContaining({
        body: { emails: ["ana@empresa.com.br"], role: "AGENT" },
        retry: false,
      }),
    );
  });

  it("never offers OWNER, so ownership cannot be handed over from here", async () => {
    const result = await call("change_member_role", { memberId: MEMBER, role: "OWNER" });
    expect(result.structuredContent.error?.code).toBe("INVALID_INPUT");
    expect(mockedApi).not.toHaveBeenCalled();
    expect([...tools.keys()].some((name) => name.includes("transfer"))).toBe(false);
  });

  it("changes a role and removes a member", async () => {
    respondWith(mockedApi, { role: "SUPERVISOR" });
    await call("change_member_role", { memberId: MEMBER, role: "SUPERVISOR" });
    expect(mockedApi).toHaveBeenCalledWith(
      `/v1/team/members/${MEMBER}/role`,
      expect.objectContaining({ method: "PATCH", body: { role: "SUPERVISOR" } }),
    );

    respondWith(mockedApi, { removed: true });
    await call("remove_member", { memberId: MEMBER });
    expect(mockedApi).toHaveBeenLastCalledWith(
      `/v1/team/members/${MEMBER}`,
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it.each(["DASHBOARD_ONLY", "FORBIDDEN"])(
    "asks for a signed-in person when a team write answers %s",
    async (code) => {
      mockedApi.mockRejectedValueOnce(new AraraError(code, "no", 403, false));
      const result = await call("remove_member", { memberId: MEMBER });
      expect(result.structuredContent.error?.code).toBe("SIGN_IN_REQUIRED");
      expect(result.content[0]?.text).not.toContain("ADMIN");
    },
  );

  it("revokes an invitation", async () => {
    respondWith(mockedApi, "");
    await call("revoke_invitation", { invitationId: MEMBER });
    expect(mockedApi).toHaveBeenCalledWith(
      `/v1/team/invitations/${MEMBER}`,
      expect.objectContaining({ method: "DELETE" }),
    );
  });
});
