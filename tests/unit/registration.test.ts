import { describe, expect, it } from "vitest";
import { sameCode } from "@/lib/course-code";
import { formatDay } from "@/lib/dates";
import { countDays, registrationSchema } from "@/lib/registration";

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const valid = {
  leaderId: ID(1),
  phone: "+880 1000 000000",
  memberIds: [ID(2)],
  canTakeMore: false,
  idCardId: ID(3),
  company: { kind: "new", name: "Invented Company", website: "", address: "Invented Road 1" },
  contactName: "Invented Contact",
  contactDesignation: "HR",
  contactEmail: "HR@Example.test",
  contactPhone: "01000000000",
  typeOfWork: "Web development",
  startsOn: "2031-01-10",
  endsOn: "2031-01-23",
};
const problem = (change: object) => registrationSchema.safeParse({ ...valid, ...change }).error?.issues[0]?.message;
const company = (change: object) => ({ company: { ...valid.company, ...change } });

it("accepts the course code in every usual spelling", () => {
  for (const typed of ["XYZ 1234", "xyz 1234", "xyz-1234", "xyz1234", " XYZ–1234 ", "xyz ১২৩৪"]) expect(sameCode(typed, "XYZ 1234"), typed).toBe(true);
  for (const typed of ["", "1234", "xyz 12345", "xyz 123", "abc 1234"]) expect(sameCode(typed, "XYZ 1234"), typed).toBe(false);
});

describe("the registration form", () => {
  it("accepts a complete form and tidies it", () => {
    expect(registrationSchema.parse(valid)).toMatchObject({ contactEmail: "hr@example.test", company: { website: null } });
    expect(problem({ memberIds: [] })).toBeUndefined();
  });

  it("refuses a phone number or an email where a name or a job title belongs", () => {
    for (const wrong of ["+880 1000 000000", "01000000000", "০১০০০০০০০০০", "Invented Contact 01000000000", "hr@example.test"]) {
      expect(problem({ contactName: wrong }), wrong).toContain("Write a person's name");
      expect(problem({ contactDesignation: wrong }), wrong).toContain("Write a job title");
    }
    for (const right of ["রহিম", "Md. Invented-Name Jr. 2", "O'Invented"]) expect(problem({ contactName: right }), right).toBeUndefined();
  });

  it("needs at least 14 days, and both ends count", () => {
    expect(countDays("2031-01-10", "2031-01-23")).toBe(14);
    expect(countDays("2032-02-20", "2032-03-04")).toBe(14);
    expect(problem({ endsOn: "2031-01-22" })).toContain("at least 14 days");
    expect(problem({ endsOn: "2031-01-09" })).toContain("before the start date");
    expect(problem({ endsOn: "2031-02-30" })).toContain("end date");
    expect(formatDay("2031-01-10")).toBe("10 Jan 2031");
  });

  it("refuses a student who is named twice", () => {
    expect(problem({ memberIds: [ID(1)] })).toContain("named twice");
    expect(problem({ memberIds: [ID(2), ID(2)] })).toContain("named twice");
  });

  it("explains what is missing", () => {
    expect(problem({ leaderId: "" })).toContain("your own student ID");
    expect(problem({ phone: "call me" })).toContain("your phone number");
    expect(problem({ contactEmail: "nobody" })).toContain("email address of the company");
    expect(problem(company({ name: "  " }))).toContain("company name");
    expect(problem(company({ address: "" }))).toContain("company address");
    expect(problem({ contactName: "\u200B" })).toContain("HR officer");
  });

  it("accepts only normal web addresses", () => {
    const site = (website: string) => registrationSchema.safeParse({ ...valid, ...company({ website }) }).data?.company;
    expect(site("www.example.com")).toMatchObject({ website: "https://www.example.com/" });
    expect(site("http://example.com/a")).toMatchObject({ website: "http://example.com/a" });
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "example", "ftp://example.com", "https://me@example.com", "two words"]) {
      expect(site(bad), bad).toBeUndefined();
    }
  });

  it("removes line breaks, which could add lines to an email", () => {
    const text = "Invented\r\nBcc: someone@example.test";
    expect(registrationSchema.parse({ ...valid, typeOfWork: text }).typeOfWork).toBe("Invented Bcc: someone@example.test");
    expect(registrationSchema.safeParse({ ...valid, contactEmail: "a@example.test\nBcc: b@example.test" }).success).toBe(false);
  });
});
