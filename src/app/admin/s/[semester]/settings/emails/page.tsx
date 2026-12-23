import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field, TextArea } from "@/components/form";
import { Card, linkClass, PageHeading } from "@/components/ui";
import { WordList } from "@/components/word-list";
import { EMAIL_KINDS, EMAIL_TEMPLATES } from "@/lib/templates";
import { requireSemester } from "@/server/auth/viewer";
import { getTemplate } from "@/server/services/emails";
import { resetText, saveText } from "./actions";

export const metadata: Metadata = { title: "Email texts" };

export default async function EmailTextsPage({ params }: PageProps<"/admin/s/[semester]/settings/emails">) {
  const { viewer, semester } = await requireSemester((await params).semester);
  const texts = await Promise.all(EMAIL_KINDS.map(async (kind) => ({ kind, ...(await getTemplate(semester.id, kind)) })));
  const canEdit = viewer.isSuperAdmin && !semester.archivedAt;

  return (
    <div className="max-w-2xl space-y-5">
      <Link href={`/admin/s/${semester.id}/settings`} className={linkClass}>
        Back to semester settings
      </Link>
      <PageHeading title="Email texts">
        Words in double brackets, such as {"{{company}}"}, are filled in for each team. A new semester copies these texts.
      </PageHeading>
      {texts.map(({ kind, subject, body }) => {
        const { title, hint, words } = EMAIL_TEMPLATES[kind];
        return (
          <Card key={kind} className="py-3!">
            <details>
              <summary className={`${linkClass} cursor-pointer`}>{title}</summary>
              <div className="space-y-4 py-3">
                <p className="text-muted">{hint}</p>
                {canEdit ? (
                  <>
                    <WordList words={words} />
                    <ActionForm key={subject + body} action={saveText.bind(null, semester.id, kind)} submit="Save text">
                      <Field label="Subject" name="subject" defaultValue={subject} required maxLength={200} />
                      <TextArea label="Text" name="body" defaultValue={body} required maxLength={10_000} rows={16} />
                    </ActionForm>
                    <ActionForm
                      action={resetText.bind(null, semester.id, kind)}
                      submit="Use the neutral text again"
                      confirm="Replace your text with the neutral one?"
                      quiet
                    />
                  </>
                ) : (
                  <>
                    <p className="font-medium break-words">{subject}</p>
                    <p className="break-words whitespace-pre-line">{body}</p>
                  </>
                )}
              </div>
            </details>
          </Card>
        );
      })}
    </div>
  );
}
