import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/form";
import { Card, linkClass, PageHeading } from "@/components/ui";
import { requireSuperAdmin } from "@/server/auth/viewer";
import { listSemesters } from "@/server/services/semesters";
import { findPerson } from "@/server/services/staff";
import { remove, update } from "../actions";
import { PersonFields } from "../person-fields";

export const metadata: Metadata = { title: "Edit person" };

export default async function PersonPage({ params }: PageProps<"/admin/people/[person]">) {
  const viewer = await requireSuperAdmin();
  const [person, semesters] = await Promise.all([findPerson((await params).person), listSemesters(viewer)]);
  if (!person) notFound();
  return (
    <div className="max-w-2xl space-y-5">
      <PageHeading title="Edit person">{person.email}</PageHeading>
      <Card>
        <ActionForm action={update.bind(null, person.userId)} submit="Save person">
          <PersonFields semesters={semesters} values={person} />
        </ActionForm>
      </Card>
      <ActionForm
        action={remove.bind(null, person.userId)}
        submit="Remove this person"
        busy="Removing…"
        confirm={`Remove ${person.name}? They lose access to the admin pages at once.`}
        quiet
      />
      <Link href="/admin/people" className={linkClass}>
        Back to all people
      </Link>
    </div>
  );
}
