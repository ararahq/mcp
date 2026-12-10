import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import type { z } from "zod";
import { failure, toolOutputSchema } from "../mcp/result.js";
import { titleFor } from "./titles.js";

export type { ToolAnnotations };

/** Account data only. No side effects. */
export const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
/** Adds something inside the account. Does not delete or message anyone. */
export const write = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
};
export const idempotentWrite = { ...write, idempotentHint: true };
/** Submits to a third party (Meta template review) without deleting. */
export const externalWrite = { ...write, openWorldHint: true };
/**
 * Sends a WhatsApp message. The send cannot be undone, and the recipient is
 * outside the account, so both destructive and open-world hints are true.
 */
export const messageSend = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: true,
};
/** Irreversible change inside the account: opt-out, delete, revoke, overwrite. */
export const destructive = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
  openWorldHint: false,
};
/** Irreversible account change that is not safe to repeat (new secret, new ledger row). */
export const destructiveOnce = { ...destructive, idempotentHint: false };
/** Turning an automation on can send WhatsApp messages to real people. */
export const destructiveOpen = { ...destructive, openWorldHint: true };

export type ToolHandler = (input: Record<string, unknown>) => Promise<unknown>;
export type ToolOptions = { gate?: () => Promise<void>; ui?: string; title?: string };

/**
 * Registers a tool with the shared output envelope. An optional [gate] runs before
 * the handler and refuses the call through the same structured failure envelope. An
 * optional [ui] resource URI links the tool to an MCP Apps panel. The title comes
 * from [options] or from the catalog in titles.ts.
 */
export const register = (
  server: McpServer,
  name: string,
  description: string,
  inputSchema: Record<string, z.ZodTypeAny>,
  annotations: ToolAnnotations,
  handler: ToolHandler,
  options: ToolOptions = {},
): void => {
  const { gate, ui } = options;
  const title = options.title ?? titleFor(name);
  const wrapped: ToolHandler =
    gate === undefined
      ? handler
      : async (input) => {
          try {
            await gate();
          } catch (error) {
            return failure(error);
          }
          return handler(input);
        };
  server.registerTool(
    name,
    {
      ...(title === undefined ? {} : { title }),
      description,
      inputSchema,
      outputSchema: toolOutputSchema,
      annotations: title === undefined ? annotations : { ...annotations, title },
      ...(ui === undefined ? {} : { _meta: { ui: { resourceUri: ui } } }),
    },
    wrapped as never,
  );
};
