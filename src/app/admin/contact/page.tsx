import type { Metadata } from "next";
import { ActionForm, Checkbox, Field } from "@/components/form";
import { Card, PageHeading } from "@/components/ui";
import { requireStaff } from "@/server/auth/viewer";
import { getOwnContact } from "@/server/services/staff";
import { saveContact } from "./actions";

export const metadata: Metadata = { title: "My contact details" };

export default async function ContactPage() {
  const viewer = await requireStaff();
  const contact = await getOwnContact(viewer.userId);
  return (
    <div className="max-w-3xl">
      <PageHeading title="My contact details">
        If you are a course teacher of the current semester, team leaders can see these details after they sign in.
      </PageHeading>
      <Card>
        <ActionForm action={saveContact} submit="Save details">
          <Field label="Name" name="name" defaultValue={contact.name} required maxLength={120} autoComplete="name" />
          <Field label="Designation (optional)" name="designation" defaultValue={contact.designation ?? ""} maxLength={120} />
          <p>
            <span className="block font-medium">Email</span>
            <span className="break-all text-muted">{viewer.email}</span>
          </p>
          <Field label="Phone (optional)" name="phone" type="tel" defaultValue={contact.phone ?? ""} maxLength={25} autoComplete="tel" />
          <Checkbox name="showPhone" defaultChecked={contact.showPhone}>
            Show my phone number to team leaders
          </Checkbox>
        </ActionForm>
      </Card>
    </div>
  );
}
