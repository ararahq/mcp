import { describe, expect, it } from "vitest";
import { describeMessageTimes, formatBrasilia } from "./message-times.js";

describe("formatBrasilia", () => {
  it("shows a UTC instant in Brasília time to the second", () => {
    expect(formatBrasilia("2026-12-10T13:42:21Z")).toBe("10/12/2026 10:42:21");
  });

  it("returns undefined for a value that is not a date", () => {
    expect(formatBrasilia("ontem")).toBeUndefined();
  });
});

describe("describeMessageTimes", () => {
  it("lists every known time in order", () => {
    const text = describeMessageTimes({
      createdAt: "2026-12-10T13:42:20.123Z",
      sentAt: "2026-12-10T13:42:21Z",
      deliveredAt: "2026-12-10T13:42:23Z",
      readAt: "2026-12-10T13:50:05Z",
      failedAt: null,
    });
    expect(text).toBe(
      "requested 10/12/2026 10:42:20, sent 10/12/2026 10:42:21, delivered 10/12/2026 10:42:23, read 10/12/2026 10:50:05 (Brasília time)",
    );
  });

  it("is empty when the API sent no times", () => {
    expect(describeMessageTimes(undefined)).toBe("");
    expect(describeMessageTimes({ sentAt: null })).toBe("");
  });
});
