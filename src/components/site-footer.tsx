import { getAppIdentityOrDefault } from "@/server/services/settings";

export async function SiteFooter() {
  const { title, department } = await getAppIdentityOrDefault();
  return (
    <footer className="mt-auto border-t border-line bg-white px-4 py-4 text-center text-slate-600">
      {department ?? "Dept of CSE"} · {title} · Developed by{" "}
      <a href="https://saadbaust.github.io" target="_blank" rel="noopener" className="font-semibold text-brand-700 hover:underline">
        Saad Ahmed
      </a>
    </footer>
  );
}
