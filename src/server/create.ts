import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SERVER_NAME, SERVER_VERSION } from "../config.js";
import { registerAllPrompts } from "../prompts/index.js";
import { registerAllResources } from "../resources/index.js";
import { registerAllTools } from "../tools/index.js";
import { registerOperatorTools } from "../tools/operator.js";
import { STDIO_SURFACE_FALLBACK, toolProfileFromEnv, type ToolProfile } from "../tools/surface.js";
import { registerUiResources, type PanelLoader } from "../ui/resources.js";

export type ServerOptions = { loadPanel: PanelLoader; profile?: ToolProfile };

export const createServer = (options: ServerOptions): McpServer => {
  const profile = options.profile ?? toolProfileFromEnv(process.env, STDIO_SURFACE_FALLBACK);
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });
  registerAllTools(server, profile);
  if (profile.operatorTools) registerOperatorTools(server);
  registerAllResources(server, profile.broadcast);
  registerUiResources(server, options.loadPanel, profile);
  registerAllPrompts(server, profile);
  return server;
};
