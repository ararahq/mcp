import { z } from "zod";
import { MAX_PAGE_SIZE } from "../config.js";
import { isPermissionRefusal } from "../lib/automations.js";
import { AraraError } from "../lib/errors.js";
import { jsonValueSchema } from "../lib/schemas.js";
import { execute } from "../mcp/result.js";

const FORBIDDEN_STATUS = 403;

/** Loose object body: the API owns the shape and answers with a sentence when it refuses one. */
export const objectResponseSchema = z.record(z.string(), jsonValueSchema);
export const anyResponseSchema = z.unknown();

export const uuidSchema = z.string().uuid();
export const pageSchema = z.number().int().nonnegative().default(0);
export const sizeSchema = z.number().int().min(1).max(MAX_PAGE_SIZE).optional();

const signInRequired = (code: string) =>
  new AraraError(
    "SIGN_IN_REQUIRED",
    `Só uma pessoa logada faz isso: entre pelo login (OAuth) ou use o painel. Chave de API não serve. (API: ${code})`,
    FORBIDDEN_STATUS,
    false,
  );

/**
 * Like runPanel, for the writes the API only takes from a signed-in person, never from an API key.
 */
export const runPersonOnly = (task: () => Promise<{ data: unknown; message: string }>) =>
  execute(async () => {
    try {
      return await task();
    } catch (error) {
      if (!(error instanceof AraraError)) throw error;
      if (error.code !== "DASHBOARD_ONLY" && !isPermissionRefusal(error)) throw error;
      throw signInRequired(error.code);
    }
  });

/**
 * Runs a tool that reaches a route the dashboard used to own. Those routes take an admin
 * API key or the OAuth sign-in; a narrower key gets a sentence saying so instead of a bare 403.
 */
export const runPanel = (task: () => Promise<{ data: unknown; message: string }>) =>
  execute(async () => {
    try {
      return await task();
    } catch (error) {
      if (!(error instanceof AraraError) || !isPermissionRefusal(error)) throw error;
      throw new AraraError(
        "ADMIN_ACCESS_REQUIRED",
        `Isso pede login pelo OAuth ou uma chave ADMIN (Integrações > API Keys). (API: ${error.code})`,
        FORBIDDEN_STATUS,
        false,
      );
    }
  });
