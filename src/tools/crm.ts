import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { apiRequest } from "../lib/api.js";
import {
  CRM_BASE_PATH,
  changeAccount,
  crmMeSchema,
  listAllAccounts,
  matchByName,
  normalizeName,
  optionsOf,
  requireMatch,
  type Account,
  type NextStep,
} from "../lib/crm.js";
import { AraraError, toAraraError } from "../lib/errors.js";
import { parseInput } from "../lib/input.js";
import { execute } from "../mcp/result.js";
import { destructive, readOnly, register, write } from "./register.js";

export const CRM_TOOL_NAMES = [
  "crm_list_accounts",
  "crm_get_account",
  "crm_set_next_steps",
  "crm_log_activity",
] as const;

const MAX_STEPS = 100;
const MAX_TEXT = 4_000;
const DEFAULT_LIST_LIMIT = 200;
const MAX_LIST_LIMIT = 1_000;
const RECENT_ACTIVITIES = 20;
const WRITE_CONCURRENCY = 4;
const LOST = "perdida";
const SITUATIONS = ["aberta", "cliente", "perdida"] as const;
/** Meetings, proposals and contracts stay in the panel: they move stages and commission. */
const CONTACT_TYPES = ["conversa", "ligacao", "email", "whatsapp", "linkedin", "nota"] as const;
const OUTCOMES: Record<(typeof CONTACT_TYPES)[number], readonly string[]> = {
  conversa: ["falou", "sem-interesse", "indicou"],
  ligacao: ["falou", "nao-atendeu", "recado", "contato-errado", "sem-interesse", "indicou"],
  email: ["enviou", "respondeu", "contato-errado", "sem-interesse", "indicou"],
  whatsapp: ["enviou", "respondeu", "contato-errado", "sem-interesse", "indicou"],
  linkedin: ["convite", "aceitou", "enviou", "respondeu", "sem-interesse", "indicou"],
  nota: [],
};

const isRealDay = (value: string): boolean => {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
};

const daySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "use AAAA-MM-DD")
  .refine(isRealDay, "this day does not exist");

/** The CRM counts days in São Paulo. */
const today = (): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

const nextActionOf = (step: NextStep | null | undefined) =>
  step === null || step === undefined
    ? null
    : {
        date: step.quando,
        text: step.texto ?? "",
        owner: step.quem ?? undefined,
        channel: step.canal ?? undefined,
        time: step.hora ?? undefined,
      };

const summaryOf = (account: Account) => ({
  id: account.id,
  name: account.nome,
  owner: account.dono,
  stage: account.etapa ?? undefined,
  situation: account.situacao,
  ...(account.resumida === true
    ? { restricted: true }
    : { nextAction: nextActionOf(account.proximo) }),
});

const listInput = {
  search: z.string().optional().describe("Matches the name, the owner or the next action text."),
  dueBy: daySchema.optional().describe("Only next actions dated up to this day."),
  withoutNextAction: z.boolean().default(false),
  situation: z.enum(SITUATIONS).optional(),
  limit: z.number().int().min(1).max(MAX_LIST_LIMIT).default(DEFAULT_LIST_LIMIT),
};

type ListFilter = z.infer<z.ZodObject<typeof listInput>>;

const matchesFilter = (account: Account, filter: ListFilter): boolean => {
  const byStep = filter.dueBy !== undefined || filter.withoutNextAction;
  if (filter.situation !== undefined && account.situacao !== filter.situation) return false;
  if (byStep && filter.situation === undefined && account.situacao === LOST) return false;
  // A summary of someone else's account does not say what its next action is.
  if (byStep && account.resumida === true) return false;
  if (filter.withoutNextAction && account.proximo) return false;
  if (filter.dueBy !== undefined && !(account.proximo && account.proximo.quando <= filter.dueBy)) {
    return false;
  }
  if (filter.search === undefined) return true;
  const haystack = [account.nome, account.dono, account.proximo?.texto ?? ""].join(" ");
  return normalizeName(haystack).includes(normalizeName(filter.search));
};

const byNextDate = (left: Account, right: Account): number =>
  (left.proximo?.quando ?? "9999").localeCompare(right.proximo?.quando ?? "9999") ||
  left.nome.localeCompare(right.nome);

const registerList = (server: McpServer): void => {
  register(
    server,
    "crm_list_accounts",
    "Sales CRM: list accounts with owner, stage, situation and next action, ordered by its date. Filter by text, by next action date, or show the ones without any. Lost accounts are left out of the date filters unless situation asks for them.",
    listInput,
    readOnly,
    async (input) =>
      execute(async () => {
        const filter = parseInput(z.object(listInput), input);
        if (filter.withoutNextAction && filter.dueBy !== undefined) {
          throw new AraraError("INVALID_INPUT", "Use dueBy or withoutNextAction.", 400, false);
        }
        const matches = (await listAllAccounts())
          .filter((account) => matchesFilter(account, filter))
          .sort(byNextDate);
        const accounts = matches.slice(0, filter.limit).map(summaryOf);
        return {
          data: { total: matches.length, accounts },
          message: `${accounts.length} of ${matches.length} account(s).`,
        };
      }),
  );
};

const detailOf = (account: Account) => {
  const activities = [...(account.atividades ?? [])].sort(
    (left, right) =>
      right.quando.localeCompare(left.quando) ||
      (right.registradaEm ?? "").localeCompare(left.registradaEm ?? ""),
  );
  return {
    ...summaryOf(account),
    description: account.descricao,
    product: account.produto,
    site: account.site,
    lossReason: account.motivoPerda,
    people: (account.pessoas ?? []).map((person) => ({
      id: person.id,
      name: person.nome,
      title: person.cargo,
      role: person.papel,
      phone: person.telefone,
      email: person.email,
      linkedin: person.linkedin,
      note: person.nota,
      leftOn: person.saiuEm,
      doNotContactSince: person.naoContatarEm,
    })),
    activityCount: activities.length,
    recentActivities: activities.slice(0, RECENT_ACTIVITIES).map((activity) => ({
      type: activity.tipo,
      date: activity.quando,
      by: activity.quem,
      text: activity.texto,
      contact: activity.contato,
      meeting: activity.reuniao,
    })),
  };
};

const accountRef = z.string().min(1).describe("Account id or company name.");
const getInput = { account: accountRef };

const registerGet = (server: McpServer): void => {
  register(
    server,
    "crm_get_account",
    "Sales CRM: one account with its people, next action and recent history. A name that fits more than one account returns the options instead of picking one.",
    getInput,
    readOnly,
    async (input) =>
      execute(async () => {
        const { account: query } = parseInput(z.object(getInput), input);
        const account = requireMatch(await listAllAccounts(), query, "account", true);
        return { data: detailOf(account), message: `${account.nome} (owner ${account.dono}).` };
      }),
  );
};

const stepsInput = {
  items: z
    .array(
      z.object({
        account: accountRef,
        date: daySchema,
        text: z.string().trim().min(1).max(MAX_TEXT).optional(),
      }),
    )
    .min(1)
    .max(MAX_STEPS),
  dryRun: z.boolean().default(true),
};

type StepItem = z.infer<z.ZodObject<typeof stepsInput>>["items"][number];
type Planned = { item: StepItem; account: Account };
type StepStatus =
  | "planned"
  | "updated"
  | "unchanged"
  | "not_found"
  | "ambiguous"
  | "restricted"
  | "needs_text"
  | "repeated"
  | "failed";
type StepResult = { account: string; status: StepStatus; [key: string]: unknown };

const nextStepFor = (account: Account, item: StepItem): NextStep => {
  const kept: NextStep = {
    ...(account.proximo ?? { quem: account.dono, texto: "", quando: item.date }),
  };
  // Set by hand from here on: the panel's cadence may no longer move it.
  delete kept.automatico;
  return {
    ...kept,
    quando: item.date,
    texto: item.text ?? kept.texto ?? "",
    marcadoEm: new Date().toISOString(),
  };
};

const hasStep = (account: Account, item: StepItem): boolean =>
  account.proximo?.quando === item.date &&
  (item.text === undefined || account.proximo.texto === item.text);

const previewOf = ({ item, account }: Planned, status: StepStatus): StepResult => ({
  account: account.nome,
  id: account.id,
  status,
  before: nextActionOf(account.proximo),
  after: nextActionOf(nextStepFor(account, item)),
});

/** Resolves every item against the accounts, without writing anything. */
const planSteps = (items: StepItem[], accounts: Account[]) => {
  const planned: Planned[] = [];
  const skipped: StepResult[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const match = matchByName(accounts, item.account, false);
    if (!("found" in match)) {
      const status = match.options.length === 0 ? "not_found" : "ambiguous";
      skipped.push({ account: item.account, status, options: optionsOf(match.options) });
      continue;
    }
    const account = match.found;
    const skip = (status: StepStatus) => skipped.push({ account: account.nome, status });
    if (seen.has(account.id)) skip("repeated");
    else if (account.resumida === true) skip("restricted");
    else if (!account.proximo && item.text === undefined) skip("needs_text");
    else if (hasStep(account, item)) skip("unchanged");
    else planned.push({ item, account });
    seen.add(account.id);
  }
  return { planned, skipped };
};

const writeStep = async (plan: Planned): Promise<StepResult> => {
  let written = plan;
  try {
    await changeAccount(plan.account.id, {
      apply: (current) => {
        if (!current.proximo && plan.item.text === undefined) {
          throw new AraraError("CRM_NEXT_STEP_GONE", "Next action removed; send text.", 409, false);
        }
        written = { item: plan.item, account: current };
        return { ...current, proximo: nextStepFor(current, plan.item) };
      },
      isApplied: (current) => hasStep(current, plan.item),
    });
    return previewOf(written, "updated");
  } catch (error) {
    const { code, message } = toAraraError(error);
    return { account: plan.account.nome, id: plan.account.id, status: "failed", code, message };
  }
};

/** A few writes at a time; one account failing never stops the others. */
const writeSteps = async (planned: Planned[]): Promise<StepResult[]> => {
  const results: StepResult[] = [];
  for (let start = 0; start < planned.length; start += WRITE_CONCURRENCY) {
    const batch = planned.slice(start, start + WRITE_CONCURRENCY);
    results.push(...(await Promise.all(batch.map(writeStep))));
  }
  return results;
};

const stepsMessage = (dryRun: boolean, results: StepResult[]): string => {
  const counts = new Map<StepStatus, number>();
  for (const { status } of results) counts.set(status, (counts.get(status) ?? 0) + 1);
  const totals = [...counts].map(([status, count]) => `${count} ${status}`).join(", ");
  const failed = results.filter((result) => result.status === "failed").map((r) => r.account);
  return [
    dryRun ? `Preview, nothing written: ${totals}.` : `${totals}.`,
    ...(dryRun ? ["Call again with dryRun=false to save."] : []),
    ...(failed.length > 0 ? [`Failed: ${failed.join(", ")}.`] : []),
  ].join(" ");
};

const registerSetNextSteps = (server: McpServer): void => {
  register(
    server,
    "crm_set_next_steps",
    "Sales CRM: set the next action date of up to 100 accounts. Without text only the date changes and the rest of the action is kept. Dry run by default: shows before and after, what was not found and what is ambiguous; dryRun=false saves. Only an id or the full account name is accepted.",
    stepsInput,
    destructive,
    async (input) =>
      execute(async () => {
        const { items, dryRun } = parseInput(z.object(stepsInput), input);
        const { planned, skipped } = planSteps(items, await listAllAccounts());
        const changes = dryRun
          ? planned.map((plan) => previewOf(plan, "planned"))
          : await writeSteps(planned);
        const results = [...changes, ...skipped];
        return { data: { dryRun, results }, message: stepsMessage(dryRun, results) };
      }),
  );
};

const activityInput = {
  account: accountRef,
  type: z.enum(CONTACT_TYPES),
  date: daySchema.describe("Day of the contact, today or earlier."),
  text: z.string().trim().min(1).max(MAX_TEXT),
  person: z.string().min(1).optional().describe("Person of the account, by name or id."),
  outcome: z
    .string()
    .optional()
    .describe(
      "Required with person. conversa: falou, sem-interesse, indicou. ligacao: falou, nao-atendeu, recado, contato-errado, sem-interesse, indicou. email/whatsapp: enviou, respondeu, contato-errado, sem-interesse, indicou. linkedin: convite, aceitou, enviou, respondeu, sem-interesse, indicou. nota: none.",
    ),
};

type ActivityInput = z.infer<z.ZodObject<typeof activityInput>>;

const refuse = (message: string): never => {
  throw new AraraError("INVALID_INPUT", message, 400, false);
};

const checkActivity = ({ type, date, person, outcome }: ActivityInput): void => {
  if (date > today()) refuse("date: an activity cannot be in the future.");
  const allowed = OUTCOMES[type];
  if (type === "nota" && (person !== undefined || outcome !== undefined)) {
    refuse("A note takes neither person nor outcome.");
  }
  if (person !== undefined && outcome === undefined) {
    refuse(`outcome: say how it went (${allowed.join(", ")}).`);
  }
  if (outcome !== undefined && !allowed.includes(outcome)) {
    refuse(`outcome: ${type} accepts ${allowed.join(", ")}.`);
  }
};

const contactFor = (account: Account, { person, outcome }: ActivityInput) => {
  if (outcome === undefined) return undefined;
  if (person === undefined) return { resultado: outcome, pessoas: [] };
  const found = requireMatch(
    (account.pessoas ?? []).filter((candidate) => candidate.id),
    person,
    "person",
    false,
  );
  return { resultado: outcome, pessoas: [{ id: found.id, nome: found.nome }] };
};

const logActivity = async (input: ActivityInput) => {
  checkActivity(input);
  const account = requireMatch(await listAllAccounts(), input.account, "account", false);
  if (account.resumida === true) {
    throw new AraraError("CRM_FORBIDDEN", "This account belongs to someone else.", 403, false);
  }
  const me = await apiRequest(`${CRM_BASE_PATH}/eu`, { schema: crmMeSchema });
  const contact = contactFor(account, input);
  const activity = {
    id: crypto.randomUUID(),
    tipo: input.type,
    quando: input.date,
    quem: me.vendedor.nome,
    texto: input.text,
    ...(contact === undefined ? {} : { contato: contact }),
  };
  await changeAccount(account.id, {
    apply: (current) => ({ ...current, atividades: [activity, ...(current.atividades ?? [])] }),
    isApplied: (current) => (current.atividades ?? []).some((item) => item.id === activity.id),
  });
  return {
    data: { account: account.nome, accountId: account.id, activity },
    message: `${input.type} of ${input.date} logged on ${account.nome}. The next action was not changed.`,
  };
};

const registerLogActivity = (server: McpServer): void => {
  register(
    server,
    "crm_log_activity",
    "Sales CRM: record a contact or a note on an account (never in the future). It cannot be removed after 10 minutes, so confirm the account and text first. It does not change the next action.",
    activityInput,
    write,
    async (input) => execute(async () => logActivity(parseInput(z.object(activityInput), input))),
  );
};

export const registerCrmTools = (server: McpServer): void => {
  registerList(server);
  registerGet(server);
  registerSetNextSteps(server);
  registerLogActivity(server);
};
