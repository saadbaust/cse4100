import { Checkbox, Field, SelectField } from "@/components/form";

type Values = { name: string; isSuperAdmin: boolean; semesters: { id: string }[] };

export function PersonFields({ semesters, values }: { semesters: { id: string; name: string }[]; values?: Values }) {
  return (
    <>
      <Field label="Name" name="name" defaultValue={values?.name} required maxLength={120} autoComplete="off" />
      <SelectField
        label="Role"
        name="role"
        defaultValue={values?.isSuperAdmin ? "super-admin" : "teacher"}
        options={[
          { value: "teacher", label: "Course teacher" },
          { value: "super-admin", label: "Super admin" },
        ]}
      />
      <p className="text-sm text-muted">
        A course teacher manages only the semesters ticked below. A super admin manages everything.
      </p>
      <fieldset>
        <legend className="font-medium">Course teacher of</legend>
        <p className="text-sm text-muted">Their contact details appear on the home page for these semesters.</p>
        {semesters.length === 0 && <p className="mt-2 text-muted">There are no semesters yet. You can assign them later.</p>}
        {semesters.map((semester) => (
          <Checkbox
            key={semester.id}
            name="semesterIds"
            value={semester.id}
            defaultChecked={values?.semesters.some(({ id }) => id === semester.id)}
          >
            {semester.name}
          </Checkbox>
        ))}
      </fieldset>
    </>
  );
}
