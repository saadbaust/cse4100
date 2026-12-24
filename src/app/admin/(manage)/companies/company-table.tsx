"use client";

import Link from "next/link";
import { useState } from "react";
import { ActionForm, SelectField } from "@/components/form";
import { Sheet, sheetLink } from "@/components/sheet";
import { Card, Label } from "@/components/ui";
import { groupName } from "@/lib/groups";
import { semesterPath } from "@/lib/semester-address";
import type { Company } from "@/server/services/companies";
import { merge } from "./actions";

export function CompanyTable({ companies }: { companies: Company[] }) {
  const [ticked, setTicked] = useState<string[]>([]);
  // A company that was merged is not in the list any more.
  const chosen = companies.filter(({ key }) => ticked.includes(key));
  // The spelling that most teams use is offered first.
  const names = [...chosen].sort((a, b) => b.entries.length - a.entries.length);
  return (
    <div className="space-y-5">
      <Sheet label="Companies">
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">Choose</span>
            </th>
            <th scope="col">Company</th>
            <th scope="col">Address</th>
            <th scope="col">Website</th>
            <th scope="col">Groups</th>
          </tr>
        </thead>
        <tbody>
          {companies.map((company) => (
            <tr key={company.key} className={ticked.includes(company.key) ? "bg-green-light" : company.similar ? "bg-warning-light" : undefined}>
              <td>
                <input
                  type="checkbox"
                  checked={ticked.includes(company.key)}
                  onChange={({ target }) => setTicked(target.checked ? [...ticked, company.key] : ticked.filter((key) => key !== company.key))}
                  aria-label={`Choose ${company.name}`}
                  className="block size-6 accent-green sm:size-4"
                />
              </td>
              <td className="min-w-48 font-medium">
                {company.name} {company.similar && <Label tone="gold">Maybe the same</Label>}
              </td>
              <td className="min-w-48">{company.address}</td>
              <td>
                {company.website && (
                  <a href={company.website} target="_blank" rel="noopener noreferrer" className={`${sheetLink} break-all`}>
                    {company.website.replace(/^https?:\/\/(www\.)?|\/$/g, "")}
                  </a>
                )}
              </td>
              <td className="min-w-40">
                {company.entries.length === 0 && "None now"}
                <span className="flex flex-wrap gap-x-3">
                  {company.entries.map((entry) => (
                    <Link key={entry.placementId} href={`${semesterPath({ id: entry.semesterId, name: entry.semester })}/teams/${entry.teamId}`} className={sheetLink}>
                      {entry.semester}: {entry.groupNumber === null ? "waiting" : groupName(entry.groupNumber)}
                      {!entry.isActive && " (earlier)"}
                    </Link>
                  ))}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </Sheet>
      {chosen.length > 1 ? (
        <Card className="sticky bottom-3 z-2 space-y-3 border-green! shadow-lg">
          <h2 className="text-base font-semibold">Merge {chosen.length} companies into one</h2>
          <p className="text-muted">All their groups get this name, address and website. This can&apos;t be undone.</p>
          <ActionForm
            action={async (_state, form) => {
              const result = await merge({ keys: chosen.map(({ key }) => key), keep: form.get("keep") });
              if (result.saved) setTicked([]);
              return result;
            }}
            submit="Merge"
            busy="Merging…"
            confirm={`Merge ${chosen.map(({ name }) => name).join(", ")}?`}
            inline
          >
            <SelectField key={names.map(({ key }) => key).join()} label="Keep the details of" name="keep" options={names.map(({ key, name, address }) => ({ value: key, label: `${name}, ${address}`.slice(0, 90) }))} />
          </ActionForm>
        </Card>
      ) : (
        <p className="text-muted">Tick two or more companies to merge them.</p>
      )}
    </div>
  );
}
