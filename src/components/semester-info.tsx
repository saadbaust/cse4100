import { Card, linkClass } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import type { describeSemester } from "@/server/services/semesters";

/** Whom a leader can ask, and the dates to remember. */
export function SemesterInfo({ semester }: { semester: Awaited<ReturnType<typeof describeSemester>> }) {
  return (
    <div className="grid items-start gap-5 sm:grid-cols-2 lg:grid-cols-1">
      <Card>
        <h2 className="mb-2 text-base font-semibold">Course teachers</h2>
        {semester.teachers.length === 0 && <p className="text-muted">No contact details yet.</p>}
        <ul className="space-y-3">
          {semester.teachers.map((teacher) => (
            <li key={teacher.email}>
              <p className="font-medium">{teacher.name}</p>
              {teacher.designation && <p className="text-xs text-muted">{teacher.designation}</p>}
              <a href={`mailto:${teacher.email}`} className={`${linkClass} break-all`}>
                {teacher.email}
              </a>
              {teacher.phone && (
                <p>
                  <a href={`tel:${teacher.phone.replace(/[^+\d]/g, "")}`} className={linkClass}>
                    {teacher.phone}
                  </a>
                </p>
              )}
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <h2 className="mb-2 text-base font-semibold">Important dates</h2>
        {semester.dates.length === 0 && <p className="text-muted">No dates yet.</p>}
        <dl className="space-y-2">
          {semester.dates.map(({ label, at }) => (
            <div key={`${label} ${at.toISOString()}`} className="flex flex-wrap justify-between gap-x-3">
              <dt className="text-muted">{label}</dt>
              <dd>{formatDateTime(at)}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );
}
