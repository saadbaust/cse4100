"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { ActionForm, SelectField } from "@/components/form";
import { centerCell, OneLine, serialCell, Sheet, SheetBar, sheetButton, sheetLink, SheetTotal, StatusText, tints } from "@/components/sheet";
import { Card, Message } from "@/components/ui";
import type { FormState } from "@/lib/form-state";
import { groupName } from "@/lib/groups";
import type { SemesterCompany } from "@/server/services/semester-companies";
import { makeFull, makeMain, merge, remove } from "./actions";

type Props = { companies: SemesterCompany[]; semesterId: string; path: string; canEdit: boolean };

const headings = ["SL", "Company", "Address", "Contact person", "Email", "Groups", "Students", "Status"];

export function CompanyTable({ companies, semesterId, path, canEdit }: Props) {
  const [ticked, setTicked] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  const [busy, start] = useTransition();
  // A company that was merged or changed is not in the list any more.
  const chosen = companies.filter(({ key }) => ticked.includes(key));
  // The main one is offered first, then the one with most students.
  const offered = [...chosen].sort((a, b) => Number(b.isMain) - Number(a.isMain) || b.students - a.students);
  const run = (work: () => Promise<FormState>, question?: string) => {
    if (question && !window.confirm(question)) return;
    start(async () => setError((await work()).error));
  };
  const button = (text: string, name: string, work: () => Promise<FormState>, question?: string) => (
    <button type="button" className={`${sheetButton} disabled:opacity-60`} disabled={busy} aria-label={`${text}: ${name}`} onClick={() => run(work, question)}>
      {text}
    </button>
  );
  const students = companies.reduce((sum, company) => sum + company.students, 0);
  return (
    <div className="space-y-5">
      <SheetBar
        items={[
          { label: "Companies", value: companies.length },
          { label: "Main", value: companies.filter(({ isMain }) => isMain).length },
          { label: "Full", value: companies.filter(({ isFull }) => isFull).length },
          { label: "Maybe the same", value: companies.filter(({ similar }) => similar).length, bad: companies.some(({ similar }) => similar) },
        ]}
        legend={[
          { tint: "green", label: "main" },
          { tint: "red", label: "full" },
          { tint: "amber", label: "maybe the same" },
        ]}
      />
      <div role="alert" className="empty:hidden">
        {error && <Message tone="error">{error}</Message>}
      </div>
      <Sheet label="Companies">
        <thead>
          <tr>
            {canEdit && (
              <th scope="col">
                <span className="sr-only">Choose</span>
              </th>
            )}
            {headings.map((heading) => (
              <th key={heading} scope="col" className={["SL", "Students"].includes(heading) ? "text-center" : undefined}>
                {heading}
              </th>
            ))}
            {canEdit && (
              <th scope="col">
                <span className="sr-only">Change</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {companies.map(({ key, info, isMain, isFull, similar, entries, students: count }, index) => (
            <tr key={key}>
              {canEdit && (
                <td className={ticked.includes(key) ? tints.blue : undefined}>
                  <input
                    type="checkbox"
                    checked={ticked.includes(key)}
                    onChange={({ target }) => setTicked(target.checked ? [...ticked, key] : ticked.filter((other) => other !== key))}
                    aria-label={`Choose ${info.companyName}, row ${index + 1}`}
                    className="block size-6 accent-green sm:size-4"
                  />
                </td>
              )}
              <td className={serialCell}>{index + 1}</td>
              <td className={`font-semibold ${isMain ? tints.green : similar ? tints.amber : ""}`}>
                <OneLine className="max-w-52">{info.companyName}</OneLine>
              </td>
              <td className="text-slate-600">
                <OneLine className="max-w-40">{info.address}</OneLine>
              </td>
              <td>
                <OneLine className="max-w-40">{[info.contactName, info.contactDesignation].filter(Boolean).join(", ")}</OneLine>
              </td>
              <td className="text-slate-600">
                <OneLine className="max-w-40">{info.contactEmail}</OneLine>
              </td>
              <td>
                <span className="flex max-w-44 flex-wrap gap-x-2">
                  {entries.length === 0 && <span className="text-slate-500">None</span>}
                  {entries.map(({ teamId, groupNumber, status }) => (
                    <Link key={teamId} href={`${path}/teams/${teamId}`} className={`${sheetLink} whitespace-nowrap`}>
                      {status === "approved" ? groupName(groupNumber!) : "Waiting"}
                    </Link>
                  ))}
                </span>
              </td>
              <td className={centerCell}>{count}</td>
              <td className={isFull && !isMain ? tints.red : undefined}>
                {isMain && <StatusText tone="success">Main</StatusText>}
                {isFull && <StatusText tone="error">Full</StatusText>}
              </td>
              {canEdit && (
                <td>
                  <span className="flex gap-1">
                    <Link href={`${path}/companies/${key}`} className={sheetButton} aria-label={`Edit: ${info.companyName}`}>
                      Edit
                    </Link>
                    {(isMain || info.address !== "") && button(isMain ? "Not main" : "Make main", info.companyName, () => makeMain(semesterId, key, !isMain))}
                    {button(isFull ? "Open again" : "Full", info.companyName, () => makeFull(semesterId, key, !isFull))}
                    {entries.length === 0 && button("Delete", info.companyName, () => remove(semesterId, key), `Delete ${info.companyName} from the list?`)}
                  </span>
                </td>
              )}
            </tr>
          ))}
        </tbody>
        <SheetTotal columns={headings.length + (canEdit ? 2 : 0)}>
          Total {companies.length === 1 ? "1 company" : `${companies.length} companies`} · {students === 1 ? "1 student" : `${students} students`}
        </SheetTotal>
      </Sheet>
      {canEdit && chosen.length > 1 && (
        <Card className="sticky bottom-3 z-2 space-y-3 border-green! shadow-lg">
          <h2 className="text-base font-semibold">Merge {chosen.length} companies into one</h2>
          <p className="text-muted">
            The one you choose becomes the main company. All groups of the others get its name, address and contact. This can&apos;t be undone.
          </p>
          <ActionForm
            action={async (_state, form) => {
              const result = await merge(semesterId, { keys: chosen.map(({ key }) => key), keep: form.get("keep") });
              if (result.saved) setTicked([]);
              return result;
            }}
            submit="Merge"
            busy="Merging…"
            confirm={`Merge ${chosen.map(({ info }) => info.companyName).join(", ")}?`}
            inline
          >
            <SelectField
              key={offered.map(({ key }) => key).join()}
              label="Main company"
              name="keep"
              options={offered.map(({ key, info }) => ({ value: key, label: `${info.companyName}, ${info.address || "no details yet"}, ${info.contactName}`.slice(0, 110) }))}
            />
          </ActionForm>
        </Card>
      )}
      {canEdit && chosen.length < 2 && <p className="text-muted">Is a company in the list more than once? Tick all its rows to merge them.</p>}
    </div>
  );
}
