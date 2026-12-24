import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, formatPeriod, fromDhakaInput, toDhakaInput } from "@/lib/dates";

describe("Dhaka time", () => {
  it("reads what the person typed as Dhaka time and shows it the same way", () => {
    const date = fromDhakaInput("2027-01-10T17:00")!;
    expect(date.toISOString()).toBe("2027-01-10T11:00:00.000Z");
    expect(formatDateTime(date)).toBe("10 Jan 2027, 5:00 pm");
    expect(toDhakaInput(date)).toBe("2027-01-10T17:00");
  });

  it("uses the Dhaka day, not the UTC day", () => {
    const lateEvening = new Date("2027-01-10T19:30:00Z");
    expect(formatDate(lateEvening)).toBe("11 Jan 2027");
    expect(formatDateTime(lateEvening)).toBe("11 Jan 2027, 1:30 am");
  });

  it("refuses impossible dates", () => {
    for (const text of ["", "tomorrow", "2027-02-30T10:00", "2027-13-01T10:00", "2027-01-10"]) {
      expect(fromDhakaInput(text), text).toBeNull();
    }
  });
});

it("writes a period as short as possible", () => {
  expect(formatPeriod("2027-01-06", "2027-01-21")).toBe("6 Jan – 21 Jan 2027");
  expect(formatPeriod("2026-12-28", "2027-01-11")).toBe("28 Dec 2026 – 11 Jan 2027");
  expect(formatPeriod(null, null)).toBe("");
});
