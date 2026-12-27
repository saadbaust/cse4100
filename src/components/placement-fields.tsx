"use client";

import { type ReactNode, useState } from "react";
import { Field, FormPart, SelectField } from "@/components/form";
import { fullCompanyText, isFullCompany, isSameCompany } from "@/lib/company-name";
import type { PlacementInput } from "@/lib/registration";

/** What all groups of a company share. */
export type CompanyValues = {
  companyName: string;
  website: string | null;
  address: string;
} & Pick<PlacementInput, "contactName" | "contactDesignation" | "contactEmail" | "contactPhone">;
export type PlacementValues = CompanyValues & { typeOfWork: string; startsOn: string | null; endsOn: string | null };
/** The main companies that a teacher has chosen, and the names of the full ones. */
export type Choices = { mains: { id: string; name: string; address: string; website: string | null; isFull: boolean }[]; full: string[] };

const OTHER = "other";

/** Reads the fields below from a form. Of a main company, only the ID is sent. The server knows its details. */
export function readPlacement(form: FormData): PlacementInput & { mainId?: string } {
  const text = (name: string) => String(form.get(name) ?? "");
  const mainId = text("mainId");
  return {
    ...(mainId && mainId !== OTHER ? { mainId } : {}),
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

export function CompanyFields({ values, note }: { values?: CompanyValues; /** A message about the name while it is typed. */ note?: (name: string) => ReactNode }) {
  const [name, setName] = useState(values?.companyName ?? "");
  return (
    <>
      <div>
        <Field
          label="Company name"
          name="companyName"
          defaultValue={values?.companyName ?? ""}
          onChange={({ target }) => setName(target.value)}
          autoComplete="organization"
          required
          maxLength={150}
        />
        <div role="alert" className="mt-1 text-xs wrap-anywhere empty:hidden">
          {note?.(name)}
        </div>
      </div>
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
    </>
  );
}

type Props = {
  values?: PlacementValues;
  titles: [string, string];
  choices: Choices;
  /** Leaders can't choose a full company, but teachers can. */
  forLeader?: boolean;
};

export function PlacementFields({ values, titles, choices: { mains, full }, forLeader }: Props) {
  // Saved details are always shown, so that every one of them can be corrected.
  const [chosen, setChosen] = useState(mains.length === 0 || values?.companyName ? OTHER : "");
  const main = mains.find(({ id }) => id === chosen);
  const note = (name: string) => {
    if (forLeader && isFullCompany(name, full)) return <p className="font-medium text-error">{fullCompanyText(name)}</p>;
    return mains.some((other) => isSameCompany(other.name, name)) && <p className="text-muted">This company is also in the list above. Choose it there to use its saved details. What you write here is kept as you write it.</p>;
  };
  return (
    <>
      <FormPart title={titles[0]}>
        {mains.length > 0 && (
          <SelectField
            label="Company"
            name="mainId"
            value={chosen}
            onChange={({ target }) => setChosen(target.value)}
            required
            options={[
              { value: "", label: "Choose a company" },
              ...mains.map(({ id, name, isFull }) => ({ value: id, label: isFull ? `${name} (full)` : name, disabled: forLeader && isFull })),
              { value: OTHER, label: "Another company (write its details)" },
            ]}
          />
        )}
        {main && (
          <div className="rounded-lg bg-page p-3 wrap-anywhere">
            <p className="font-semibold">{main.name}</p>
            <p>{main.address}</p>
            {main.website && <p className="text-muted">{main.website}</p>}
            {forLeader && main.isFull && <p className="text-xs font-medium text-error">{fullCompanyText(main.name)}</p>}
          </div>
        )}
        {chosen === OTHER && <CompanyFields values={values} note={note} />}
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
