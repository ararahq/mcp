import type { z } from "zod";
import { AraraError } from "./errors.js";

const invalidInput = (error: z.ZodError): AraraError => {
  const details = error.issues
    .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
    .join("; ");
  return new AraraError("INVALID_INPUT", details, 400, false);
};

/** Parses one tool argument and refuses with a sentence naming each bad field. */
export const parseInput = <T>(schema: z.ZodType<T, unknown>, input: unknown): T => {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw invalidInput(parsed.error);
  return parsed.data;
};

/** Query string from the defined values only, so absent filters never reach the API as "undefined". */
export const queryOf = (params: Record<string, string | number | boolean | undefined>): string => {
  const entries = Object.entries(params).filter(
    (entry): entry is [string, string | number | boolean] => entry[1] !== undefined,
  );
  if (entries.length === 0) return "";
  return `?${new URLSearchParams(entries.map(([key, value]) => [key, String(value)])).toString()}`;
};
