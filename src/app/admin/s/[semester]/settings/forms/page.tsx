import type { Metadata } from "next";
import Link from "next/link";
import { Details } from "@/components/details";
import { ActionForm, Field, FileField } from "@/components/form";
import { Card, Label, linkClass, PageHeading } from "@/components/ui";
import { WordList } from "@/components/word-list";
import { formatDateTime } from "@/lib/dates";
import { FORM_KINDS, FORMS } from "@/lib/forms";
import { requireSemester } from "@/server/auth/viewer";
import { getSigners, listFormFiles } from "@/server/services/forms";
import { saveFile, saveMargin, saveTeacher } from "./actions";

export const metadata: Metadata = { title: "Printed forms" };

export default async function PrintedFormsPage({ params }: PageProps<"/admin/s/[semester]/settings/forms">) {
  const { viewer, semester } = await requireSemester((await params).semester);
  const [files, { teacher, head }] = await Promise.all([listFormFiles(semester.id), getSigners(semester)]);
  const canEdit = !semester.archivedAt;
  const margin = semester.padTopMargin;

  return (
    <div className="space-y-5">
      <PageHeading title="Printed forms">
        The app fills in your own files. You download the finished forms on the page of each approved team.
      </PageHeading>

      <div className="grid items-start gap-5 lg:grid-cols-3">
      {FORM_KINDS.map((kind) => {
        const { title, hint, words } = FORMS[kind];
        const file = files.find((one) => one.kind === kind);
        return (
          <Card key={kind} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">{title}</h2>
              {file ? <Label tone="success">Uploaded</Label> : <Label tone="neutral">Missing</Label>}
            </div>
            <p className="text-muted">{hint}</p>
            {file && (
              <p>
                <a href={`/api/forms/${semester.id}/${kind}`} className={`${linkClass} break-all`}>
                  {file.name}
                </a>
                <span className="block text-xs text-muted">{formatDateTime(file.updatedAt)}</span>
              </p>
            )}
            {canEdit && (
              <>
                {words.length > 0 && <WordList words={words} />}
                <ActionForm action={saveFile.bind(null, semester.id, kind)} submit="Save file" busy="Checking…" clearAfterSaving look="quiet">
                  <FileField
                    label={file ? "Replace the file" : "File"}
                    name="file"
                    accept={kind === "rubrics" ? ".docx,.pdf" : ".docx"}
                    maxMegabytes={4}
                  />
                </ActionForm>
              </>
            )}
          </Card>
        );
      })}
      </div>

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
            <ActionForm action={saveTeacher.bind(null, semester.id)} submit="Save course teacher" look="quiet">
              <Field
                label="Course teacher of this semester"
                name="name"
                defaultValue={semester.letterTeacher ?? ""}
                hint="Leave both fields empty to use the first teacher assigned to this semester."
                maxLength={120}
              />
              <Field label="Designation" name="title" defaultValue={semester.letterTeacherTitle ?? ""} maxLength={120} />
            </ActionForm>
            {viewer.isAdmin ? (
              <Link href="/admin/settings#head" className={linkClass}>
                Change the Head
              </Link>
            ) : (
              <p className="text-xs text-muted">An admin enters the Head.</p>
            )}
          </>
        )}
      </Card>
      {canEdit && (
        <Card className="space-y-4">
          <h2 className="text-base font-semibold">Space for the letterhead</h2>
          <ActionForm action={saveMargin.bind(null, semester.id)} submit="Save space" look="quiet">
            <Field
              label="Empty space at the top, in cm"
              name="margin"
              inputMode="decimal"
              defaultValue={margin === null ? "" : margin / 10}
              hint="Measure from the top edge of the pad to the end of its printed part. Used for the letter and the mark sheets. Leave it empty to keep the space of your Word file."
              maxLength={5}
            />
          </ActionForm>
        </Card>
      )}
      </div>
    </div>
  );
}
