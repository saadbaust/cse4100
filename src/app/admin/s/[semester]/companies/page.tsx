import type { Metadata } from "next";
import { ActionForm, Field } from "@/components/form";
import { Card, EmptyState, PageHeading } from "@/components/ui";
import { semesterPath } from "@/lib/semester-address";
import { requireSemester } from "@/server/auth/viewer";
import { listSemesterCompanies } from "@/server/services/semester-companies";
import { addFull } from "./actions";
import { CompanyTable } from "./company-table";

export const metadata: Metadata = { title: "Companies" };

export default async function CompaniesPage({ params }: PageProps<"/admin/s/[semester]/companies">) {
  const { semester } = await requireSemester((await params).semester);
  const companies = await listSemesterCompanies(semester.id);
  const canEdit = !semester.archivedAt;
  return (
    <div className="space-y-5">
      <PageHeading title="Companies">
        The companies of the waiting and approved groups. Leaders can choose a main company from a list, and get its details. A full company appears in a red
        box on their pages, and the app refuses it.
      </PageHeading>
      {companies.length === 0 ? (
        <EmptyState title="No companies yet">They appear here when teams register.</EmptyState>
      ) : (
        <CompanyTable companies={companies} semesterId={semester.id} path={semesterPath(semester)} canEdit={canEdit} />
      )}
      {canEdit && (
        <Card>
          <ActionForm action={addFull.bind(null, semester.id)} submit="Add as full" clearAfterSaving look="quiet" inline>
            <Field label="A full company that is not in the list" name="name" required maxLength={150} />
          </ActionForm>
        </Card>
      )}
    </div>
  );
}
