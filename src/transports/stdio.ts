import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { isCrmTeamMember } from "../lib/crm-team.js";
import { createServer } from "../server/create.js";
import { STDIO_SURFACE_FALLBACK, toolProfileFromEnv } from "../tools/surface.js";
import { loadPanelFromDisk } from "../ui/panel-files.js";

export const runStdio = async (): Promise<void> => {
  const server = createServer({
    loadPanel: loadPanelFromDisk(),
    profile: toolProfileFromEnv(process.env, STDIO_SURFACE_FALLBACK),
    crmTeam: await isCrmTeamMember(),
  });
  await server.connect(new StdioServerTransport());
};
