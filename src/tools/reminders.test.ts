import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "../lib/api.js";
import { fakeServer, respondWith } from "./harness.js";
import { registerReminderTools } from "./reminders.js";

vi.mock("../lib/api.js", () => ({ apiRequest: vi.fn() }));
const mockedApi = vi.mocked(apiRequest);

const APPOINTMENT = "4f0c1d1e-8f3a-4a52-9a2b-1c2d3e4f5a6b";
const consult = {
  patientName: "Ana",
  patientPhone: "+5511999998888",
  scheduledAt: "2026-12-20T14:30:00-03:00",
  appointmentType: "CONSULTA",
};

describe("reminder tools", () => {
  const { server, call } = fakeServer();
  registerReminderTools(server);
  beforeEach(() => mockedApi.mockReset());

  it("schedules one appointment on the single route", async () => {
    respondWith(mockedApi, { id: APPOINTMENT });
    await call("schedule_reminders", { appointments: [consult] });
    expect(mockedApi).toHaveBeenCalledWith(
      "/v1/appointments",
      expect.objectContaining({
        method: "POST",
        body: consult,
        idempotencyKey: expect.any(String) as unknown as string,
      }),
    );
  });

  it("schedules many appointments on the batch route", async () => {
    respondWith(mockedApi, { created: 2 });
    const result = await call("schedule_reminders", {
      appointments: [consult, { ...consult, patientName: "Bia" }],
    });
    expect(mockedApi).toHaveBeenCalledWith(
      "/v1/appointments/batch",
      expect.objectContaining({
        body: { appointments: [consult, { ...consult, patientName: "Bia" }] },
      }),
    );
    expect(result.content[0]?.text).toContain("2 appointment(s)");
  });

  it("refuses a date without offset and a phone outside E.164", async () => {
    const result = await call("schedule_reminders", {
      appointments: [{ ...consult, scheduledAt: "2026-12-20 14:30", patientPhone: "11999998888" }],
    });
    expect(result.isError).toBe(true);
    expect(mockedApi).not.toHaveBeenCalled();
  });

  it("lists with the filters given and cancels by id", async () => {
    respondWith(mockedApi, { data: [] });
    await call("list_reminders", { status: "CONFIRMED", from: "2026-12-01", page: 0 });
    expect(mockedApi).toHaveBeenCalledWith(
      "/v1/appointments?status=CONFIRMED&from=2026-12-01&page=0",
      expect.anything(),
    );

    respondWith(mockedApi, { status: "CANCELLED" });
    await call("cancel_reminder", { appointmentId: APPOINTMENT });
    expect(mockedApi).toHaveBeenLastCalledWith(
      `/v1/appointments/${APPOINTMENT}/cancel`,
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("replaces the rules with the full list", async () => {
    const rules = [
      {
        kind: "REMINDER",
        daysBefore: 1,
        sendTime: "09:00",
        templateName: "lembrete",
        active: true,
      },
    ];
    respondWith(mockedApi, { rules });
    await call("set_reminder_rules", { rules });
    expect(mockedApi).toHaveBeenCalledWith(
      "/v1/appointments/reminder-rules",
      expect.objectContaining({ method: "PUT", body: { rules } }),
    );
  });

  it("refuses a rule without what the API requires", async () => {
    const result = await call("set_reminder_rules", {
      rules: [{ daysBefore: 1, sendTime: "09:00", templateName: "lembrete" }],
    });
    expect(result.structuredContent.error?.code).toBe("INVALID_INPUT");
    expect(mockedApi).not.toHaveBeenCalled();
  });

  it("refuses a send time that is not HH:mm", async () => {
    const result = await call("set_reminder_rules", { rules: [{ sendTime: "9h" }] });
    expect(result.structuredContent.error?.code).toBe("INVALID_INPUT");
  });
});
