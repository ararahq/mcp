export const TOOL_SURFACES = ["public", "full"] as const;
export type ToolSurface = (typeof TOOL_SURFACES)[number];

/**
 * Which tools a process exposes.
 *
 * `public` is the directory connector: no mass send, no operator tools.
 * `full` is the 6.0.2 tool list. Operator tools stay gated by the e-mail allowlist.
 *
 * `ARARA_ENABLE_BROADCAST` and `ARARA_ENABLE_OPERATOR_TOOLS` override one switch
 * (`true` or `false`) without flipping the rest of the surface, so mass send can
 * come back later from configuration alone.
 */
export type ToolProfile = {
  surface: ToolSurface;
  broadcast: boolean;
  operatorTools: boolean;
};

/** Stdio with no variable keeps today's tool list for existing local clients. */
export const STDIO_SURFACE_FALLBACK: ToolSurface = "full";

/** The hosted worker is the directory connector. */
export const HOSTED_SURFACE_FALLBACK: ToolSurface = "public";

const flag = (value: string | undefined): boolean | undefined => {
  const normalized = value?.trim().toLowerCase();
  if (normalized === "true") return true;
  if (normalized === "false") return false;
  return undefined;
};

export const toolProfileFromEnv = (
  env: Record<string, string | undefined>,
  fallback: ToolSurface,
): ToolProfile => {
  const requested = env.ARARA_TOOL_SURFACE?.trim().toLowerCase();
  const surface: ToolSurface =
    requested === "public" || requested === "full" ? requested : fallback;
  const full = surface === "full";
  return {
    surface,
    broadcast: flag(env.ARARA_ENABLE_BROADCAST) ?? full,
    operatorTools: flag(env.ARARA_ENABLE_OPERATOR_TOOLS) ?? full,
  };
};

export const PUBLIC_PROFILE: ToolProfile = toolProfileFromEnv(
  { ARARA_TOOL_SURFACE: "public" },
  "public",
);

export const FULL_PROFILE: ToolProfile = toolProfileFromEnv({ ARARA_TOOL_SURFACE: "full" }, "full");
