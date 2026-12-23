import Link from "next/link";
import { linkClass, Message, quietButtonClass } from "@/components/ui";
import { FORM_KINDS, type FormKind, FORMS } from "@/lib/forms";

type Props = { semesterId: string; team: string; kinds: FormKind[]; missing: string[]; canUpload: boolean };

/** Word and PDF for each form, for one team or for "all". */
export function FormDownloads({ semesterId, team, kinds, missing, canUpload }: Props) {
  const ready = FORM_KINDS.filter((kind) => kinds.includes(kind));
  const absent = FORM_KINDS.filter((kind) => !kinds.includes(kind));
  return (
    <>
      <ul className="space-y-3">
        {ready.map((kind) => (
          <li key={kind} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 sm:justify-start">
            <span className="font-medium sm:w-60">{FORMS[kind].button}</span>
            <span className="flex gap-2">
              {(["Word", "PDF"] as const).map((type) => (
                <a key={type} href={`/api/forms/${semesterId}/${kind}?team=${team}${type === "PDF" ? "&as=pdf" : ""}`} className={quietButtonClass}>
                  {type}
                  <span className="sr-only">&nbsp;of {FORMS[kind].button}</span>
                </a>
              ))}
            </span>
          </li>
        ))}
      </ul>
      {missing.length > 0 && (
        <Message tone="warning">
          The letter still needs {missing.join(", ")}.{" "}
          {canUpload ? (
            <Link href={`/admin/semesters/${semesterId}/forms`} className={linkClass}>
              Enter it now
            </Link>
          ) : (
            "Please ask an admin."
          )}
        </Message>
      )}
      {absent.length > 0 && (
        <p className="text-muted">
          Not uploaded yet: {absent.map((kind) => FORMS[kind].title.toLowerCase()).join(", ")}.{" "}
          {canUpload && (
            <Link href={`/admin/semesters/${semesterId}/forms`} className={linkClass}>
              Upload the files
            </Link>
          )}
        </p>
      )}
    </>
  );
}
