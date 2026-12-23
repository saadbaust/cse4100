import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/form";
import { Card, Label, linkClass, PageHeading, TableBox } from "@/components/ui";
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

      <TableBox label="All people">
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Designation</th>
            <th scope="col">Google email</th>
            <th scope="col">Role</th>
            <th scope="col">Course teacher of</th>
            <th scope="col">Last sign-in</th>
            <th scope="col">
              <span className="sr-only">Change</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {people.map((person) => (
            <tr key={person.userId}>
              <td className="min-w-36 font-medium">{person.name}</td>
              <td>{person.designation ?? "–"}</td>
              <td className="whitespace-nowrap">{person.email}</td>
              <td>
                <Label tone={tones[person.role]}>{roleNames[person.role]}</Label>
              </td>
              <td className="min-w-36">{person.semesters.map(({ name }) => name).join(", ") || "–"}</td>
              <td className="whitespace-nowrap">{person.lastSignInAt ? formatDate(person.lastSignInAt) : "Never"}</td>
              <td>
                {(viewer.isSuperAdmin || person.role !== "super-admin") && (
                  <Link href={`/admin/people/${person.userId}`} className={linkClass}>
                    Edit<span className="sr-only">&nbsp;{person.name}</span>
                  </Link>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </TableBox>
    </div>
  );
}
