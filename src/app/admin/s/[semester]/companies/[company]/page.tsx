import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, FormPart } from "@/components/form";
import { CompanyFields } from "@/components/placement-fields";
import { linkClass, PageHeading } from "@/components/ui";
import { groupName } from "@/lib/groups";
import { semesterPath } from "@/lib/semester-address";
import { requireSemester } from "@/server/auth/viewer";
import { findSemesterCompany } from "@/server/services/semester-companies";
import { save } from "../actions";

export const metadata: Metadata = { title: "Edit company" };

export default async function EditCompanyPage({ params }: PageProps<"/admin/s/[semester]/companies/[company]">) {
  const { semester } = await requireSemester((await params).semester);
  const company = await findSemesterCompany(semester.id, (await params).company);
  if (!company || semester.archivedAt) notFound();
  const { entries, info, key } = company;
  const groups = entries.map(({ status, groupNumber }) => (status === "approved" ? groupName(groupNumber!) : "a waiting team"));
  return (
    <div className="max-w-2xl space-y-5">
      <Link href={`${semesterPath(semester)}/companies`} className={linkClass}>
        Back to the companies
      </Link>
      <PageHeading title={`Edit ${info.companyName}`}>
        {groups.length > 0 ? `These details are changed for: ${groups.join(", ")}.` : "No group has this company now. After saving, leaders can choose it as a main company."}
      </PageHeading>
      <ActionForm action={save.bind(null, semester.id, key)} submit="Save company">
        <FormPart title="Company">
          <CompanyFields values={info} />
        </FormPart>
      </ActionForm>
    </div>
  );
}
