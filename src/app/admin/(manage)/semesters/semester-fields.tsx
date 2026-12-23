import { Field, SelectField } from "@/components/form";
import { toDhakaInput } from "@/lib/dates";
import type { Semester } from "@/server/services/semesters";

/** Used for a new semester and for the settings of an existing one. */
export function SemesterFields({ values }: { values: Partial<Semester> }) {
  const date = (value: Date | null | undefined) => (value ? toDhakaInput(value) : "");
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
      <Field label="Semester name" name="name" defaultValue={values.name} hint="For example: Winter 2030" required maxLength={60} />
      <Field
        label="Code"
        name="courseCode"
        defaultValue={values.courseCode}
        hint="Leaders type this code to register. Capital letters, spaces and hyphens don't matter. It is never shown on the home page."
        required
        maxLength={40}
        autoComplete="off"
      />
      <SelectField
        label="Registration"
        name="registrationSwitch"
        defaultValue={values.registrationSwitch ?? "by-date"}
        options={[
          { value: "by-date", label: "By the dates below" },
          { value: "open", label: "Open now" },
          { value: "closed", label: "Closed now" },
        ]}
      />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Registration opens" name="registrationOpensAt" type="datetime-local" defaultValue={date(values.registrationOpensAt)} />
        <Field label="Registration closes" name="registrationClosesAt" type="datetime-local" defaultValue={date(values.registrationClosesAt)} />
        <Field label="Documents due" name="documentsDueAt" type="datetime-local" defaultValue={date(values.documentsDueAt)} />
        <Field
          label="Registrations allowed per hour"
          name="registrationsPerHour"
          type="number"
          min={1}
          max={1000}
          required
          defaultValue={values.registrationsPerHour ?? 100}
        />
      </div>
      <p className="text-xs text-muted">All times are in Bangladesh time.</p>
    </div>
  );
}
