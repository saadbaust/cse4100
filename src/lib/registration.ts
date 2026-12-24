import { z } from "zod";
import { line, phone, website } from "./contact";

export const MIN_DAYS = 14;
export const MAX_MEMBERS = 20;

/** Both the first and the last day count. */
export const countDays = (first: string, last: string) => (Date.parse(last) - Date.parse(first)) / 86_400_000 + 1;

const company = z.object({
  name: line("Enter the company name.", 150, "The company name is too long."),
  website,
  address: line("Enter the company address.", 300, "The company address is too long."),
});

/** Leaders wrote a phone number or an email in these fields. */
const noContactDetails = (text: string) => !text.includes("@") && (text.match(/\p{Nd}/gu) ?? []).length < 5;

const contact = {
  contactName: line("Enter the name of the HR officer or responsible person.", 120, "The name of the HR officer or responsible person is too long.").refine(
    noContactDetails,
    "Write a person's name in “Name of the HR officer or responsible person”, not a phone number or an email.",
  ),
  contactDesignation: line("Enter the job title of the HR officer or responsible person.", 120, "The job title is too long.").refine(
    noContactDetails,
    "Write a job title such as HR Manager in “Job title of this person”, not a phone number or an email.",
  ),
  contactEmail: z.string().trim().toLowerCase().pipe(z.email("Enter the email address of the company, such as hr@example.com.").max(200)),
  contactPhone: phone("the company's"),
};

const placementFields = z.object({
  company,
  ...contact,
  typeOfWork: line("Enter the work that your team will do there.", 200, "The work that your team will do is too long. Write a few words."),
  startsOn: z.iso.date("Choose the start date."),
  endsOn: z.iso.date("Choose the end date."),
});

type Dates = { startsOn: string; endsOn: string };
const inOrder = [({ startsOn, endsOn }: Dates) => endsOn >= startsOn, "The end date is before the start date."] as const;
const longEnough = [
  ({ startsOn, endsOn }: Dates) => countDays(startsOn, endsOn) >= MIN_DAYS,
  `The dates must cover at least ${MIN_DAYS} days.`,
] as const;

export const placementSchema = placementFields.refine(...inOrder).refine(...longEnough);
export type Placement = z.output<typeof placementSchema>;
export type PlacementInput = z.input<typeof placementSchema>;

/** What all groups of a company share. The kind of work and the dates belong to each group. */
export const companyInfoSchema = z.object({ companyName: company.shape.name, website, address: company.shape.address, ...contact });
export type CompanyInfo = z.output<typeof companyInfoSchema>;

const memberIds = z.array(z.uuid()).max(MAX_MEMBERS, `A team can name at most ${MAX_MEMBERS} other members.`);

export const registrationSchema = placementFields
  .extend({
    leaderId: z.uuid("Choose your own student ID from the list."),
    phone: phone("your"),
    memberIds,
    canTakeMore: z.boolean(),
    idCardId: z.uuid("Choose the photo of your ID card."),
  })
  .refine(({ leaderId, memberIds }) => new Set([leaderId, ...memberIds]).size === memberIds.length + 1, "A student is named twice.")
  .refine(...inOrder)
  .refine(...longEnough);
export type Registration = z.output<typeof registrationSchema>;
export type RegistrationInput = z.input<typeof registrationSchema>;

export const memberChangeSchema = z
  .object({ add: memberIds, remove: memberIds })
  .refine(({ add, remove }) => add.length + remove.length > 0, "Choose who to add or remove.")
  .refine(({ add, remove }) => new Set([...add, ...remove]).size === add.length + remove.length, "A student is named twice.");
export type MemberChange = z.output<typeof memberChangeSchema>;
