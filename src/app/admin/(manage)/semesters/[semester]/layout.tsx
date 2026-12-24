import Link from "next/link";
import { Tabs } from "@/components/tabs";
import { Label, Message, quietButtonClass } from "@/components/ui";
import { requireAdmin, requireSemester } from "@/server/auth/viewer";

export default async function SettingsLayout({ children, params }: LayoutProps<"/admin/semesters/[semester]">) {
  await requireAdmin();
  const { semester: address } = await params;
  const { semester } = await requireSemester(address);
  // An older, longer address still works. The tabs stay with the one that is open.
  const base = `/admin/semesters/${address}`;
  return (
    <div className="-mt-3 space-y-5">
      <Tabs
        label="Semester settings"
        look="sub"
        tabs={[
          { label: "General", href: base, exact: true },
          { label: "Printed forms", href: `${base}/forms` },
        ]}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex flex-wrap items-center gap-2">
          <span className="sr-only">Semester: </span>
          <span className="text-lg font-bold">{semester.name}</span>
          {semester.archivedAt && <Label tone="error">Locked</Label>}
        </p>
        <Link href="/admin/semesters" className={quietButtonClass}>
          All semesters
        </Link>
      </div>
      {semester.archivedAt && <Message tone="info">This semester is locked. Unlock it to change something.</Message>}
      <div>{children}</div>
    </div>
  );
}
