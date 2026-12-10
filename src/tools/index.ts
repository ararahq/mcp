import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { apiRequest } from "../lib/api.js";
import { balanceSchema, identitySchema, planSchema } from "../lib/schemas.js";
import { execute } from "../mcp/result.js";
import { AUTOMATION_TOOL_NAMES, registerAutomationTools } from "./automations.js";
import { registerCampaignTools } from "./campaigns.js";
import { registerContactTools } from "./contacts.js";
import { OPERATOR_TOOL_NAMES } from "./operator.js";
import { readOnly, register } from "./register.js";
import { registerSendTools } from "./send.js";
import { FULL_PROFILE, type ToolProfile } from "./surface.js";
import { registerTemplateTools } from "./templates.js";

export const TOOL_NAMES = [
  "whoami",
  "send_whatsapp",
  "broadcast",
  "campaign_report",
  "check_status",
  "create_template",
  "save_contacts",
  "opt_out",
  "read_conversation",
  ...AUTOMATION_TOOL_NAMES,
] as const;

const registerWhoami = (server: McpServer): void => {
  register(
    server,
    "whoami",
    "Confirm who is authenticated, which organization will send, the current plan and the wallet balance. Call it before the first send of a session.",
    {},
    readOnly,
    async () =>
      execute(async () => {
        const [identity, plan, balance] = await Promise.all([
          apiRequest("/auth/me", { schema: identitySchema }),
          apiRequest("/v1/organizations/me/plan", { schema: planSchema }),
          apiRequest("/dashboard/wallet/balance", { schema: balanceSchema }),
        ]);
        const planName = typeof plan.current === "string" ? plan.current : "unknown";
        return {
          data: { identity, plan, balance },
          message: `Authenticated as ${identity.name} (${identity.email}) on plan ${planName}.`,
        };
      }),
  );
};

export const registerAllTools = (server: McpServer, profile: ToolProfile = FULL_PROFILE): void => {
  registerWhoami(server);
  registerSendTools(server, { broadcastAvailable: profile.broadcast });
  registerCampaignTools(server, { broadcast: profile.broadcast });
  registerTemplateTools(server);
  registerContactTools(server);
  registerAutomationTools(server);
};

/** Product tools for [profile], plus operator tools when that switch is on. */
export const exposedToolNames = (profile: ToolProfile): string[] => {
  const product = profile.broadcast
    ? [...TOOL_NAMES]
    : TOOL_NAMES.filter((name) => name !== "broadcast");
  return profile.operatorTools ? [...product, ...OPERATOR_TOOL_NAMES] : [...product];
};
