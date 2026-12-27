import { describe, expect, it } from "vitest";
import { EMAIL_WORDS, type EmailWord, fillEmail, fillEmailForGroups, FIRST_EMAIL, gmailAddress, isTooLong, mailtoAddress } from "@/lib/company-email";
import { emailTextSchema } from "@/lib/company-email-schema";
import { isFullCompany, mayBeFullCompany, simpleCompanyName } from "@/lib/company-name";

const values = Object.fromEntries(Object.keys(EMAIL_WORDS).map((word) => [word, `<${word}>`])) as Record<EmailWord, string>;

describe("the email to a company", () => {
  it("starts with a text that uses only known words and fills them all", () => {
    expect(emailTextSchema.parse(FIRST_EMAIL)).toEqual(FIRST_EMAIL);
    const { subject, body } = fillEmail(FIRST_EMAIL, values);
    expect(subject + body).not.toMatch(/[{}]/);
    expect(body).toContain("<students>");
  });

  it("refuses unknown words, a subject of two lines and an empty text", () => {
    const read = (change: object) => emailTextSchema.safeParse({ ...FIRST_EMAIL, ...change }).error?.issues[0]?.message;
    expect(read({ body: "Dear {{boss}}" })).toContain("does not know {{boss}}");
    expect(read({ body: "{{constructor}}" })).toContain("does not know");
    expect(read({ subject: "One\nBcc: someone@example.test" })).toContain("one line");
    expect(read({ body: "  " })).toContain("Write the email");
  });

  it("never treats a name as a word to fill, and leaves no hole for an empty value", () => {
    const email = fillEmail({ subject: "{{ Company }}", body: "{{contact}}\n\n{{teacher}}\n{{ teacher_title }}\n{{group}}\n\n{{teacher_title}}\n\nEnd" }, { ...values, company: "A\nB", contact: "{{address}} $&", teacher_title: "" });
    expect(email).toEqual({ subject: "A B", body: "{{address}} $&\n\n<teacher>\n<group>\n\nEnd" });
  });

  it("leaves out a label without a value, but never a sentence", () => {
    const body = "Contact No: {{teacher_phone}}\nEmail: {{ teacher_email }}\nWe call {{teacher_phone}} soon.\nEnd";
    expect(fillEmail({ subject: "x", body }, { ...values, teacher_phone: "" }).body).toBe("Email: <teacher_email>\nWe call  soon.\nEnd");
  });

  it("opens a draft whose address can't be broken by special characters", () => {
    const text = { subject: "A & B?", body: "Line 1\nরহিম & to=evil@example.test#x" };
    const gmail = new URL(gmailAddress("me@example.test", "hr@example.test", text));
    expect(gmail.origin).toBe("https://mail.google.com");
    expect(Object.fromEntries(gmail.searchParams)).toMatchObject({ authuser: "me@example.test", view: "cm", to: "hr@example.test", su: text.subject, body: text.body.replace("\n", "\r\n") });
    const mail = new URL(mailtoAddress("hr+a?cc=evil@example.test", text));
    expect(decodeURIComponent(mail.pathname)).toBe("hr+a?cc=evil@example.test");
    expect([...mail.searchParams.keys()]).toEqual(["subject", "body"]);
  });
});

describe("one email for several groups", () => {
  const group = (n: number, start: string) => ({ ...values, group: `Group 0${n}`, students: `1. Student ${n} - 99000${n}`, contact: `Contact ${n}`, start, end: "30 Jan" });
  const text = { subject: "{{company}}: {{group}}", body: "Dear {{contact}},\n\n{{students}}\n\nPlanned dates: {{start}} to {{end}}\nThey come from {{ start }} until {{end}}. First day: {{start}}" };

  it("lists each group with its own dates and students, and has one greeting", () => {
    const { subject, body } = fillEmailForGroups(text, [group(3, "10 Jan"), group(5, "10 Jan"), group(7, "10 Jan")], group(5, "10 Jan"));
    expect(subject).toBe("<company>: Group 03, Group 05 and Group 07");
    expect(body).toBe(
      "Dear Contact 5,\n\nGroup 03 (10 Jan to 30 Jan)\n1. Student 3 - 990003\n\nGroup 05 (10 Jan to 30 Jan)\n1. Student 5 - 990005\n\nGroup 07 (10 Jan to 30 Jan)\n1. Student 7 - 990007\n\nPlanned dates: 10 Jan to 30 Jan\nThey come from 10 Jan until 30 Jan. First day: 10 Jan",
    );
  });

  it("never gives the dates of one group for all when they differ", () => {
    const { body } = fillEmailForGroups(text, [group(3, "10 Jan"), group(5, "15 Jan")], group(3, "10 Jan"));
    expect(body).toContain("Group 03 (10 Jan to 30 Jan)");
    expect(body).toContain("Group 05 (15 Jan to 30 Jan)");
    expect(body.split("\n\n").at(-1)).toBe("Planned dates: as given for each group\nThey come on the dates given for each group. First day: the first day given for each group");
  });

  it("does not put a very long text into the address", () => {
    const long = (letter: string, count: number) => isTooLong("me@example.test", "hr@example.test", { subject: "x", body: letter.repeat(count) });
    expect([long("a", 3000), long("a", 7000), long("র", 1000)]).toEqual([false, true, true]);
  });
});

it("finds different spellings of one company", () => {
  const same = ["ABC Tech Ltd.", "abc tech", "The ABC-Tech (Pvt.) Limited", "ＡＢＣ Tech Co"];
  expect(new Set(same.map(simpleCompanyName)).size).toBe(1);
  expect(simpleCompanyName("ABC Technology")).not.toBe(simpleCompanyName("ABC Tech"));
  expect(simpleCompanyName("রহিম লিমিটেড")).not.toBe("");
  expect(simpleCompanyName("Limited Co")).not.toBe("");
});

it("tells a full company from another one, and only warns teachers about a longer name", () => {
  const full = ["Invented Vanilla Ltd."];
  expect(["invented vanilla", "INVENTED-VANILLA", ""].map((name) => isFullCompany(name, full))).toEqual([true, true, false]);
  expect(isFullCompany("Invented Vanilla Rangpur", full)).toBe(false);
  expect(["Invented Vanilla Rangpur", "Other Company", ""].map((name) => mayBeFullCompany(name, full))).toEqual([true, false, false]);
});
