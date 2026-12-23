import type { Metadata } from "next";
import { ActionForm } from "@/components/form";
import { Card, PageHeading } from "@/components/ui";
import { requireSuperAdmin } from "@/server/auth/viewer";
import { suggestedSettings } from "@/server/services/semesters";
import { SemesterFields } from "../semester-fields";
import { create } from "./actions";

export const metadata: Metadata = { title: "New semester" };

export default async function NewSemesterPage() {
  await requireSuperAdmin();
  return (
    <div className="max-w-2xl">
      <PageHeading title="New semester">
        The code and the hourly limit are copied from the last semester. You can change everything later.
      </PageHeading>
      <Card>
        <ActionForm action={create} submit="Create semester">
          <SemesterFields values={await suggestedSettings()} />
        </ActionForm>
      </Card>
    </div>
  );
}
