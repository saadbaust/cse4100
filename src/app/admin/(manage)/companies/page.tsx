import type { Metadata } from "next";
import { EmptyState, PageHeading } from "@/components/ui";
import { requireAdmin } from "@/server/auth/viewer";
import { listCompanies } from "@/server/services/companies";
import { CompanyTable } from "./company-table";

export const metadata: Metadata = { title: "Companies" };

export default async function CompaniesPage() {
  await requireAdmin();
  const companies = await listCompanies();
  return (
    <div className="space-y-5">
      <PageHeading title={`Companies (${companies.length})`}>
        Every company that a team has entered, in all semesters. When the same company is written in several ways, merge them into one.
      </PageHeading>
      {companies.length === 0 ? <EmptyState title="No companies yet">They appear here when teams register.</EmptyState> : <CompanyTable companies={companies} />}
    </div>
  );
}
