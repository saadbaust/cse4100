import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, Field } from "@/components/form";
import { CompanyForm, MembersForm } from "@/components/team-forms";
import { Card, linkClass, PageHeading } from "@/components/ui";
import { requireSemester } from "@/server/auth/viewer";
import { listCompanies } from "@/server/services/registration";
import { findTeam, groupName } from "@/server/services/teams";
import { deleteGroup, saveCompany, saveMembers, saveNumber } from "../../actions";

export const metadata: Metadata = { title: "Edit group" };

export default async function EditTeamPage({ params }: PageProps<"/admin/s/[semester]/teams/[team]/edit">) {
  const { semester } = await requireSemester((await params).semester);
  const [found, companies] = await Promise.all([findTeam(semester.id, (await params).team), listCompanies()]);
  if (!found || semester.archivedAt) notFound();
  const { team, placement, members } = found;
  const name = team.groupNumber === null ? "this team" : groupName(team.groupNumber);
  return (
    <div className="space-y-5">
      <Link href={`/admin/s/${semester.id}/teams/${team.id}`} className={linkClass}>
        Back to the team
      </Link>
      <PageHeading title={`Edit ${name}`}>Changes here are saved at once, without a request from the leader.</PageHeading>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-base font-semibold">Members</h2>
          <MembersForm
            members={members}
            leaderId={team.leaderStudentId}
            semesterId={semester.id}
            send={saveMembers.bind(null, semester.id, team.id)}
            submit="Save members"
            saved="The members were changed."
          />
        </Card>
        <div className="space-y-5">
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
      </div>
      <CompanyForm
        companies={companies}
        values={placement}
        titles={["Company", "Dates"]}
        send={saveCompany.bind(null, semester.id, team.id)}
        submit="Save company"
        saved="The company was changed."
      />
      <p className="text-xs text-muted">
        If you enter another company name for an approved team, its steps start again, because the new company has to be asked too.
      </p>
    </div>
  );
}
