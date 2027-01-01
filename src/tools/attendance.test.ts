import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "../lib/api.js";
import { AraraError } from "../lib/errors.js";
import { registerAttendanceTools } from "./attendance.js";
import { fakeServer, respondWith } from "./harness.js";

vi.mock("../lib/api.js", () => ({ apiRequest: vi.fn() }));
const mockedApi = vi.mocked(apiRequest);

const CONVERSATION = "4f0c1d1e-8f3a-4a52-9a2b-1c2d3e4f5a6b";
const MEMBER = "7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const QUEUE = "0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e";

describe("attendance tools", () => {
  const { server, call } = fakeServer();
  registerAttendanceTools(server);
  beforeEach(() => mockedApi.mockReset());

  it("lists the inbox with only the filters that were given, search sent as q", async () => {
    respondWith(mockedApi, { data: [], pagination: { page: 0 } });
    await call("list_conversations", { attention: "waiting", search: "Ana", page: 0 });
    expect(mockedApi).toHaveBeenCalledWith(
      "/v1/conversations?attention=NO_HUMAN&q=Ana&page=0",
      expect.anything(),
    );
  });

  it.each([
    ["mine", "assignee=me"],
    ["unassigned", "assignee=UNASSIGNED"],
    ["closed", "status=CLOSED"],
  ])("turns attention %s into the filter the API has", async (attention, query) => {
    respondWith(mockedApi, { content: [] });
    await call("list_conversations", { attention, page: 0 });
    expect(mockedApi).toHaveBeenCalledWith(`/v1/conversations?${query}&page=0`, expect.anything());
  });

  it("refuses two filters on the assignee at once", async () => {
    const result = await call("list_conversations", { attention: "mine", assignee: MEMBER });
    expect(result.structuredContent.error?.code).toBe("INVALID_INPUT");
    expect(mockedApi).not.toHaveBeenCalled();
  });

  it("assigns a conversation and takes it back with a null user", async () => {
    respondWith(mockedApi, { assigneeId: MEMBER });
    await call("assign_conversation", { conversationId: CONVERSATION, userId: MEMBER });
    expect(mockedApi).toHaveBeenCalledWith(
      `/v1/conversations/${CONVERSATION}/assignee`,
      expect.objectContaining({ method: "PATCH", body: { userId: MEMBER } }),
    );

    respondWith(mockedApi, { assigneeId: null });
    const result = await call("assign_conversation", {
      conversationId: CONVERSATION,
      userId: null,
    });
    expect(mockedApi).toHaveBeenLastCalledWith(
      `/v1/conversations/${CONVERSATION}/assignee`,
      expect.objectContaining({ body: { userId: null } }),
    );
    expect(result.content[0]?.text).toContain("nobody");
  });

  it("closes a conversation without retrying", async () => {
    respondWith(mockedApi, { closed: true });
    await call("close_conversation", { conversationId: CONVERSATION });
    expect(mockedApi).toHaveBeenCalledWith(
      `/v1/conversations/${CONVERSATION}/close`,
      expect.objectContaining({ method: "POST", retry: false }),
    );
  });

  it("creates a queue with POST and replaces one with PUT", async () => {
    respondWith(mockedApi, { id: QUEUE });
    await call("save_attendance_queue", { name: "Vendas", memberIds: [MEMBER] });
    expect(mockedApi).toHaveBeenCalledWith(
      "/v1/attendance/queues",
      expect.objectContaining({ method: "POST", body: { name: "Vendas", memberIds: [MEMBER] } }),
    );

    respondWith(mockedApi, { data: [{ id: QUEUE, members: [{ userId: MEMBER, name: "Ana" }] }] });
    respondWith(mockedApi, { id: QUEUE });
    await call("save_attendance_queue", { queueId: QUEUE, name: "Vendas", confidential: true });
    expect(mockedApi).toHaveBeenLastCalledWith(
      `/v1/attendance/queues/${QUEUE}`,
      expect.objectContaining({
        method: "PUT",
        body: { name: "Vendas", memberIds: [MEMBER], confidential: true },
      }),
    );
  });

  it("refuses a queue name longer than the API takes", async () => {
    const result = await call("save_attendance_queue", { name: "x".repeat(61) });
    expect(result.structuredContent.error?.code).toBe("INVALID_INPUT");
  });

  it("deletes a queue", async () => {
    respondWith(mockedApi, "");
    const result = await call("delete_attendance_queue", { queueId: QUEUE });
    expect(mockedApi).toHaveBeenCalledWith(
      `/v1/attendance/queues/${QUEUE}`,
      expect.objectContaining({ method: "DELETE" }),
    );
    expect(result.structuredContent.data).toEqual({ deleted: true, queueId: QUEUE });
  });

  it("reads the settings of one number", async () => {
    respondWith(mockedApi, { mode: "TEAM" });
    await call("get_attendance_settings", { numberId: QUEUE });
    expect(mockedApi).toHaveBeenCalledWith(
      `/v1/attendance/settings?numberId=${QUEUE}`,
      expect.anything(),
    );
  });

  const hours = {
    timezone: "America/Sao_Paulo",
    days: [{ weekday: 1, open: "08:00", close: "18:00" }],
  };
  const menu = { greeting: "Oi", invalidReply: "?", options: [] };

  it("keeps what is stored when only one setting changes", async () => {
    respondWith(mockedApi, {
      mode: "MENU",
      menu,
      businessHours: hours,
      outOfHoursMessage: "Voltamos amanhã.",
      surveyEnabled: false,
    });
    respondWith(mockedApi, { mode: "MENU" });
    const result = await call("update_attendance_settings", { autoCloseAfterMinutes: null });
    expect(mockedApi).toHaveBeenLastCalledWith(
      "/v1/attendance/settings",
      expect.objectContaining({
        method: "PUT",
        body: {
          mode: "MENU",
          menu,
          businessHours: hours,
          outOfHoursMessage: "Voltamos amanhã.",
          autoCloseAfterMinutes: null,
        },
      }),
    );
    expect(result.content[0]?.text).toContain("updated: autoCloseAfterMinutes.");
  });

  it("does not send default hours back without an out of hours message", async () => {
    respondWith(mockedApi, {
      mode: "TEAM",
      menu: null,
      businessHours: hours,
      outOfHoursMessage: null,
    });
    respondWith(mockedApi, { mode: "BRAIN_AUTO" });
    await call("update_attendance_settings", { mode: "BRAIN_AUTO" });
    expect(mockedApi).toHaveBeenLastCalledWith(
      "/v1/attendance/settings",
      expect.objectContaining({ body: { mode: "BRAIN_AUTO" } }),
    );
  });

  it("refuses an unknown attendance mode before calling the API", async () => {
    const result = await call("update_attendance_settings", { mode: "ROBOT" });
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error?.code).toBe("INVALID_INPUT");
    expect(mockedApi).not.toHaveBeenCalled();
  });

  it("explains that a narrow key cannot reach the dashboard routes", async () => {
    mockedApi.mockRejectedValueOnce(new AraraError("FORBIDDEN", "Forbidden", 403, false));
    const result = await call("list_attendance_queues");
    expect(result.structuredContent.error?.code).toBe("ADMIN_ACCESS_REQUIRED");
    expect(result.content[0]?.text).toContain("chave ADMIN");
  });

  it("keeps the API sentence for a plan lock", async () => {
    mockedApi.mockRejectedValueOnce(
      new AraraError("PLAN_FEATURE_LOCKED", "Disponível no Voo.", 403, false),
    );
    const result = await call("list_attendance_queues");
    expect(result.structuredContent.error?.code).toBe("PLAN_FEATURE_LOCKED");
  });
});
