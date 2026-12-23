import { expect, it } from "vitest";
import { isReplyLate, progressOf, stepOptions } from "@/lib/progress";
import { companyEmailSchema, EMAIL_KINDS, EMAIL_TEMPLATES, fillText, templateSchema } from "@/lib/templates";
import { buildMessage } from "@/server/google/gmail";
import { readMail } from "../support/fake-gmail";

it("writes a correct email with Bangla text and long lines", () => {
  const subject = "শিল্প প্রশিক্ষণ ".repeat(8).trim();
  const body = `${"Long text ".repeat(40)}\n\nরহিম`;
  const message = buildMessage({ fromName: "Training – ৪১০০", to: ["a@example.test", "b@example.test"], subject, body }, "mail@example.test");
  for (const row of message.split("\r\n")) expect(row.length).toBeLessThanOrEqual(78);
  expect(message).toMatch(/^[\x20-\x7e\r\n]*$/);
  expect(readMail(message)).toMatchObject({ from: "Training – ৪১০০ <mail@example.test>", to: "a@example.test, b@example.test", subject, body });
});

it("never lets a value add its own header", () => {
  const message = { fromName: "App", to: ["a@example.test"], subject: "Hello", body: "x" };
  expect(() => buildMessage({ ...message, subject: "Hi\r\nBcc: spy@example.test" }, "m@example.test")).toThrow("not valid");
  expect(() => buildMessage({ ...message, to: ["a@example.test\nBcc: b@example.test"] }, "m@example.test")).toThrow("not valid");
  const parsed = companyEmailSchema.safeParse({ kind: "company", teamIds: [crypto.randomUUID()], to: "a@example.test", subject: "Hi\r\nBcc: spy@example.test", body: "x" });
  expect(parsed.data?.subject).toBe("Hi Bcc: spy@example.test");
  expect(companyEmailSchema.safeParse({ ...parsed.data, to: "a@example.test, b@example.test" }).success).toBe(false);
});

it("fills texts, leaves out empty lines and refuses unknown or forgotten words", () => {
  expect(fillText("Dear {{ Contact }},\n\n{{teacher}}\n{{teacher_title}}\nEnd {{x}}", { contact: "C", teacher: "T" })).toBe("Dear C,\n\nT\nEnd ");
  for (const kind of EMAIL_KINDS) expect(templateSchema(kind).safeParse(EMAIL_TEMPLATES[kind]).success, kind).toBe(true);
  expect(templateSchema("company").safeParse({ subject: "x", body: "{{studnts}}" }).error?.issues[0]?.message).toContain("{{studnts}}");
  const email = { kind: "company", teamIds: [crypto.randomUUID()], to: "a@example.test", subject: "x", body: "Dear {{contact}}" };
  expect(companyEmailSchema.safeParse(email).error?.issues[0]?.message).toContain("double brackets");
});

it("works out the status from the finished steps", () => {
  const at = new Date("2031-01-10T00:00:00Z");
  const none = { emailedAt: null, lastEmailAt: null, confirmedAt: null, declinedAt: null, documentsReadyAt: null, collectedAt: null };
  const emailed = { ...none, emailedAt: at, lastEmailAt: at };
  expect(progressOf("pending", emailed)).toBe("pending");
  expect(progressOf("approved", none)).toBe("approved");
  expect(progressOf("approved", emailed)).toBe("emailed");
  expect(progressOf("approved", { ...emailed, confirmedAt: at, declinedAt: at })).toBe("declined");
  expect(isReplyLate("emailed", emailed, new Date("2031-01-14T23:59:59Z"))).toBe(false);
  expect(isReplyLate("emailed", emailed, new Date("2031-01-15T00:00:00Z"))).toBe(true);
  expect(stepOptions("approved")).toEqual({ next: [], back: null });
});
