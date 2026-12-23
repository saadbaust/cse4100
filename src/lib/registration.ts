import { z } from "zod";
import { line, phone, website } from "./contact";

export const MIN_DAYS = 14;
export const MAX_MEMBERS = 20;

/** Both the first and the last day count. */
export const countDays = (first: string, last: string) => (Date.parse(last) - Date.parse(first)) / 86_400_000 + 1;

const company = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("saved"), id: z.uuid("Choose the company again.") }),
  z.object({
    kind: z.literal("new"),
    name: line("Enter the company name.", 150, "The company name is too long."),
    website,
    address: line("Enter the company address.", 300, "The company address is too long."),
  }),
]);

const placementFields = z.object({
  company,
  contactName: line("Enter the name of the HR or contact person.", 120, "The name of the contact person is too long."),
  contactDesignation: line("Enter the designation of the contact person.", 120, "The designation is too long."),
  contactEmail: z.string().trim().toLowerCase().pipe(z.email("Enter the official email of the company, such as hr@example.com.").max(200)),
  contactPhone: phone("the company's"),
  typeOfWork: line("Enter the type of work.", 200, "The type of work is too long."),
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
