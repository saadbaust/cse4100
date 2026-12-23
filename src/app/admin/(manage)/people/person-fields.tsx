import { Checkbox, Field, SelectField } from "@/components/form";
import type { Role } from "@/server/services/staff";

export const roleNames: Record<Role, string> = { teacher: "Course teacher", admin: "Admin", "super-admin": "Super admin" };

/** Only a super admin can choose "Super admin". */
export function RoleField({ roles, defaultValue }: { roles: Role[]; defaultValue?: Role }) {
  return <SelectField label="Role" name="role" defaultValue={defaultValue} options={roles.map((value) => ({ value, label: roleNames[value] }))} />;
}

export function SemesterChoice({ semesters, chosen = [] }: { semesters: { id: string; name: string }[]; chosen?: { id: string }[] }) {
  return (
    <fieldset>
      <legend className="text-xs font-medium text-muted">Course teacher of</legend>
      {semesters.length === 0 && <p className="mt-1 text-muted">There are no semesters yet. You can assign them later.</p>}
      <div className="flex flex-wrap gap-x-6">
        {semesters.map((semester) => (
          <Checkbox key={semester.id} name="semesterIds" value={semester.id} defaultChecked={chosen.some(({ id }) => id === semester.id)}>
            {semester.name}
          </Checkbox>
        ))}
      </div>
    </fieldset>
  );
}

export function NameField({ defaultValue }: { defaultValue?: string }) {
  return <Field label="Name" name="name" defaultValue={defaultValue} required maxLength={120} autoComplete="off" />;
}

export function EmailField() {
  return <Field label="Google account email" name="email" type="email" placeholder="person@example.com" required maxLength={254} autoComplete="off" />;
}

export function DesignationField({ defaultValue }: { defaultValue?: string }) {
  return <Field label="Designation" name="designation" defaultValue={defaultValue} placeholder="Lecturer" maxLength={120} autoComplete="off" />;
}
