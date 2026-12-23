import { changeView } from "@/app/admin/view-action";

const views = [
  { value: "super-admin", label: "Super admin" },
  { value: "admin", label: "Admin" },
  { value: "teacher", label: "Teacher" },
] as const;

/** Only super admins see it, also while they look at the app with fewer rights. */
export function ViewBar({ view }: { view: (typeof views)[number]["value"] }) {
  return (
    <div className="border-b border-line bg-page">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2">
        <p className="text-xs text-muted">
          <strong>Super admin only:</strong> view the app as another role. Others never see this bar.
        </p>
        <form action={changeView} className="flex gap-1 rounded-lg border border-green-light bg-green-tint p-1">
          {views.map(({ value, label }) => (
            <button
              key={value}
              type="submit"
              name="view"
              value={value}
              aria-pressed={value === view}
              className="min-h-10 rounded-md border border-transparent px-3 font-semibold text-green-dark aria-pressed:border-green aria-pressed:bg-white aria-pressed:text-green sm:min-h-8.5 sm:px-4"
            >
              {label}
            </button>
          ))}
        </form>
      </div>
    </div>
  );
}
