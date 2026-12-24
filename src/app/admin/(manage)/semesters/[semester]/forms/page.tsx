import type { Metadata } from "next";
import Link from "next/link";
import { Details } from "@/components/details";
import { ActionForm, SelectField } from "@/components/form";
import { Card, linkClass, PageHeading } from "@/components/ui";
import { FORM_KINDS, FORMS } from "@/lib/forms";
import { requireAdmin, requireSemester } from "@/server/auth/viewer";
import { getSigners } from "@/server/services/forms";
import { listPeople } from "@/server/services/staff";
import { saveTeacher } from "./actions";

export const metadata: Metadata = { title: "Printed forms" };

export default async function PrintedFormsPage({ params }: PageProps<"/admin/semesters/[semester]/forms">) {
  await requireAdmin();
  const { semester } = await requireSemester((await params).semester);
  const [{ teacher, head }, people] = await Promise.all([getSigners(semester), listPeople()]);
  const canEdit = !semester.archivedAt;
  const typed = !semester.letterTeacherId && semester.letterTeacher;
  const options = [
    ...(typed ? [{ value: "typed", label: `${typed} (typed earlier)` }] : []),
    { value: "", label: "The first teacher assigned to this semester" },
    ...people.map(({ userId, name, designation }) => ({ value: userId, label: `${name}${designation ? `, ${designation}` : " (no designation yet)"}` })),
  ];

  return (
    <div className="space-y-5">
      <PageHeading title="Printed forms">
        The app fills in the letter and the mark sheets. You download them on the page of each approved team, or for all teams at once.
      </PageHeading>

      <div className="grid items-start gap-5 lg:grid-cols-2">
      <Card className="space-y-4">
        <h2 className="text-base font-semibold">Who signs the letter</h2>
        <Details
          rows={[
            ["Course teacher", [teacher.name, teacher.title].filter(Boolean).join(", ") || "Not entered yet"],
            ["Head", [head.name, head.title].filter(Boolean).join(", ") || "Not entered yet"],
          ]}
        />
        {canEdit && (
          <>
            <ActionForm action={saveTeacher.bind(null, semester.id)} submit="Save course teacher" look="quiet" inline>
              <SelectField label="Course teacher who signs" name="person" defaultValue={typed ? "typed" : (semester.letterTeacherId ?? "")} options={options} />
            </ActionForm>
            <div className="flex flex-wrap gap-x-6">
            <Link href="/admin/people" className={linkClass}>
              Add teachers or change a designation
            </Link>
                          <Link href="/admin/settings#head" className={linkClass}>
                Change the Head
              </Link>
            </div>
          </>
        )}
      </Card>
      <Card className="space-y-4">
        <h2 className="text-base font-semibold">The empty forms</h2>
        <p className="text-muted">They come with the app and are the same for all semesters. A changed form is used as soon as the app is updated.</p>
        <ul className="space-y-3">
          {FORM_KINDS.map((kind) => (
            <li key={kind}>
              <a href={`/api/forms/${semester.id}/${kind}`} className={linkClass}>
                {FORMS[kind].title}
              </a>
              <span className="block text-xs text-muted">{FORMS[kind].hint}</span>
            </li>
          ))}
        </ul>
      </Card>
      </div>
    </div>
  );
}
