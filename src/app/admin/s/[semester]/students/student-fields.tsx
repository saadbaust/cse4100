import { Field } from "@/components/form";

export function StudentFields({ values }: { values?: { studentId: string; name: string; section: string | null } }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Field label="Student ID" name="studentId" defaultValue={values?.studentId} required maxLength={40} autoComplete="off" />
      <Field label="Name" name="name" defaultValue={values?.name} required maxLength={120} autoComplete="off" />
      <Field label="Section (optional)" name="section" defaultValue={values?.section ?? ""} maxLength={20} autoComplete="off" />
    </div>
  );
}
