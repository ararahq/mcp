import { fingerprint } from "../transports/policy.js";
import { apiRequest } from "./api.js";
import { CRM_BASE_PATH, crmMeSchema } from "./crm.js";
import { toAraraError } from "./errors.js";

export const CRM_CHECK_TIMEOUT_MS = 1_500;
export const CRM_ANSWER_TTL_MS = 60_000;
export const CRM_FAILURE_TTL_MS = 15_000;
const MAX_CACHED_ANSWERS = 1_000;
const REFUSAL_STATUSES = [401, 403];

type Answer = { member: boolean; ttlMs: number };

/** Keyed by a fingerprint of the bearer, so one caller never gets another caller's answer. */
const answers = new Map<string, { member: boolean; expiresAt: number }>();

export const clearCrmTeamCache = (): void => answers.clear();

const askApi = async (): Promise<Answer> => {
  try {
    await apiRequest(`${CRM_BASE_PATH}/eu`, { schema: crmMeSchema, retry: false });
    return { member: true, ttlMs: CRM_ANSWER_TTL_MS };
  } catch (error) {
    const refused = REFUSAL_STATUSES.includes(toAraraError(error).status);
    return { member: false, ttlMs: refused ? CRM_ANSWER_TTL_MS : CRM_FAILURE_TTL_MS };
  }
};

const askWithDeadline = async (): Promise<Answer> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<Answer>((resolve) => {
    timer = setTimeout(
      () => resolve({ member: false, ttlMs: CRM_FAILURE_TTL_MS }),
      CRM_CHECK_TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([askApi(), deadline]);
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Whether the signed-in person is on the sales CRM team. Any doubt answers false: the CRM tools
 * stay hidden, and the API still refuses each call from anyone else.
 */
export const isCrmTeamMember = async (): Promise<boolean> => (await askWithDeadline()).member;

/** [isCrmTeamMember] remembered for a short while per bearer. Run it inside the request context. */
export const isCrmTeamBearer = async (token: string): Promise<boolean> => {
  const key = await fingerprint(token);
  const cached = answers.get(key);
  if (cached !== undefined && cached.expiresAt > Date.now()) return cached.member;
  const { member, ttlMs } = await askWithDeadline();
  if (answers.size >= MAX_CACHED_ANSWERS) answers.clear();
  answers.set(key, { member, expiresAt: Date.now() + ttlMs });
  return member;
};
