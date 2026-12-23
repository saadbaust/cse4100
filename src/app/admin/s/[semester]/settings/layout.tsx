import { Tabs } from "@/components/tabs";
import { requireSemester } from "@/server/auth/viewer";

export default async function SettingsLayout({ children, params }: LayoutProps<"/admin/s/[semester]/settings">) {
  const { semester } = await requireSemester((await params).semester);
  const base = `/admin/s/${semester.id}/settings`;
  return (
    <div className="-mt-3 space-y-6">
      <Tabs
        label="Semester settings"
        look="sub"
        tabs={[
          { label: "General", href: base, exact: true },
          { label: "Printed forms", href: `${base}/forms` },
        ]}
      />
      <div>{children}</div>
    </div>
  );
}
