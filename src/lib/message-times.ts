import { z } from "zod";

/** Times the API records for a message, in ISO-8601 UTC. Older API builds leave it out. */
export const messageTimesSchema = z
  .object({
    createdAt: z.string().nullable().optional(),
    sentAt: z.string().nullable().optional(),
    deliveredAt: z.string().nullable().optional(),
    readAt: z.string().nullable().optional(),
    failedAt: z.string().nullable().optional(),
    receivedAt: z.string().nullable().optional(),
  })
  .passthrough();

export type MessageTimes = z.infer<typeof messageTimesSchema>;

export const DISPLAY_TIME_ZONE = "America/Sao_Paulo";

const LABELS: ReadonlyArray<[keyof MessageTimes, string]> = [
  ["createdAt", "requested"],
  ["sentAt", "sent"],
  ["deliveredAt", "delivered"],
  ["readAt", "read"],
  ["failedAt", "failed"],
  ["receivedAt", "received"],
];

const formatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: DISPLAY_TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** One instant as `dd/mm/aaaa hh:mm:ss` in Brasília time, or undefined when it is not a date. */
export const formatBrasilia = (iso: string): string | undefined => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return undefined;
  return formatter.format(date).replace(",", "");
};

/** "sent 10/12/2026 10:42:21, delivered ... (Brasília time)", or "" when no time is known. */
export const describeMessageTimes = (times: MessageTimes | null | undefined): string => {
  if (!times) return "";
  const parts = LABELS.flatMap(([key, label]) => {
    const value = times[key];
    const formatted = typeof value === "string" ? formatBrasilia(value) : undefined;
    return formatted ? [`${label} ${formatted}`] : [];
  });
  return parts.length === 0 ? "" : `${parts.join(", ")} (Brasília time)`;
};
