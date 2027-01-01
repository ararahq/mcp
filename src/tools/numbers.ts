import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { apiRequest } from "../lib/api.js";
import { AraraError } from "../lib/errors.js";
import { parseInput } from "../lib/input.js";
import { anyResponseSchema, runPanel } from "./panel.js";
import { destructiveOnce, externalWrite, readOnly, register } from "./register.js";
import { e164Schema } from "./send.js";

export const NUMBER_TOOL_NAMES = [
  "list_numbers",
  "connect_own_number",
  "request_new_number",
  "number_connection_status",
  "finish_number_connection",
] as const;

const MAX_NAME = 255;
const NOT_FOUND_STATUS = 404;
const MIN_AREA_CODE = 11;
const MAX_AREA_CODE = 99;
const GUPSHUP_PATH = "/v1/whatsapp/onboarding/gupshup";
const NEW_NUMBER_PATH = "/v1/onboarding/whatsapp";

/** Reserving a line is charged by the carrier at once and cannot be undone. */
const numberPurchase = { ...destructiveOnce, openWorldHint: true };

const registerListNumbers = (server: McpServer): void => {
  register(
    server,
    "list_numbers",
    "List the WhatsApp numbers of the account with their status, quality and which one sends by default.",
    {},
    readOnly,
    async () =>
      runPanel(async () => ({
        data: await apiRequest("/v1/organizations/me/numbers", { schema: anyResponseSchema }),
        message: "Numbers listed.",
      })),
  );
};

const ownNumberInput = {
  contactNumber: e164Schema,
  contactName: z.string().trim().min(1).max(MAX_NAME).optional(),
  contactEmail: z.string().email().optional(),
};

const registerConnectOwnNumber = (server: McpServer): void => {
  register(
    server,
    "connect_own_number",
    "Start connecting a WhatsApp number the company already has. Returns a Meta sign-up link that a person with access to the company's Meta business account must open in a browser; you cannot complete that step for them. Then call number_connection_status and, once Meta approves, finish_number_connection.",
    ownNumberInput,
    externalWrite,
    async (input) =>
      runPanel(async () => {
        const contact = parseInput(z.object(ownNumberInput), input);
        const data = await apiRequest(`${GUPSHUP_PATH}/start`, {
          method: "POST",
          body: contact,
          schema: anyResponseSchema,
          retry: false,
        });
        return {
          data,
          message: "Connection started. Send the sign-up link to the person who manages Meta.",
        };
      }),
  );
};

const areaCodeSchema = z.number().int().min(MIN_AREA_CODE).max(MAX_AREA_CODE);

const PAYMENT_REQUIRED_STATUS = 402;
const PAYMENT_REQUIRED_STATE = "PAYMENT_REQUIRED";
const paymentSchema = z.looseObject({ state: z.string(), checkoutUrl: z.string() });

/** The API answers 402 with the checkout link when the number has to be paid first. */
const paymentRequired = (status: number, body: unknown): unknown => {
  const payment = paymentSchema.safeParse(body);
  const isPayment = payment.success && payment.data.state === PAYMENT_REQUIRED_STATE;
  return status === PAYMENT_REQUIRED_STATUS && isPayment ? body : undefined;
};

const newNumberMessage = (data: unknown, areaCode: number): string => {
  const payment = paymentSchema.safeParse(data);
  return payment.success && payment.data.state === PAYMENT_REQUIRED_STATE
    ? `Nothing reserved yet: a person has to pay at ${payment.data.checkoutUrl} first.`
    : `New number requested with area code ${areaCode}.`;
};

const registerRequestNewNumber = (server: McpServer): void => {
  register(
    server,
    "request_new_number",
    "Get a new WhatsApp number from AraraHQ with this area code (DDD, for example 11). When the plan has a number included, the line is reserved and charged by the carrier at once; otherwise the answer is PAYMENT_REQUIRED with a checkout link for a person to pay. Confirm with the user before calling.",
    { areaCode: areaCodeSchema },
    numberPurchase,
    async (input) =>
      runPanel(async () => {
        const areaCode = parseInput(areaCodeSchema, input.areaCode);
        const data = await apiRequest(`${NEW_NUMBER_PATH}/start`, {
          method: "POST",
          body: { areaCode },
          schema: anyResponseSchema,
          retry: false,
          accept: paymentRequired,
        });
        return { data, message: newNumberMessage(data, areaCode) };
      }),
  );
};

const statusOrNull = async (path: string): Promise<unknown> => {
  try {
    return await apiRequest(path, { schema: anyResponseSchema });
  } catch (error) {
    if (error instanceof AraraError && error.status === NOT_FOUND_STATUS) return null;
    throw error;
  }
};

const registerConnectionStatus = (server: McpServer): void => {
  register(
    server,
    "number_connection_status",
    "Where the number connection in progress stands: own number (Meta sign-up and approval) and new number from AraraHQ (reservation, payment, verification). A null side means nothing in progress there.",
    {},
    readOnly,
    async () =>
      runPanel(async () => {
        const [ownNumber, newNumber, progress] = await Promise.all([
          statusOrNull(`${GUPSHUP_PATH}/status`),
          statusOrNull(`${NEW_NUMBER_PATH}/status`),
          statusOrNull("/v1/whatsapp/connection/progress"),
        ]);
        return {
          data: { ownNumber, newNumber, progress },
          message: "Connection status read.",
        };
      }),
  );
};

const registerFinishConnection = (server: McpServer): void => {
  register(
    server,
    "finish_number_connection",
    "Put the connected own number live after Meta approved it, so it starts sending. Call number_connection_status first.",
    {},
    externalWrite,
    async () =>
      runPanel(async () => ({
        data: await apiRequest(`${GUPSHUP_PATH}/complete`, {
          method: "POST",
          schema: anyResponseSchema,
          retry: false,
        }),
        message: "Number connection finished.",
      })),
  );
};

export const registerNumberTools = (server: McpServer): void => {
  registerListNumbers(server);
  registerConnectOwnNumber(server);
  registerRequestNewNumber(server);
  registerConnectionStatus(server);
  registerFinishConnection(server);
};
