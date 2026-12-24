import { StatusMark } from "@/components/status-mark";
import { Card, linkClass, Message } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { formatSize } from "@/lib/files";
import { TEAM_FILES } from "@/lib/team-files";
import type { TeamFileGroup } from "@/server/services/team-files";

/** What a group handed in, for its teachers. */
export function UploadedFiles({ groups }: { groups: TeamFileGroup[] }) {
  return (
    <Card className="space-y-4">
      <h2 className="text-base font-semibold">Uploaded by the group</h2>
      <ul className="divide-y divide-line">
        {groups.map(({ kind, files }) => (
          <li key={kind} className="py-3 first:pt-0 last:pb-0">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-medium">{TEAM_FILES[kind].title}</h3>
              <StatusMark done={files.length > 0} text={files.length > 0 ? "Uploaded" : "Missing"} />
            </div>
            <FileLinks files={files} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function FileLinks({ files }: Pick<TeamFileGroup, "files">) {
  if (files.length === 0) return null;
  return (
    <ul className="mt-1">
      {files.map((file) => (
        <li key={file.id} className="wrap-anywhere">
          <a href={`/api/files/${file.id}`} target="_blank" rel="noopener" className={`${linkClass} break-all`}>
            {file.name}
          </a>
          <span className="block text-xs text-muted">
            {formatSize(file.size)}, {formatDateTime(file.at)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function HandInNote({ teacher }: { teacher: string | null }) {
  return (
    <Message tone="error">
      <strong className="text-base">
        After you finish the visit, please submit the hard copy to {teacher ?? "your course teacher"} and be prepared for the presentation.
      </strong>
    </Message>
  );
}
