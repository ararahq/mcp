import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "../lib/api.js";
import { AraraError } from "../lib/errors.js";
import { registerCrmTools } from "./crm.js";
import { fakeServer } from "./harness.js";

vi.mock("../lib/api.js", () => ({ apiRequest: vi.fn() }));
const mockedApi = vi.mocked(apiRequest);

type Stored = Record<string, unknown> & { id: string; versao: number };
type Options = Parameters<typeof apiRequest>[1];

const account = (id: string, nome: string, extra: Record<string, unknown> = {}): Stored => ({
  id,
  nome,
  versao: 1,
  dono: "Alcides",
  situacao: "aberta",
  etapa: "conversa",
  mensal: 5000,
  pesquisa: { huge: "x" },
  campoNovo: { kept: true },
  pessoas: [
    { id: "p1", nome: "Marina Lima", papel: "decide", mensagens: { "email-primeira": "oi" } },
    { id: "p2", nome: "Marina Souza", papel: "usa" },
  ],
  atividades: [{ id: "a1", tipo: "nota", quando: "2026-12-01", quem: "Alcides", texto: "x" }],
  proximo: {
    texto: "Ligar para Marina",
    quando: "2026-12-30",
    quem: "Alcides",
    canal: "ligacao",
    hora: "10:00",
    automatico: true,
  },
  ...extra,
});

/** A CRM in memory that checks the version like the API does. */
const crm = (accounts: Stored[], pageSize = 200) => {
  const store = new Map(accounts.map((item) => [item.id, structuredClone(item)]));
  const writes: Stored[] = [];
  const hooks: { beforePut?: (body: Stored) => void } = {};
  const answer = (path: string, options: Options): unknown => {
    if (path.endsWith("/crm/eu")) return { vendedor: { nome: "Alcides" } };
    if (path.includes("/contas?")) {
      const page = Number(/page=(\d+)/.exec(path)?.[1]);
      const all = [...store.values()];
      return {
        data: structuredClone(all.slice(page * pageSize, (page + 1) * pageSize)),
        pagination: { totalPages: Math.ceil(all.length / pageSize) },
      };
    }
    const id = path.split("/").pop() ?? "";
    if (options.method !== "PUT") return structuredClone(store.get(id));
    const body = structuredClone(options.body) as Stored;
    hooks.beforePut?.(body);
    if (body.versao !== store.get(id)?.versao) {
      throw new AraraError("CRM_VERSION_CONFLICT", "changed", 409, false);
    }
    writes.push(body);
    store.set(id, { ...body, versao: body.versao + 1 });
    return structuredClone(store.get(id));
  };
  mockedApi.mockImplementation(async (path, options) =>
    options.schema.parse(await Promise.resolve(answer(path, options))),
  );
  return { store, writes, hooks };
};

const { server, call } = fakeServer();
registerCrmTools(server);

type Steps = { results: Array<{ account: string; status: string; code?: string }> };
const statuses = (data: unknown) =>
  Object.fromEntries((data as Steps).results.map((r) => [r.account, r.status]));

beforeEach(() => {
  mockedApi.mockReset();
});

describe("crm_list_accounts", () => {
  it("pages through every account and filters by date and missing next action", async () => {
    crm(
      [
        account("1", "Claro"),
        account("2", "Desktop", { proximo: null }),
        account("3", "Velha", { proximo: null, situacao: "perdida" }),
        account("4", "Longe", { proximo: { quando: "2027-03-01", texto: "depois" } }),
      ],
      1,
    );
    const due = await call("crm_list_accounts", { dueBy: "2026-12-31" });
    expect(due.structuredContent.data).toMatchObject({ total: 1, accounts: [{ name: "Claro" }] });
    const missing = await call("crm_list_accounts", { withoutNextAction: true });
    expect(missing.structuredContent.data).toMatchObject({
      total: 1,
      accounts: [{ name: "Desktop", nextAction: null }],
    });
    const found = await call("crm_list_accounts", { search: "depois" });
    expect(found.structuredContent.data).toMatchObject({ accounts: [{ name: "Longe" }] });
  });
});

describe("crm_get_account", () => {
  it("returns people and history without the research blob", async () => {
    crm([account("1", "Claro")]);
    const result = await call("crm_get_account", { account: "clar" });
    const text = JSON.stringify(result.structuredContent.data);
    expect(text).toContain("Marina Lima");
    expect(text).not.toContain("huge");
    expect(text).not.toContain("email-primeira");
  });

  it("returns the options instead of picking an ambiguous name", async () => {
    crm([account("1", "Claro Brasil"), account("2", "Claro Money")]);
    const result = await call("crm_get_account", { account: "claro" });
    expect(result.structuredContent.error?.code).toBe("CRM_ACCOUNT_AMBIGUOUS");
    expect(result.content[0]?.text).toContain("Claro Money (2)");
  });
});

describe("crm_set_next_steps", () => {
  it("previews by default, writing nothing", async () => {
    const api = crm([
      account("1", "Claro Brasil"),
      account("2", "Claro Money"),
      account("3", "Desktop", { proximo: null }),
      { ...account("4", "Alheia"), resumida: true },
    ]);
    const result = await call("crm_set_next_steps", {
      items: ["Claro", "Claro Brasil", "1", "Nada", "Desktop", "Alheia"].map((name) => ({
        account: name,
        date: "2027-01-05",
      })),
    });
    expect(api.writes).toHaveLength(0);
    expect(mockedApi.mock.calls.every(([, options]) => options.method === undefined)).toBe(true);
    expect(statuses(result.structuredContent.data)).toMatchObject({
      Claro: "ambiguous",
      "Claro Brasil": "repeated",
      Nada: "not_found",
      Desktop: "needs_text",
      Alheia: "restricted",
    });
    expect((result.structuredContent.data as Steps).results[0]).toMatchObject({
      status: "planned",
      before: { date: "2026-12-30" },
      after: { date: "2027-01-05", text: "Ligar para Marina" },
    });
  });

  it("never writes to a single partial match", async () => {
    const api = crm([account("1", "Claro Brasil")]);
    await call("crm_set_next_steps", {
      items: [{ account: "Claro", date: "2027-01-05" }],
      dryRun: false,
    });
    expect(api.writes).toHaveLength(0);
  });

  it("changes only the date and sends the whole account back", async () => {
    const original = account("1", "Claro");
    const api = crm([original]);
    await call("crm_set_next_steps", {
      items: [{ account: "claro", date: "2027-01-05" }],
      dryRun: false,
    });
    const step = { ...(original.proximo as Record<string, unknown>) };
    delete step.automatico;
    expect(api.writes[0]).toEqual({
      ...original,
      proximo: { ...step, quando: "2027-01-05", marcadoEm: expect.any(String) as unknown },
    });
  });

  it("creates the action for the owner when there was none", async () => {
    const api = crm([account("1", "Claro", { proximo: null })]);
    await call("crm_set_next_steps", {
      items: [{ account: "1", date: "2027-01-05", text: "Pedir conexão" }],
      dryRun: false,
    });
    expect(api.writes[0]?.proximo).toMatchObject({ quem: "Alcides", texto: "Pedir conexão" });
  });

  it("reads again once on a version conflict and keeps the other change", async () => {
    const api = crm([account("1", "Claro")]);
    let raced = false;
    api.hooks.beforePut = () => {
      if (raced) return;
      raced = true;
      api.store.set("1", { ...account("1", "Claro"), versao: 2, mensal: 9000 });
    };
    const result = await call("crm_set_next_steps", {
      items: [{ account: "1", date: "2027-01-05" }],
      dryRun: false,
    });
    expect(statuses(result.structuredContent.data)).toEqual({ Claro: "updated" });
    expect(api.writes[0]).toMatchObject({ versao: 2, mensal: 9000 });
  });

  it("reports the accounts that failed and still saves the others", async () => {
    const api = crm([account("1", "Claro"), account("2", "Desktop")]);
    api.hooks.beforePut = (body) => {
      if (body.id === "1") throw new AraraError("CRM_CONTRACT_ENDED", "over", 403, false);
    };
    const result = await call("crm_set_next_steps", {
      items: [
        { account: "Claro", date: "2027-01-05" },
        { account: "Desktop", date: "2027-01-05" },
      ],
      dryRun: false,
    });
    expect(statuses(result.structuredContent.data)).toEqual({
      Claro: "failed",
      Desktop: "updated",
    });
    expect(result.content[0]?.text).toContain("Failed: Claro.");
    expect(api.writes).toHaveLength(1);
  });

  it("refuses a day that does not exist and more than 100 items", async () => {
    crm([]);
    const bad = await call("crm_set_next_steps", {
      items: [{ account: "1", date: "2027-02-30" }],
    });
    expect(bad.structuredContent.error?.code).toBe("INVALID_INPUT");
    const many = await call("crm_set_next_steps", {
      items: Array.from({ length: 101 }, () => ({ account: "1", date: "2027-01-05" })),
    });
    expect(many.structuredContent.error?.code).toBe("INVALID_INPUT");
  });
});

describe("crm_log_activity", () => {
  const base = { account: "Claro", type: "ligacao", date: "2026-12-01", text: "Falamos" };

  it("appends the contact keeping the history and the next action", async () => {
    const api = crm([account("1", "Claro")]);
    await call("crm_log_activity", { ...base, person: "p1", outcome: "falou" });
    expect(api.writes[0]?.atividades).toMatchObject([
      {
        tipo: "ligacao",
        quem: "Alcides",
        contato: { resultado: "falou", pessoas: [{ id: "p1" }] },
      },
      { id: "a1" },
    ]);
    expect(api.writes[0]?.proximo).toEqual(account("1", "Claro").proximo);
  });

  it("does not write twice when the answer of a saved write is lost", async () => {
    const api = crm([account("1", "Claro")]);
    api.hooks.beforePut = (body) => {
      api.store.set("1", { ...body, versao: body.versao + 1 });
      throw new AraraError("UPSTREAM_ERROR", "timeout", 503, true);
    };
    const result = await call("crm_log_activity", base);
    expect(result.structuredContent.ok).toBe(true);
    expect(api.store.get("1")?.atividades).toHaveLength(2);
  });

  it.each([
    ["a future date", { date: "2999-01-01" }, "INVALID_INPUT"],
    ["a person without outcome", { person: "p1" }, "INVALID_INPUT"],
    ["an outcome of another channel", { outcome: "convite" }, "INVALID_INPUT"],
    ["an ambiguous person", { person: "Marina", outcome: "falou" }, "CRM_PERSON_AMBIGUOUS"],
  ])("refuses %s without writing", async (_case, extra, code) => {
    const api = crm([account("1", "Claro")]);
    const result = await call("crm_log_activity", { ...base, ...extra });
    expect(result.structuredContent.error?.code).toBe(code);
    expect(api.writes).toHaveLength(0);
  });
});
