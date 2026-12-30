import { z } from "zod";
import { apiRequest } from "./api.js";
import { AraraError, toAraraError } from "./errors.js";

export const CRM_BASE_PATH = "/v1/admin/staff/crm";
const ACCOUNT_PAGE_SIZE = 200;
const VERSION_CONFLICT = "CRM_VERSION_CONFLICT";

/** Loose on purpose: a PUT replaces the whole account, so every field the API sent has to go back. */
const stepSchema = z.looseObject({
  quando: z.string(),
  texto: z.string().nullish(),
  quem: z.string().nullish(),
  canal: z.string().nullish(),
  hora: z.string().nullish(),
  automatico: z.boolean().nullish(),
});
const personSchema = z.looseObject({ id: z.string().nullish(), nome: z.string() });
const activitySchema = z.looseObject({
  id: z.string(),
  tipo: z.string(),
  quando: z.string(),
  quem: z.string().nullish(),
  texto: z.string().nullish(),
  registradaEm: z.string().nullish(),
});

export const accountSchema = z.looseObject({
  id: z.string(),
  nome: z.string(),
  dono: z.string(),
  situacao: z.string(),
  etapa: z.string().nullish(),
  /** True when the account belongs to another seller: the API sends a summary that cannot be edited. */
  resumida: z.boolean().nullish(),
  proximo: stepSchema.nullish(),
  pessoas: z.array(personSchema).nullish(),
  atividades: z.array(activitySchema).nullish(),
});

export type Account = z.infer<typeof accountSchema>;
export type Person = z.infer<typeof personSchema>;
export type NextStep = z.infer<typeof stepSchema>;

const accountPageSchema = z.object({
  data: z.array(accountSchema),
  pagination: z.object({ totalPages: z.number() }),
});

export const crmMeSchema = z.looseObject({ vendedor: z.looseObject({ nome: z.string() }) });

const accountPath = (id: string): string => `${CRM_BASE_PATH}/contas/${encodeURIComponent(id)}`;

const fetchPage = (page: number) =>
  apiRequest(`${CRM_BASE_PATH}/contas?page=${page}&size=${ACCOUNT_PAGE_SIZE}`, {
    schema: accountPageSchema,
  });

/** Every account the signed-in person may see. */
export const listAllAccounts = async (): Promise<Account[]> => {
  const first = await fetchPage(0);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, first.pagination.totalPages - 1) }, (_, index) =>
      fetchPage(index + 1),
    ),
  );
  return [first, ...rest].flatMap((page) => page.data);
};

export const fetchAccount = (id: string): Promise<Account> =>
  apiRequest(accountPath(id), { schema: accountSchema });

const putAccount = (account: Account): Promise<Account> =>
  apiRequest(accountPath(account.id), {
    method: "PUT",
    body: account,
    schema: accountSchema,
    // A blind retry of a write that did land would only come back as a version conflict.
    retry: false,
  });

export type AccountChange = {
  apply: (current: Account) => Account;
  /** True when the account already carries the change, so a lost answer is not written twice. */
  isApplied: (current: Account) => boolean;
};

/**
 * Reads the account, changes it and writes the whole body back with its version. On a version
 * conflict, or on a failure that may have written, it reads once more before deciding.
 */
export const changeAccount = async (id: string, change: AccountChange): Promise<Account> => {
  const current = await fetchAccount(id);
  try {
    return await putAccount(change.apply(current));
  } catch (error) {
    const failure = toAraraError(error);
    const conflict = failure.code === VERSION_CONFLICT;
    if (!conflict && !failure.retryable) throw failure;
    const fresh = await fetchAccount(id);
    if (change.isApplied(fresh)) return fresh;
    if (!conflict) throw failure;
    return putAccount(change.apply(fresh));
  }
};

export const normalizeName = (value: string): string =>
  value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

export type Match<T> = { found: T } | { options: T[] };

/**
 * Finds one item by id or full name. A partial name only picks by itself when [allowPartial] is
 * set (reads); otherwise it comes back as an option for the person to confirm.
 */
export const matchByName = <T extends { id?: string | null | undefined; nome: string }>(
  items: T[],
  query: string,
  allowPartial: boolean,
): Match<T> => {
  const byId = items.find((item) => item.id === query);
  if (byId !== undefined) return { found: byId };
  const wanted = normalizeName(query);
  if (wanted === "") return { options: [] };
  const exact = items.filter((item) => normalizeName(item.nome) === wanted);
  const candidates =
    exact.length > 0 ? exact : items.filter((item) => normalizeName(item.nome).includes(wanted));
  const [only] = candidates;
  const decided = candidates.length === 1 && (exact.length === 1 || allowPartial);
  return decided && only !== undefined ? { found: only } : { options: candidates };
};

const MAX_OPTIONS = 10;

export const optionsOf = (items: { id?: string | null | undefined; nome: string }[]) =>
  items.slice(0, MAX_OPTIONS).map((item) => ({ id: item.id, name: item.nome }));

/** One item, or a refusal that names the candidates. */
export const requireMatch = <T extends { id?: string | null | undefined; nome: string }>(
  items: T[],
  query: string,
  kind: "account" | "person",
  allowPartial: boolean,
): T => {
  const match = matchByName(items, query, allowPartial);
  if ("found" in match) return match.found;
  const code = kind === "account" ? "CRM_ACCOUNT" : "CRM_PERSON";
  if (match.options.length === 0) {
    throw new AraraError(`${code}_NOT_FOUND`, `No ${kind} matches "${query}".`, 404, false);
  }
  const names = optionsOf(match.options)
    .map((option) => `${option.name} (${option.id ?? "no id"})`)
    .join("; ");
  throw new AraraError(
    `${code}_AMBIGUOUS`,
    `"${query}" does not name a single ${kind}. Ask which one and call again with its id: ${names}.`,
    409,
    false,
  );
};
