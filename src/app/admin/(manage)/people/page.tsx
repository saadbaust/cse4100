import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { ActionForm } from "@/components/form";
import { serialCell, Sheet, SheetBand, SheetBar, sheetButton, StatusText, tints } from "@/components/sheet";
import { Card, Label, PageHeading } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { requireAdmin } from "@/server/auth/viewer";
import { listSemesters } from "@/server/services/semesters";
import { listPeople, type Role } from "@/server/services/staff";
import { add } from "./actions";
import { DesignationField, EmailField, NameField, RoleField, roleNames, SemesterChoice } from "./person-fields";

export const metadata: Metadata = { title: "People" };

const tones = { teacher: "info", admin: "success", "super-admin": "gold" } as const;

export default async function PeoplePage() {
  const viewer = await requireAdmin();
  const [people, semesters] = await Promise.all([listPeople(), listSemesters(viewer)]);
  const admins = people.filter(({ role }) => role !== "teacher");
  const bands = ([["super-admin", "Super admins"], ["admin", "Admins"], ["teacher", "Course teachers"]] as const)
    .map(([role, title]) => ({ title, rows: people.filter((person) => person.role === role) }))
    .filter(({ rows }) => rows.length > 0);
  const order = bands.flatMap(({ rows }) => rows);
  const roles: Role[] = viewer.isSuperAdmin ? ["admin", "super-admin"] : ["admin"];
  return (
    <div className="space-y-5">
      <PageHeading title="People">
        People sign in with the Google email listed here. No email is sent, so please tell them yourself. Team leaders are not in this list.
      </PageHeading>

      <Card className="space-y-4">
        <h2 className="text-base font-semibold">Admin access</h2>
        <ul className="flex flex-wrap gap-2">
          {admins.map((person) => (
            <li key={person.userId} className="flex flex-wrap items-center gap-x-2 rounded-2xl border border-line bg-page px-3 py-1">
              {person.name}
              <span className="text-xs break-all text-muted">{person.email}</span>
              <Label tone={tones[person.role]}>{roleNames[person.role]}</Label>
            </li>
          ))}
        </ul>
        <ActionForm action={add} submit="Give access" clearAfterSaving inline>
          <EmailField />
          <NameField />
          <DesignationField />
          <RoleField roles={roles} />
        </ActionForm>
        <p className="text-xs text-muted">
          Admins can do everything. Only super admins can choose or remove another super admin.
        </p>
      </Card>

      <Card className="space-y-4">
        <h2 className="text-base font-semibold">Add a course teacher</h2>
        <ActionForm action={add} submit="Add teacher" clearAfterSaving>
          <input type="hidden" name="role" value="teacher" />
          <div className="grid gap-4 sm:grid-cols-3">
            <NameField />
            <DesignationField />
            <EmailField />
          </div>
          <SemesterChoice semesters={semesters.filter(({ archivedAt }) => !archivedAt)} />
        </ActionForm>
        <p className="text-xs text-muted">A course teacher sees only the assigned semesters. Everyone in this list can be chosen to sign the letter.</p>
      </Card>

      <SheetBar items={[{ label: "People", value: people.length }, ...bands.map(({ title, rows }) => ({ label: title, value: rows.length }))]} />
      <Sheet label="All people">
        <thead>
          <tr>
            {["SL", "Name", "Designation", "Google email", "Course teacher of", "Last sign-in"].map((heading) => (
              <th key={heading} scope="col" className={heading === "SL" ? "text-center" : undefined}>
                {heading}
              </th>
            ))}
            <th scope="col">
              <span className="sr-only">Change</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {bands.map(({ title, rows }) => (
            <Fragment key={title}>
              <SheetBand columns={7} title={title}>
                {rows.length === 1 ? "1 person" : `${rows.length} people`}
              </SheetBand>
              {rows.map((person) => (
                <tr key={person.userId}>
                  <td className={serialCell}>{order.indexOf(person) + 1}</td>
                  <td className="font-semibold whitespace-nowrap">{person.name}</td>
                  <td className="text-slate-600">{person.designation ?? <span className="text-slate-500">Not entered yet</span>}</td>
                  <td className="whitespace-nowrap">{person.email}</td>
                  <td className={`min-w-36 ${person.semesters.length > 0 ? tints.blue : ""}`}>{person.semesters.map(({ name }) => name).join(", ")}</td>
                  <td className="whitespace-nowrap">
                    {person.lastSignInAt ? formatDate(person.lastSignInAt) : <StatusText tone="warning">Never</StatusText>}
                  </td>
                  <td className="text-center">
                    {(viewer.isSuperAdmin || person.role !== "super-admin") && (
                      <Link href={`/admin/people/${person.userId}`} className={sheetButton}>
                        Edit<span className="sr-only">&nbsp;{person.name}</span>
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </Sheet>
    </div>
  );
}
