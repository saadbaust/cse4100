import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, Field } from "@/components/form";
import { CompanyForm } from "@/components/team-forms";
import { Card, linkClass, PageHeading } from "@/components/ui";
import { semesterPath } from "@/lib/semester-address";
import { requireSemester } from "@/server/auth/viewer";
import { listCompanyChoices } from "@/server/services/semester-companies";
import { findTeam, groupName } from "@/server/services/teams";
import { deleteGroup, saveCompany, saveNumber } from "../../actions";

export const metadata: Metadata = { title: "Edit group" };

export default async function EditTeamPage({ params }: PageProps<"/admin/s/[semester]/teams/[team]/edit">) {
  const { semester } = await requireSemester((await params).semester);
  const [found, choices] = await Promise.all([findTeam(semester.id, (await params).team), listCompanyChoices(semester.id)]);
  if (!found || semester.archivedAt) notFound();
  const { team, placement } = found;
  const name = team.groupNumber === null ? "this team" : groupName(team.groupNumber);
  return (
    <div className="space-y-5">
      <Link href={`${semesterPath(semester)}/teams/${team.id}`} className={linkClass}>
        Back to the team
      </Link>
      <PageHeading title={`Edit ${name}`}>Changes are saved at once. To add, move or remove students, use the student list.</PageHeading>
      <div className="grid items-start gap-5 lg:grid-cols-2">
          {team.status === "approved" && (
            <Card>
              <h2 className="mb-3 text-base font-semibold">Group number</h2>
              <ActionForm action={saveNumber.bind(null, semester.id, team.id)} submit="Save number" look="quiet" inline>
                <Field label="Number" name="number" type="number" min={1} max={9999} defaultValue={team.groupNumber ?? ""} required />
              </ActionForm>
            </Card>
          )}
          <Card className="space-y-3">
            <h2 className="text-base font-semibold">Delete</h2>
            <p className="text-muted">
              The students become free. The registration, notes and ID card photo are deleted, and the Google Drive folder goes to the trash.
            </p>
            <ActionForm
              action={deleteGroup.bind(null, semester.id, team.id)}
              submit={`Delete ${name}`}
              busy="Deleting…"
              confirm={`Delete ${name} with everything in it? This can't be undone.`}
              look="danger"
            />
          </Card>
      </div>
      <CompanyForm
        values={placement}
        choices={choices}
        titles={["Company", "Dates"]}
        send={saveCompany.bind(null, semester.id, team.id)}
        submit="Save company"
        saved="The company was changed."
      />
      <p className="text-xs text-muted">
        If you enter another company name for an approved team, its steps start again, because the new company has to be asked too. The details of a main company are the same for all its groups. Change them under{" "}
        <Link href={`${semesterPath(semester)}/companies`} className="text-green underline underline-offset-2">
          Companies
        </Link>
        .
      </p>
    </div>
  );
}
