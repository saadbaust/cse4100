"use client";

import { Field, FormPart } from "@/components/form";
import type { PlacementInput } from "@/lib/registration";

export type PlacementValues = {
  companyName: string;
  website: string | null;
  address: string;
  startsOn: string | null;
  endsOn: string | null;
} & Omit<PlacementInput, "company" | "startsOn" | "endsOn">;

/** Reads the fields below from a form. */
export function readPlacement(form: FormData): PlacementInput {
  const text = (name: string) => String(form.get(name) ?? "");
  return {
    company: { name: text("companyName"), website: text("website"), address: text("address") },
    contactName: text("contactName"),
    contactDesignation: text("contactDesignation"),
    contactEmail: text("contactEmail"),
    contactPhone: text("contactPhone"),
    typeOfWork: text("typeOfWork"),
    startsOn: text("startsOn"),
    endsOn: text("endsOn"),
  };
}

type Props = { values?: PlacementValues; titles: [string, string] };

export function PlacementFields({ values, titles }: Props) {
  return (
    <>
      <FormPart title={titles[0]}>
        <Field label="Company name" name="companyName" defaultValue={values?.companyName ?? ""} autoComplete="organization" required maxLength={150} />
        <Field label="Website (optional)" name="website" defaultValue={values?.website ?? ""} inputMode="url" autoCapitalize="none" maxLength={200} />
        <Field label="Company address" name="address" defaultValue={values?.address ?? ""} autoComplete="off" required maxLength={300} />
        <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Name of the HR officer or responsible person"
          hint="Write a person's name here, not a phone number."
          name="contactName" defaultValue={values?.contactName ?? ""}
          autoComplete="off"
          required
          maxLength={120}
        />
        <Field
          label="Job title of this person"
          hint="For example: HR Manager."
          name="contactDesignation" defaultValue={values?.contactDesignation ?? ""}
          autoComplete="off"
          required
          maxLength={120}
        />
        <Field
          label="Email address of the company"
          hint="We write to the company at this address, so check it carefully."
          name="contactEmail" defaultValue={values?.contactEmail ?? ""}
          type="email"
          autoComplete="off"
          required
          maxLength={200}
        />
        <Field
          label="Phone number of the company"
          hint="The number of this person or of the office."
          name="contactPhone" defaultValue={values?.contactPhone ?? ""}
          type="tel"
          autoComplete="off"
          required
          maxLength={25}
        />
        </div>
        <Field label="Work that your team will do there" hint="A few words, for example: web development or networking." name="typeOfWork" defaultValue={values?.typeOfWork ?? ""} required maxLength={200} />
      </FormPart>

      <FormPart title={titles[1]}>
        <p className="text-muted">The attachment must cover at least 14 days. The first and the last day count.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Start date" name="startsOn" defaultValue={values?.startsOn ?? ""} type="date" required />
          <Field label="End date" name="endsOn" defaultValue={values?.endsOn ?? ""} type="date" required />
        </div>
      </FormPart>
    </>
  );
}
