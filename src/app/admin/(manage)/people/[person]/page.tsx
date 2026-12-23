import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/form";
import { Card, linkClass, PageHeading } from "@/components/ui";
import { requireAdmin } from "@/server/auth/viewer";
import { listSemesters } from "@/server/services/semesters";
import { findPerson, type Role } from "@/server/services/staff";
import { remove, update } from "../actions";
import { DesignationField, NameField, RoleField, SemesterChoice } from "../person-fields";

export const metadata: Metadata = { title: "Edit person" };

export default async function PersonPage({ params }: PageProps<"/admin/people/[person]">) {
  const viewer = await requireAdmin();
  const [person, semesters] = await Promise.all([findPerson((await params).person), listSemesters(viewer)]);
  if (!person || (person.role === "super-admin" && !viewer.isSuperAdmin)) notFound();
  const roles: Role[] = viewer.isSuperAdmin ? ["teacher", "admin", "super-admin"] : ["teacher", "admin"];
  return (
    <div className="space-y-5">
      <PageHeading title="Edit person">{person.email}</PageHeading>
      <Card>
        <ActionForm action={update.bind(null, person.userId)} submit="Save person">
          <div className="grid gap-4 sm:grid-cols-3">
            <NameField defaultValue={person.name} />
            <DesignationField defaultValue={person.designation ?? ""} />
            <RoleField roles={roles} defaultValue={person.role} />
          </div>
          <SemesterChoice semesters={semesters} chosen={person.semesters} />
        </ActionForm>
      </Card>
      <ActionForm
        action={remove.bind(null, person.userId)}
        submit="Remove this person"
        busy="Removing…"
        confirm={`Remove ${person.name}? They lose access to the admin pages at once.`}
        look="danger"
      />
      <Link href="/admin/people" className={linkClass}>
        Back to all people
      </Link>
    </div>
  );
}
