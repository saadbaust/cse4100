import { changeView } from "@/app/admin/view-action";

const views = [
  { value: "super-admin", label: "Super admin" },
  { value: "admin", label: "Admin" },
  { value: "teacher", label: "Teacher" },
] as const;

/** Only super admins see it, also while they look at the app with fewer rights. */
export function ViewBar({ view }: { view: (typeof views)[number]["value"] }) {
  const isPreview = view !== "super-admin";
  return (
    <div className={`border-b ${isPreview ? "border-amber-200 bg-amber-50" : "border-line bg-slate-50"}`}>
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2">
        <p className={`text-xs ${isPreview ? "text-amber-900" : "text-slate-500"}`}>
          <strong className="font-semibold">Super admin only:</strong> view the app as another role. Others never see this bar.
        </p>
        <form action={changeView} className="flex gap-1 rounded-lg border border-brand-100 bg-brand-50 p-1">
          {views.map(({ value, label }) => (
            <button
              key={value}
              type="submit"
              name="view"
              value={value}
              aria-pressed={value === view}
              className="min-h-10 cursor-pointer rounded-md px-3 font-semibold text-brand-800/80 hover:bg-white/70 hover:text-brand-800 aria-pressed:bg-white aria-pressed:text-brand-700 aria-pressed:shadow-sm aria-pressed:ring-1 aria-pressed:ring-brand-300 sm:min-h-8 sm:px-4"
            >
              {label}
            </button>
          ))}
        </form>
      </div>
    </div>
  );
}
