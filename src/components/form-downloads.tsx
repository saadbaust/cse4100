import Link from "next/link";
import { linkClass, Message, quietButtonClass } from "@/components/ui";
import { FORM_KINDS, FORMS } from "@/lib/forms";
import { settingsPath } from "@/lib/semester-address";

type Props = { semester: { id: string; name: string }; team: string; missing: string[]; canEnter: boolean };

/** Word and PDF for each form, for one team or for "all". */
export function FormDownloads({ semester, team, missing, canEnter }: Props) {
  return (
    <>
      <ul className="space-y-3">
        {FORM_KINDS.map((kind) => (
          <li key={kind} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 sm:justify-start">
            <span className="font-medium sm:w-60">{FORMS[kind].button}</span>
            <span className="flex gap-2">
              {(["Word", "PDF"] as const).map((type) => (
                <a key={type} href={`/api/forms/${semester.id}/${kind}?team=${team}${type === "PDF" ? "&as=pdf" : ""}`} className={quietButtonClass}>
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
          {canEnter ? (
            <Link href={`${settingsPath(semester)}/forms`} className={linkClass}>
              Enter it now
            </Link>
          ) : (
            "Please ask an admin."
          )}
        </Message>
      )}
    </>
  );
}
