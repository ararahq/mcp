import { describe, expect, it } from "vitest";
import { CRM_TOOL_NAMES, registerCrmTools } from "./crm.js";
import { fakeServer, type ToolConfig } from "./harness.js";
import { exposedToolNames, registerAllTools, TOOL_NAMES } from "./index.js";
import { OPERATOR_TOOL_NAMES, registerOperatorTools } from "./operator.js";
import { sendWhatsappDescription } from "./send.js";
import {
  FULL_PROFILE,
  HOSTED_SURFACE_FALLBACK,
  PUBLIC_PROFILE,
  STDIO_SURFACE_FALLBACK,
  toolProfileFromEnv,
} from "./surface.js";
import { TOOL_TITLES } from "./titles.js";

const MAX_TOOL_NAME_LENGTH = 64;

const annotationsOf = (config: ToolConfig | undefined) => config?.annotations;

describe("tool profile", () => {
  it("keeps stdio on the full list and the hosted connector on the public list", () => {
    expect(toolProfileFromEnv({}, STDIO_SURFACE_FALLBACK)).toEqual(FULL_PROFILE);
    expect(toolProfileFromEnv({}, HOSTED_SURFACE_FALLBACK)).toEqual(PUBLIC_PROFILE);
    expect(PUBLIC_PROFILE.broadcast).toBe(false);
    expect(PUBLIC_PROFILE.operatorTools).toBe(false);
  });

  it("ignores an unknown surface and honors explicit true or false overrides", () => {
    expect(toolProfileFromEnv({ ARARA_TOOL_SURFACE: "nope" }, "full").surface).toBe("full");
    const broadcastOnly = toolProfileFromEnv(
      { ARARA_TOOL_SURFACE: "public", ARARA_ENABLE_BROADCAST: "true" },
      "public",
    );
    expect(broadcastOnly.broadcast).toBe(true);
    expect(broadcastOnly.operatorTools).toBe(false);
    const hiddenOnFull = toolProfileFromEnv(
      { ARARA_TOOL_SURFACE: "full", ARARA_ENABLE_BROADCAST: "false" },
      "public",
    );
    expect(hiddenOnFull.broadcast).toBe(false);
    expect(hiddenOnFull.operatorTools).toBe(true);
  });

  it("registers the public connector without broadcast or operator tools", () => {
    const { server, tools } = fakeServer();
    registerAllTools(server, PUBLIC_PROFILE);
    expect([...tools.keys()].sort()).toEqual([...exposedToolNames(PUBLIC_PROFILE)].sort());
    expect(tools.has("broadcast")).toBe(false);
    expect(tools.has("create_api_key")).toBe(false);
    expect(tools.has("send_whatsapp")).toBe(true);
    expect(tools.get("send_whatsapp")?.config.description).toBe(sendWhatsappDescription(false));
    expect(tools.get("send_whatsapp")?.config.description).not.toContain("use broadcast");
  });

  it("puts broadcast back without exposing operator tools", () => {
    const profile = toolProfileFromEnv(
      { ARARA_TOOL_SURFACE: "public", ARARA_ENABLE_BROADCAST: "true" },
      "public",
    );
    const { server, tools } = fakeServer();
    registerAllTools(server, profile);
    expect(tools.has("broadcast")).toBe(true);
    expect(tools.has("add_credit")).toBe(false);
    expect(tools.get("send_whatsapp")?.config.description).toContain("use broadcast");
  });

  it("keeps the full list, including operator tools, when asked", () => {
    const { server, tools } = fakeServer();
    registerAllTools(server, FULL_PROFILE);
    registerOperatorTools(server);
    expect([...tools.keys()].sort()).toEqual([...TOOL_NAMES, ...OPERATOR_TOOL_NAMES].sort());
  });
});

describe("directory tool metadata", () => {
  const { server, tools } = fakeServer();
  registerAllTools(server, FULL_PROFILE);
  registerOperatorTools(server);
  registerCrmTools(server);

  it("gives every tool a title and explicit boolean hints", () => {
    const names = [...TOOL_NAMES, ...OPERATOR_TOOL_NAMES, ...CRM_TOOL_NAMES];
    expect(Object.keys(TOOL_TITLES).sort()).toEqual([...names].sort());
    for (const name of names) {
      expect(name.length).toBeLessThanOrEqual(MAX_TOOL_NAME_LENGTH);
      const config = tools.get(name)?.config;
      const title = TOOL_TITLES[name];
      expect(config?.title).toBe(title);
      const annotations = annotationsOf(config);
      expect(annotations?.title).toBe(title);
      expect(typeof annotations?.readOnlyHint).toBe("boolean");
      expect(typeof annotations?.destructiveHint).toBe("boolean");
      expect(typeof annotations?.idempotentHint).toBe("boolean");
      expect(typeof annotations?.openWorldHint).toBe("boolean");
    }
  });

  it("marks a WhatsApp send as destructive and open-world", () => {
    expect(annotationsOf(tools.get("send_whatsapp")?.config)).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: true,
    });
    expect(annotationsOf(tools.get("broadcast")?.config)).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: true,
    });
  });

  it("keeps account reads closed and marks opt-out destructive", () => {
    expect(annotationsOf(tools.get("whoami")?.config)).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    });
    expect(annotationsOf(tools.get("opt_out")?.config)).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    });
    expect(annotationsOf(tools.get("create_template")?.config)).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
      openWorldHint: true,
    });
    expect(annotationsOf(tools.get("set_automation_active")?.config)).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: true,
    });
    expect(annotationsOf(tools.get("add_credit")?.config)).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: false,
    });
  });
});
