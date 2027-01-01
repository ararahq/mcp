import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { apiRequest } from "../lib/api.js";
import { AraraError } from "../lib/errors.js";
import { parseInput, queryOf } from "../lib/input.js";
import { jsonValueSchema } from "../lib/schemas.js";
import {
  anyResponseSchema,
  objectResponseSchema,
  pageSchema,
  runPanel,
  sizeSchema,
  uuidSchema,
} from "./panel.js";
import {
  destructive,
  destructiveOpen,
  idempotentWrite,
  readOnly,
  register,
  write,
} from "./register.js";

export const ATTENDANCE_TOOL_NAMES = [
  "list_conversations",
  "assign_conversation",
  "close_conversation",
  "list_attendance_queues",
  "save_attendance_queue",
  "delete_attendance_queue",
  "get_attendance_settings",
  "update_attendance_settings",
] as const;

const MAX_QUEUE_NAME = 60;
const MAX_SEARCH = 120;
const MAX_TEXT = 1000;
const ATTENTION_FILTERS = ["waiting", "mine", "unassigned", "closed"] as const;
/** What each one is on the API, whose own `attention` only knows NO_HUMAN. */
const ATTENTION_QUERY: Record<(typeof ATTENTION_FILTERS)[number], Record<string, string>> = {
  waiting: { attention: "NO_HUMAN" },
  mine: { assignee: "me" },
  unassigned: { assignee: "UNASSIGNED" },
  closed: { status: "CLOSED" },
};
const ATTENDANCE_MODES = ["TEAM", "MENU", "BRAIN_AUTO", "BRAIN_SUGGEST"] as const;

/** Customer-facing changes: switching to an AI mode makes the AI answer real people. */
const settingsWrite = { ...idempotentWrite, openWorldHint: true };

const listInput = {
  attention: z.enum(ATTENTION_FILTERS).optional(),
  assignee: z.string().trim().min(1).max(MAX_SEARCH).optional(),
  queue: z.string().trim().min(1).max(MAX_SEARCH).optional(),
  numberId: uuidSchema.optional(),
  search: z.string().trim().min(1).max(MAX_SEARCH).optional(),
  page: pageSchema,
  size: sizeSchema,
};

const registerListConversations = (server: McpServer): void => {
  register(
    server,
    "list_conversations",
    "List the team inbox, newest activity first: who wrote, last message, status, assignee and queue. Closed conversations only show with attention closed. Filter by attention (waiting for a first human reply, mine, unassigned, closed), assignee user id, queue id (or NONE), number id or a name/phone search. Use the conversation id with assign_conversation or close_conversation.",
    listInput,
    readOnly,
    async (input) =>
      runPanel(async () => {
        const filters = parseInput(z.object(listInput), input);
        const attention = filters.attention === undefined ? {} : ATTENTION_QUERY[filters.attention];
        if (attention.assignee !== undefined && filters.assignee !== undefined) {
          throw new AraraError("INVALID_INPUT", "Use attention or assignee, not both.", 400, false);
        }
        const query = queryOf({
          ...attention,
          ...(filters.assignee === undefined ? {} : { assignee: filters.assignee }),
          queue: filters.queue,
          numberId: filters.numberId,
          q: filters.search,
          page: filters.page,
          size: filters.size,
        });
        const data = await apiRequest(`/v1/conversations${query}`, { schema: anyResponseSchema });
        return { data, message: "Conversations listed." };
      }),
  );
};

const registerAssignConversation = (server: McpServer): void => {
  register(
    server,
    "assign_conversation",
    "Give a conversation to a team member, or take it back to nobody with userId null. Get member ids from list_team.",
    { conversationId: uuidSchema, userId: uuidSchema.nullable() },
    idempotentWrite,
    async (input) =>
      runPanel(async () => {
        const conversationId = parseInput(uuidSchema, input.conversationId);
        const userId = parseInput(uuidSchema.nullable(), input.userId);
        const data = await apiRequest(`/v1/conversations/${conversationId}/assignee`, {
          method: "PATCH",
          body: { userId },
          schema: objectResponseSchema,
        });
        const who = userId === null ? "nobody" : userId;
        return { data, message: `Conversation ${conversationId} assigned to ${who}.` };
      }),
  );
};

const registerCloseConversation = (server: McpServer): void => {
  register(
    server,
    "close_conversation",
    "Close the open attendance of a conversation. If the satisfaction survey is on, the customer receives it. The conversation opens again when the customer writes back.",
    { conversationId: uuidSchema },
    destructiveOpen,
    async (input) =>
      runPanel(async () => {
        const conversationId = parseInput(uuidSchema, input.conversationId);
        const data = await apiRequest(`/v1/conversations/${conversationId}/close`, {
          method: "POST",
          schema: objectResponseSchema,
          retry: false,
        });
        return { data, message: `Conversation ${conversationId} closed.` };
      }),
  );
};

const registerListQueues = (server: McpServer): void => {
  register(
    server,
    "list_attendance_queues",
    "List the attendance queues (sectors) with their members and whether each is confidential.",
    {},
    readOnly,
    async () =>
      runPanel(async () => ({
        data: await apiRequest("/v1/attendance/queues", { schema: anyResponseSchema }),
        message: "Queues listed.",
      })),
  );
};

const queueInput = {
  queueId: uuidSchema.optional(),
  name: z.string().trim().min(1).max(MAX_QUEUE_NAME),
  memberIds: z.array(uuidSchema).max(200).optional(),
  confidential: z.boolean().optional(),
};

const queueMembersSchema = z.object({
  data: z.array(
    z.looseObject({ id: z.string(), members: z.array(z.looseObject({ userId: z.string() })) }),
  ),
});

/** A replace without memberIds would leave the queue empty, so the current members are sent back. */
const currentMemberIds = async (queueId: string): Promise<string[] | undefined> => {
  const queues = await apiRequest("/v1/attendance/queues", { schema: queueMembersSchema });
  return queues.data.find((queue) => queue.id === queueId)?.members.map((member) => member.userId);
};

const registerSaveQueue = (server: McpServer): void => {
  register(
    server,
    "save_attendance_queue",
    "Create a queue (sector) or, with queueId, rename it or replace its members and confidentiality; what is left out is kept. A confidential queue is visible only to its members. Member ids come from list_team.",
    queueInput,
    write,
    async (input) =>
      runPanel(async () => {
        const queue = parseInput(z.object(queueInput), input);
        const memberIds =
          queue.memberIds ??
          (queue.queueId === undefined ? undefined : await currentMemberIds(queue.queueId));
        const body = {
          name: queue.name,
          ...(memberIds === undefined ? {} : { memberIds }),
          ...(queue.confidential === undefined ? {} : { confidential: queue.confidential }),
        };
        const path =
          queue.queueId === undefined
            ? "/v1/attendance/queues"
            : `/v1/attendance/queues/${queue.queueId}`;
        const data = await apiRequest(path, {
          method: queue.queueId === undefined ? "POST" : "PUT",
          body,
          schema: objectResponseSchema,
          retry: false,
        });
        return { data, message: `Queue "${queue.name}" saved.` };
      }),
  );
};

const registerDeleteQueue = (server: McpServer): void => {
  register(
    server,
    "delete_attendance_queue",
    "Delete a queue. Its conversations stay in the inbox without a queue.",
    { queueId: uuidSchema },
    destructive,
    async (input) =>
      runPanel(async () => {
        const queueId = parseInput(uuidSchema, input.queueId);
        await apiRequest(`/v1/attendance/queues/${queueId}`, {
          method: "DELETE",
          schema: anyResponseSchema,
        });
        return { data: { deleted: true, queueId }, message: `Queue ${queueId} deleted.` };
      }),
  );
};

const registerGetSettings = (server: McpServer): void => {
  register(
    server,
    "get_attendance_settings",
    "Read how incoming conversations are handled: mode (TEAM, MENU, BRAIN_AUTO, BRAIN_SUGGEST), menu, business hours, out-of-hours message, protocol, auto close and satisfaction survey. Pass numberId for one number's settings.",
    { numberId: uuidSchema.optional() },
    readOnly,
    async (input) =>
      runPanel(async () => {
        const numberId = parseInput(uuidSchema.optional(), input.numberId);
        const data = await apiRequest(`/v1/attendance/settings${queryOf({ numberId })}`, {
          schema: objectResponseSchema,
        });
        return { data, message: "Attendance settings read." };
      }),
  );
};

const settingsInput = {
  numberId: uuidSchema.optional(),
  mode: z.enum(ATTENDANCE_MODES).optional(),
  outOfHoursMessage: z.string().max(MAX_TEXT).optional(),
  businessHours: z.record(z.string(), jsonValueSchema).optional(),
  menu: z.record(z.string(), jsonValueSchema).optional(),
  protocolEnabled: z.boolean().optional(),
  autoCloseAfterMinutes: z.number().int().positive().nullable().optional(),
  reopenGraceMinutes: z.number().int().nonnegative().optional(),
  surveyEnabled: z.boolean().optional(),
  surveyQuestion: z.string().max(MAX_TEXT).nullable().optional(),
};

const currentSettingsSchema = z.looseObject({
  mode: z.string(),
  menu: z.record(z.string(), jsonValueSchema).nullish(),
  businessHours: z.looseObject({ days: z.array(jsonValueSchema).nullish() }).nullish(),
  outOfHoursMessage: z.string().nullish(),
});

/**
 * The write replaces mode, menu, business hours and the out of hours message as a whole, so what
 * the caller left out is sent back as it is. Stored days without a message are refused by the API,
 * and leaving them out keeps the same default week.
 */
const keptSettings = (current: z.infer<typeof currentSettingsSchema>): Record<string, unknown> => {
  const { mode, menu, businessHours, outOfHoursMessage } = current;
  const hasDays = (businessHours?.days?.length ?? 0) > 0;
  const keepHours = businessHours && (Boolean(outOfHoursMessage) || !hasDays);
  return {
    mode,
    ...(menu ? { menu } : {}),
    ...(keepHours ? { businessHours } : {}),
    ...(outOfHoursMessage ? { outOfHoursMessage } : {}),
  };
};

const registerUpdateSettings = (server: McpServer): void => {
  register(
    server,
    "update_attendance_settings",
    "Change how incoming conversations are handled. Send only the fields to change; the rest is kept. With numberId the protocol and survey fields are ignored, they belong to the account. mode TEAM routes to people, MENU answers with a menu, BRAIN_AUTO lets the AI agent answer customers, BRAIN_SUGGEST only drafts replies. Read get_attendance_settings first to keep the shape of menu and businessHours. The survey needs the protocol on and a question.",
    settingsInput,
    settingsWrite,
    async (input) =>
      runPanel(async () => {
        const { numberId, ...changes } = parseInput(z.object(settingsInput), input);
        const changed = Object.fromEntries(
          Object.entries(changes).filter(([, value]) => value !== undefined),
        );
        const path = `/v1/attendance/settings${queryOf({ numberId })}`;
        const current = await apiRequest(path, { schema: currentSettingsSchema });
        const body = { ...keptSettings(current), ...changed };
        const data = await apiRequest(path, {
          method: "PUT",
          body,
          schema: objectResponseSchema,
        });
        return {
          data,
          message: `Attendance settings updated: ${Object.keys(changed).join(", ") || "nothing"}.`,
        };
      }),
  );
};

export const registerAttendanceTools = (server: McpServer): void => {
  registerListConversations(server);
  registerAssignConversation(server);
  registerCloseConversation(server);
  registerListQueues(server);
  registerSaveQueue(server);
  registerDeleteQueue(server);
  registerGetSettings(server);
  registerUpdateSettings(server);
};
