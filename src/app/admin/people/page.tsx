import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field } from "@/components/form";
import { Card, Label, linkClass, PageHeading } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { requireSuperAdmin } from "@/server/auth/viewer";
import { listSemesters } from "@/server/services/semesters";
import { listPeople } from "@/server/services/staff";
import { add } from "./actions";
import { PersonFields } from "./person-fields";

export const metadata: Metadata = { title: "People" };

export default async function PeoplePage() {
  const viewer = await requireSuperAdmin();
  const [people, semesters] = await Promise.all([listPeople(), listSemesters(viewer)]);
  return (
    <div className="max-w-2xl space-y-5">
      <PageHeading title="People">Course teachers and super admins. Team leaders are not listed here.</PageHeading>
      <ul className="space-y-3">
        {people.map((person) => (
          <li key={person.userId}>
            <Card className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">{person.name}</h2>
                <Label tone={person.isSuperAdmin ? "success" : "info"}>
                  {person.isSuperAdmin ? "Super admin" : "Course teacher"}
                </Label>
              </div>
              <p className="break-all text-muted">{person.email}</p>
              <p>
                {person.semesters.length > 0
                  ? `Course teacher of ${person.semesters.map(({ name }) => name).join(", ")}`
                  : "Not assigned to a semester"}
              </p>
              <p className="text-sm text-muted">
                {person.lastSignInAt ? `Last signed in on ${formatDate(person.lastSignInAt)}` : "Has not signed in yet"}
              </p>
              <Link href={`/admin/people/${person.userId}`} className={linkClass}>
                Edit<span className="sr-only">&nbsp;{person.name}</span>
              </Link>
            </Card>
          </li>
        ))}
      </ul>
      <Card>
        <h2 className="mb-3 text-lg font-semibold">Add a person</h2>
        <ActionForm action={add} submit="Add person" clearAfterSaving>
          <Field
            label="Google account email"
            name="email"
            type="email"
            hint="They sign in with this account. No email is sent, so please tell them yourself."
            required
            maxLength={254}
            autoComplete="off"
          />
          <PersonFields semesters={semesters} />
        </ActionForm>
      </Card>
    </div>
  );
}
