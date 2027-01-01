import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { apiRequest } from "../lib/api.js";
import { parseInput } from "../lib/input.js";
import {
  anyResponseSchema,
  objectResponseSchema,
  runPanel,
  runPersonOnly,
  uuidSchema,
} from "./panel.js";
import { destructive, externalWrite, idempotentWrite, readOnly, register } from "./register.js";

export const TEAM_TOOL_NAMES = [
  "list_team",
  "invite_members",
  "change_member_role",
  "remove_member",
  "revoke_invitation",
] as const;

const MAX_INVITES = 20;
const BASE_PATH = "/v1/team";
/** OWNER is left out on purpose: handing the account over stays in the dashboard. */
const ASSIGNABLE_ROLES = ["ADMIN", "SUPERVISOR", "DEVELOPER", "AGENT", "BILLING"] as const;

const registerListTeam = (server: McpServer): void => {
  register(
    server,
    "list_team",
    "List the team: members with id, name, e-mail and role, plus pending invitations. Use a member id with assign_conversation, save_attendance_queue or change_member_role.",
    {},
    readOnly,
    async () =>
      runPanel(async () => ({
        data: await apiRequest(`${BASE_PATH}/overview`, { schema: objectResponseSchema }),
        message: "Team listed.",
      })),
  );
};

const inviteInput = {
  emails: z.array(z.string().email()).min(1).max(MAX_INVITES),
  role: z.enum(ASSIGNABLE_ROLES).default("AGENT"),
};

const registerInviteMembers = (server: McpServer): void => {
  register(
    server,
    "invite_members",
    "Invite people to the team by e-mail with one role (ADMIN, SUPERVISOR, DEVELOPER, AGENT or BILLING; AGENT when omitted). Each person gets an e-mail to join. Extra seats may change the bill. Needs a signed-in person (OAuth login); API keys are refused.",
    inviteInput,
    externalWrite,
    async (input) =>
      runPersonOnly(async () => {
        const invite = parseInput(z.object(inviteInput), input);
        const data = await apiRequest(`${BASE_PATH}/invitations`, {
          method: "POST",
          body: { emails: invite.emails, role: invite.role },
          schema: anyResponseSchema,
          retry: false,
        });
        return { data, message: `${invite.emails.length} invitation(s) sent as ${invite.role}.` };
      }),
  );
};

const registerChangeRole = (server: McpServer): void => {
  register(
    server,
    "change_member_role",
    "Change a member's role. Transferring ownership is not available here; it stays in the dashboard. Needs a signed-in person (OAuth login); API keys are refused.",
    { memberId: uuidSchema, role: z.enum(ASSIGNABLE_ROLES) },
    idempotentWrite,
    async (input) =>
      runPersonOnly(async () => {
        const memberId = parseInput(uuidSchema, input.memberId);
        const role = parseInput(z.enum(ASSIGNABLE_ROLES), input.role);
        const data = await apiRequest(`${BASE_PATH}/members/${memberId}/role`, {
          method: "PATCH",
          body: { role },
          schema: anyResponseSchema,
        });
        return { data, message: `Member ${memberId} is now ${role}.` };
      }),
  );
};

const registerRemoveMember = (server: McpServer): void => {
  register(
    server,
    "remove_member",
    "Remove a member from the team. They lose access at once; their conversations go back to nobody. Needs a signed-in person (OAuth login); API keys are refused.",
    { memberId: uuidSchema },
    destructive,
    async (input) =>
      runPersonOnly(async () => {
        const memberId = parseInput(uuidSchema, input.memberId);
        const data = await apiRequest(`${BASE_PATH}/members/${memberId}`, {
          method: "DELETE",
          schema: anyResponseSchema,
        });
        return { data, message: `Member ${memberId} removed.` };
      }),
  );
};

const registerRevokeInvitation = (server: McpServer): void => {
  register(
    server,
    "revoke_invitation",
    "Cancel a pending invitation so its link stops working. Needs a signed-in person (OAuth login); API keys are refused.",
    { invitationId: uuidSchema },
    destructive,
    async (input) =>
      runPersonOnly(async () => {
        const invitationId = parseInput(uuidSchema, input.invitationId);
        const data = await apiRequest(`${BASE_PATH}/invitations/${invitationId}`, {
          method: "DELETE",
          schema: anyResponseSchema,
        });
        return { data, message: `Invitation ${invitationId} revoked.` };
      }),
  );
};

export const registerTeamTools = (server: McpServer): void => {
  registerListTeam(server);
  registerInviteMembers(server);
  registerChangeRole(server);
  registerRemoveMember(server);
  registerRevokeInvitation(server);
};
