import { randomUUID } from "node:crypto";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { apiRequest } from "../lib/api.js";
import { parseInput, queryOf } from "../lib/input.js";
import { anyResponseSchema, pageSchema, runPanel, sizeSchema, uuidSchema } from "./panel.js";
import { destructive, destructiveOpen, externalWrite, readOnly, register } from "./register.js";
import { e164Schema, variablesSchema } from "./send.js";

export const REMINDER_TOOL_NAMES = [
  "schedule_reminders",
  "list_reminders",
  "cancel_reminder",
  "get_reminder_rules",
  "set_reminder_rules",
] as const;

const MAX_REMINDERS_PER_CALL = 1000;
const MAX_NAME = 255;
const MAX_SPECIALTY = 80;
const MAX_EXTERNAL_ID = 255;
const MAX_RULES = 12;
const MAX_DAYS_BEFORE = 30;
const RULE_KINDS = ["CONFIRMATION", "REMINDER", "PREPARATION"] as const;
const BASE_PATH = "/v1/appointments";
const APPOINTMENT_TYPES = ["CONSULTA", "EXAME", "PROCEDIMENTO"] as const;
const APPOINTMENT_STATUSES = [
  "SCHEDULED",
  "REMINDED",
  "CONFIRMED",
  "CANCELLED",
  "NO_SHOW",
  "RESCHEDULE_REQUESTED",
] as const;
const RULE_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const appointmentSchema = z.object({
  patientName: z.string().trim().min(1).max(MAX_NAME),
  patientPhone: e164Schema,
  scheduledAt: z.string().datetime({ offset: true }),
  templateName: z.string().trim().min(1).optional(),
  variables: variablesSchema.optional(),
  reminderOffsetMinutes: z.number().int().positive().optional(),
  externalId: z.string().trim().min(1).max(MAX_EXTERNAL_ID).optional(),
  appointmentType: z.enum(APPOINTMENT_TYPES).optional(),
  specialty: z.string().trim().min(1).max(MAX_SPECIALTY).optional(),
});
const appointmentsSchema = z.array(appointmentSchema).min(1).max(MAX_REMINDERS_PER_CALL);

const registerScheduleReminders = (server: McpServer): void => {
  register(
    server,
    "schedule_reminders",
    "Schedule appointments so their WhatsApp reminders go out on time (up to 1000 per call). scheduledAt is ISO 8601 with offset (2026-12-20T14:30:00-03:00) and must be in the future. Without templateName the account's reminder rules decide what is sent and when; with it, reminderOffsetMinutes sets how long before. externalId lets your system find the appointment again. The patient answers confirm, cancel or ask to reschedule.",
    { appointments: appointmentsSchema },
    externalWrite,
    async (input) =>
      runPanel(async () => {
        const appointments = parseInput(appointmentsSchema, input.appointments);
        const [first] = appointments;
        const single = appointments.length === 1 && first !== undefined;
        const data = await apiRequest(single ? BASE_PATH : `${BASE_PATH}/batch`, {
          method: "POST",
          body: single ? first : { appointments },
          schema: anyResponseSchema,
          // The single route requires the key; the batch one does not read it, so it is not retried.
          ...(single ? { idempotencyKey: randomUUID() } : { retry: false }),
        });
        return { data, message: `${appointments.length} appointment(s) scheduled.` };
      }),
  );
};

const listInput = {
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  from: z.string().date().optional(),
  to: z.string().date().optional(),
  specialty: z.string().trim().min(1).max(MAX_SPECIALTY).optional(),
  type: z.enum(APPOINTMENT_TYPES).optional(),
  page: pageSchema,
  size: sizeSchema,
};

const registerListReminders = (server: McpServer): void => {
  register(
    server,
    "list_reminders",
    "List scheduled appointments and where each reminder stands (SCHEDULED, REMINDED, CONFIRMED, CANCELLED, NO_SHOW, RESCHEDULE_REQUESTED). Filter by status, date range (YYYY-MM-DD), specialty or type.",
    listInput,
    readOnly,
    async (input) =>
      runPanel(async () => {
        const filters = parseInput(z.object(listInput), input);
        const data = await apiRequest(`${BASE_PATH}${queryOf(filters)}`, {
          schema: anyResponseSchema,
        });
        return { data, message: "Appointments listed." };
      }),
  );
};

const registerCancelReminder = (server: McpServer): void => {
  register(
    server,
    "cancel_reminder",
    "Cancel an appointment so no more reminders go out for it.",
    { appointmentId: uuidSchema },
    destructive,
    async (input) =>
      runPanel(async () => {
        const appointmentId = parseInput(uuidSchema, input.appointmentId);
        const data = await apiRequest(`${BASE_PATH}/${appointmentId}/cancel`, {
          method: "POST",
          schema: anyResponseSchema,
        });
        return { data, message: `Appointment ${appointmentId} cancelled.` };
      }),
  );
};

const registerGetRules = (server: McpServer): void => {
  register(
    server,
    "get_reminder_rules",
    "Read the account's reminder rules: which template goes how many days before, at what time, for which appointment type.",
    {},
    readOnly,
    async () =>
      runPanel(async () => ({
        data: await apiRequest(`${BASE_PATH}/reminder-rules`, { schema: anyResponseSchema }),
        message: "Reminder rules read.",
      })),
  );
};

const ruleSchema = z.object({
  kind: z.enum(RULE_KINDS),
  appliesTo: z.enum(["ALL", ...APPOINTMENT_TYPES]).optional(),
  daysBefore: z.number().int().min(0).max(MAX_DAYS_BEFORE),
  sendTime: z.string().regex(RULE_TIME_PATTERN, "Use HH:mm, for example 09:00."),
  templateName: z.string().trim().min(1),
  variables: variablesSchema.optional(),
  active: z.boolean().optional(),
});
const rulesSchema = z.array(ruleSchema).max(MAX_RULES);

const registerSetRules = (server: McpServer): void => {
  register(
    server,
    "set_reminder_rules",
    "Replace every reminder rule of the account with this list. Read get_reminder_rules first and send the full list back with your change; a rule left out is removed. Each rule needs kind (CONFIRMATION, REMINDER or PREPARATION), daysBefore, sendTime and templateName; appliesTo defaults to ALL. Future reminders follow the new rules.",
    { rules: rulesSchema },
    destructiveOpen,
    async (input) =>
      runPanel(async () => {
        const rules = parseInput(rulesSchema, input.rules);
        const data = await apiRequest(`${BASE_PATH}/reminder-rules`, {
          method: "PUT",
          body: { rules },
          schema: anyResponseSchema,
        });
        return { data, message: `${rules.length} reminder rule(s) saved.` };
      }),
  );
};

export const registerReminderTools = (server: McpServer): void => {
  registerScheduleReminders(server);
  registerListReminders(server);
  registerCancelReminder(server);
  registerGetRules(server);
  registerSetRules(server);
};
