"use client";

import Link from "next/link";
import { useState } from "react";
import { EmailDialog } from "@/components/email-dialog";
import { SelectField } from "@/components/form";
import { groupColour, OneLine, serialCell, Sheet, sheetLink, StatusText, tints } from "@/components/sheet";
import { Card, Message, quietButtonClass } from "@/components/ui";
import { type EmailText, fillEmailForGroups, joinNames } from "@/lib/company-email";
import { simpleCompanyName } from "@/lib/company-name";
import { formatDateTime } from "@/lib/dates";
import type { FormState } from "@/lib/form-state";
import { NO_COMPANY } from "@/lib/groups";
import type { CompanyEmail } from "@/server/services/company-email";
import { markStep } from "../teams/actions";
import { markGroups } from "./actions";

type Props = { emails: CompanyEmail[]; text: EmailText; from: string; semesterId: string; path: string; canEdit: boolean };

const headings = ["SL", "Group", "Company", "Contact person", "Email", "Status", "Send"];
const canSend = ({ company, declinedAt }: CompanyEmail) => company !== "" && !declinedAt;
const contactOf = ({ to, words }: CompanyEmail) => [words.contact, words.designation, to].join(", ");
const groups = (count: number) => (count === 1 ? "1 group" : `${count} groups`);

export function EmailTable({ emails, text, from, semesterId, path, canEdit }: Props) {
  const [ticked, setTicked] = useState<string[]>([]);
  const [saved, setSaved] = useState<string>();
  const companyOf = ({ company }: CompanyEmail) => simpleCompanyName(company);
  const chosen = emails.filter((email) => canSend(email) && ticked.includes(email.teamId));
  // One company must never see the students of another one.
  const company = chosen[0] && companyOf(chosen[0]);
  const waiting = emails.filter((email) => canSend(email) && !email.emailedAt);
  const several = [...new Set(waiting.map(companyOf))]
    .map((name) => waiting.filter((email) => companyOf(email) === name))
    .filter((same) => same.length > 1);
  const choose = (ids: string[]) => {
    setSaved(undefined);
    setTicked(ids);
  };

  return (
    <div className="space-y-5">
      {canEdit && several.length > 0 && (
        <Card className="space-y-2">
          <h2 className="text-base font-semibold">One email for several groups</h2>
          <p className="text-muted">These companies have more than one group that is not emailed yet. Press a company to tick its groups, or tick them in the list.</p>
          <div className="flex flex-wrap gap-2">
            {several.map((same) => (
              <button key={same[0]!.teamId} type="button" className={`${quietButtonClass} max-w-full gap-1`} onClick={() => choose(same.map(({ teamId }) => teamId))}>
                <span className="truncate">{same[0]!.company}</span>
                <span className="shrink-0">({groups(same.length)})</span>
              </button>
            ))}
          </div>
        </Card>
      )}
      <div role="status" className="empty:hidden">
        {saved && <Message tone="success">{saved}</Message>}
      </div>
      <Sheet label="Emails to companies">
        <thead>
          <tr>
            {canEdit && (
              <th scope="col">
                <span className="sr-only">Choose</span>
              </th>
            )}
            {headings.map((heading) => (
              <th key={heading} scope="col" className={heading === "SL" ? "text-center" : undefined}>
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {emails.map((email, index) => {
            const isTicked = chosen.includes(email);
            return (
              <tr key={email.teamId}>
                {canEdit && (
                  <td className={isTicked ? tints.blue : undefined}>
                    {canSend(email) && (
                      <input
                        type="checkbox"
                        checked={isTicked}
                        disabled={company !== undefined && companyOf(email) !== company}
                        onChange={({ target }) => choose(target.checked ? [...ticked, email.teamId] : ticked.filter((id) => id !== email.teamId))}
                        aria-label={`Choose ${email.group}`}
                        className="block size-6 accent-green disabled:opacity-40 sm:size-4"
                      />
                    )}
                  </td>
                )}
                <td className={serialCell}>{index + 1}</td>
                <td className={`font-semibold whitespace-nowrap ${groupColour(Number(email.group.replace(/\D/g, "")))}`}>
                  <Link href={`${path}/teams/${email.teamId}`} className={sheetLink}>
                    {email.group}
                  </Link>
                </td>
                <td>
                  <OneLine>{email.company || NO_COMPANY}</OneLine>
                </td>
                <td className="whitespace-nowrap text-slate-600">{email.contact}</td>
                <td>{email.to}</td>
                <td className="whitespace-nowrap">
                  {email.declinedAt ? (
                    <StatusText tone="error">Company declined</StatusText>
                  ) : email.emailedAt ? (
                    <>
                      <StatusText tone="success">Emailed</StatusText>
                      <span className="text-[11px] text-muted">{formatDateTime(email.emailedAt)}</span>
                    </>
                  ) : (
                    <StatusText tone="warning">Not emailed</StatusText>
                  )}
                </td>
                <td className="whitespace-nowrap">
                  {canSend(email) && canEdit && (
                    <EmailDialog
                      inRow
                      from={from}
                      email={email}
                      look={email.emailedAt ? "quiet" : "main"}
                      markSent={email.emailedAt ? undefined : markStep.bind(null, semesterId, email.teamId, "emailed", true)}
                    />
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </Sheet>
      {canEdit && chosen.length > 0 && (
        <OneEmail
          chosen={chosen}
          rest={waiting.filter((email) => companyOf(email) === company && !chosen.includes(email)).map(({ teamId }) => teamId)}
          text={text}
          from={from}
          onChoose={(more) => choose([...chosen.map(({ teamId }) => teamId), ...more])}
          onClear={() => choose([])}
          mark={async (email) => {
            const result = await markGroups(semesterId, email.map(({ teamId }) => teamId));
            if (!result.error) {
              setTicked([]);
              setSaved(`${joinNames(email.map(({ group }) => group))} ${email.length === 1 ? "is" : "are"} marked as emailed.`);
            }
            return result;
          }}
        />
      )}
    </div>
  );
}

type OneEmailProps = {
  chosen: CompanyEmail[];
  /** Other groups of the company that are not emailed yet. */
  rest: string[];
  text: EmailText;
  from: string;
  onChoose: (more: string[]) => void;
  onClear: () => void;
  mark: (emails: CompanyEmail[]) => Promise<FormState>;
};

/** Stays in sight below the list while groups are ticked. */
function OneEmail({ chosen, rest, text, from, onChoose, onClear, mark }: OneEmailProps) {
  const [contact, setContact] = useState<string>();
  const contacts = [...new Set(chosen.map(contactOf))];
  const main = chosen.find((email) => contactOf(email) === contact) ?? chosen[0]!;
  const again = chosen.filter(({ emailedAt }) => emailedAt).map(({ group }) => group);
  const open = chosen.filter(({ emailedAt }) => !emailedAt);
  const names = joinNames(chosen.map(({ group }) => group));
  return (
    <Card className="sticky bottom-3 z-2 space-y-2 border-green! p-3! shadow-lg">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-base font-semibold wrap-anywhere">{main.company}</h2>
        <p>
          {names}
          {chosen.length === 1 && ". Tick at least one more group of this company."}
        </p>
      </div>
      {again.length > 0 && chosen.length > 1 && (
        <Message tone="warning">
          Already emailed: {joinNames(again)}. The company would get {again.length === 1 ? "this group" : "these groups"} again.
        </Message>
      )}
      <div className="flex flex-wrap items-end gap-3">
        {contacts.length > 1 && (
          <SelectField
            label="The groups have different contacts. Send to"
            name="contact"
            value={contactOf(main)}
            onChange={({ target }) => setContact(target.value)}
            options={contacts.map((value) => ({ value, label: value }))}
          />
        )}
        {chosen.length > 1 && (
          <EmailDialog
            from={from}
            email={{ group: names, to: main.to, ...fillEmailForGroups(text, chosen.map(({ words }) => words), main.words) }}
            button={`Send one email for ${groups(chosen.length)}`}
            markSent={open.length > 0 ? () => mark(open) : undefined}
          />
        )}
        {rest.length > 0 && (
          <button type="button" className={quietButtonClass} onClick={() => onChoose(rest)}>
            Tick {rest.length === 1 ? "the other group" : `the other ${rest.length} groups`} not emailed yet
          </button>
        )}
        <button type="button" className={quietButtonClass} onClick={onClear}>
          Untick all
        </button>
      </div>
    </Card>
  );
}
