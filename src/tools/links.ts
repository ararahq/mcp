import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { apiRequest } from "../lib/api.js";
import { parseInput, queryOf } from "../lib/input.js";
import { anyResponseSchema, pageSchema, runPanel, sizeSchema } from "./panel.js";
import { readOnly, register, write } from "./register.js";

export const LINK_TOOL_NAMES = [
  "list_links",
  "get_link",
  "create_short_link",
  "link_audience",
] as const;

const MAX_URL = 2048;
const MAX_LINK_NAME = 120;
const MAX_CODE = 64;
const LINK_SLICES = ["clicked", "clicked_no_reply", "not_clicked"] as const;
const codeSchema = z.string().trim().min(1).max(MAX_CODE);

const registerListLinks = (server: McpServer): void => {
  register(
    server,
    "list_links",
    "List tracked links sent in messages and campaigns with their total clicks.",
    { page: pageSchema, size: sizeSchema },
    readOnly,
    async (input) =>
      runPanel(async () => {
        const page = parseInput(pageSchema, input.page);
        const size = parseInput(sizeSchema, input.size);
        const data = await apiRequest(`/v1/links${queryOf({ page, size })}`, {
          schema: anyResponseSchema,
        });
        return { data, message: "Links listed." };
      }),
  );
};

const registerGetLink = (server: McpServer): void => {
  register(
    server,
    "get_link",
    "Read one tracked link by code: clicks by day, device and place, who clicked, and how many clicked without replying or never clicked.",
    { code: codeSchema },
    readOnly,
    async (input) =>
      runPanel(async () => {
        const code = parseInput(codeSchema, input.code);
        const data = await apiRequest(`/v1/links/${encodeURIComponent(code)}`, {
          schema: anyResponseSchema,
        });
        return { data, message: `Link ${code} read.` };
      }),
  );
};

const shortLinkInput = {
  url: z.string().url().max(MAX_URL),
  name: z.string().trim().min(1).max(MAX_LINK_NAME).optional(),
};

const registerCreateShortLink = (server: McpServer): void => {
  register(
    server,
    "create_short_link",
    "Create a short tracked link to a destination URL, to put in a message and count clicks.",
    shortLinkInput,
    write,
    async (input) =>
      runPanel(async () => {
        const link = parseInput(z.object(shortLinkInput), input);
        const data = await apiRequest("/v1/short-links", {
          method: "POST",
          body: { url: link.url, ...(link.name === undefined ? {} : { name: link.name }) },
          schema: anyResponseSchema,
          retry: false,
        });
        return { data, message: `Short link created for ${link.url}.` };
      }),
  );
};

const registerLinkAudience = (server: McpServer): void => {
  register(
    server,
    "link_audience",
    "Turn one slice of a tracked link (clicked, clicked_no_reply, not_clicked) into a list of phones, ready for a follow-up message or campaign.",
    { code: codeSchema, slice: z.enum(LINK_SLICES) },
    write,
    async (input) =>
      runPanel(async () => {
        const code = parseInput(codeSchema, input.code);
        const slice = parseInput(z.enum(LINK_SLICES), input.slice);
        const data = await apiRequest(
          `/v1/links/${encodeURIComponent(code)}/slices/${slice}/audience`,
          { method: "POST", schema: anyResponseSchema },
        );
        return { data, message: `Audience "${slice}" of link ${code} ready.` };
      }),
  );
};

export const registerLinkTools = (server: McpServer): void => {
  registerListLinks(server);
  registerGetLink(server);
  registerCreateShortLink(server);
  registerLinkAudience(server);
};
