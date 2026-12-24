import { Tabs } from "@/components/tabs";
import { requireAdmin } from "@/server/auth/viewer";

const tabs = [
  { label: "Semesters", href: "/admin/semesters" },
  { label: "People", href: "/admin/people" },
  { label: "Companies", href: "/admin/companies" },
  { label: "App details", href: "/admin/settings" },
  { label: "Google Drive", href: "/admin/settings/drive" },
  { label: "Backup", href: "/admin/backup" },
];

/** Everything that belongs to the whole app and not to one semester. */
export default async function ManageLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div className="space-y-6">
      <Tabs label="Admin settings" tabs={tabs} />
      <div>{children}</div>
    </div>
  );
}
