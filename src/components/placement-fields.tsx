"use client";

import { useState } from "react";
import { Field, FormPart, SelectField } from "@/components/form";
import type { PlacementInput } from "@/lib/registration";

export type Company = { id: string; name: string; website: string | null; address: string };
export type PlacementValues = {
  companyId: string | null;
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
    company: text("companyId")
      ? { kind: "saved", id: text("companyId") }
      : { kind: "new", name: text("companyName"), website: text("website"), address: text("address") },
    contactName: text("contactName"),
    contactDesignation: text("contactDesignation"),
    contactEmail: text("contactEmail"),
    contactPhone: text("contactPhone"),
    typeOfWork: text("typeOfWork"),
    startsOn: text("startsOn"),
    endsOn: text("endsOn"),
  };
}

type Props = { companies: Company[]; values?: PlacementValues; titles: [string, string] };

export function PlacementFields({ companies, values, titles }: Props) {
  const [companyId, setCompanyId] = useState(companies.find(({ id }) => id === values?.companyId)?.id ?? "");
  const company = companies.find(({ id }) => id === companyId);
  return (
    <>
      <FormPart title={titles[0]}>
        {companies.length > 0 && (
          <SelectField
            label="Company"
            name="companyId"
            value={companyId}
            onChange={(event) => setCompanyId(event.currentTarget.value)}
            options={[{ value: "", label: "Add a new company" }, ...companies.map(({ id, name }) => ({ value: id, label: name }))]}
          />
        )}
        {company ? (
          <p className="break-words text-muted">
            {company.address}
            {company.website && <span className="block">{company.website}</span>}
          </p>
        ) : (
          <>
            <Field label="Company name" name="companyName" defaultValue={values?.companyName ?? ""} autoComplete="organization" required maxLength={150} />
            <Field label="Website (optional)" name="website" defaultValue={values?.website ?? ""} inputMode="url" autoCapitalize="none" maxLength={200} />
            <Field label="Company address" name="address" defaultValue={values?.address ?? ""} autoComplete="off" required maxLength={300} />
          </>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
        <Field label="HR or contact person" name="contactName" defaultValue={values?.contactName ?? ""} autoComplete="off" required maxLength={120} />
        <Field label="Designation" name="contactDesignation" defaultValue={values?.contactDesignation ?? ""} autoComplete="off" required maxLength={120} />
        <Field
          label="Official email"
          hint="We write to the company at this address, so check it carefully."
          name="contactEmail" defaultValue={values?.contactEmail ?? ""}
          type="email"
          autoComplete="off"
          required
          maxLength={200}
        />
        <Field label="Company phone" name="contactPhone" defaultValue={values?.contactPhone ?? ""} type="tel" autoComplete="off" required maxLength={25} />
        </div>
        <Field label="Type of work" hint="For example: web development or networking." name="typeOfWork" defaultValue={values?.typeOfWork ?? ""} required maxLength={200} />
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
