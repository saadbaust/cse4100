"use client";

import { type FormEvent, type ReactNode, useRef, useState } from "react";
import { Checkbox, Field, FileField, FormError, SelectField } from "@/components/form";
import { buttonClass, Card, quietButtonClass } from "@/components/ui";
import { BROKEN, uploadFile, UploadProgress } from "@/components/upload";
import type { FormState } from "@/lib/form-state";
import type { RegistrationInput } from "@/lib/registration";
import { cancelIdCard, finishIdCard, register, startIdCard } from "./actions";
import { type Student, StudentSearch } from "./student-search";

type Company = { id: string; name: string; website: string | null; address: string };

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <fieldset className="min-w-0 space-y-4">
        <legend className="mb-3 text-lg font-semibold">{title}</legend>
        {children}
      </fieldset>
    </Card>
  );
}

function Chosen({ student, action, onClick }: { student: Student; action: string; onClick: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-green-light px-3 py-2">
      <span className="min-w-0 break-words">
        <span className="font-medium">{student.studentId}</span> {student.name}
      </span>
      <button type="button" onClick={onClick} className={`${quietButtonClass} shrink-0`}>
        {action}
        <span className="sr-only"> {student.studentId}</span>
      </button>
    </div>
  );
}

export function RegistrationForm({ companies, email }: { companies: Company[]; email: string }) {
  const [leader, setLeader] = useState<Student | null>(null);
  const [members, setMembers] = useState<Student[]>([]);
  const [companyId, setCompanyId] = useState("");
  const [percent, setPercent] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const memberSearch = useRef<HTMLInputElement>(null);
  const stop = useRef<AbortController>(null);
  /** A photo that arrived is not sent again when something else in the form has to be corrected. */
  const sentPhoto = useRef<{ file: File; fileId: string }>(null);

  const chosen = leader ? [leader, ...members] : members;
  const company = companies.find(({ id }) => id === companyId);

  async function send(form: FormData): Promise<FormState> {
    const file = form.get("photo");
    if (!leader || !(file instanceof File)) return {};
    if (sentPhoto.current?.file !== file) {
      stop.current = new AbortController();
      setPercent(0);
      const actions = { start: startIdCard, finish: finishIdCard, cancel: cancelIdCard };
      const photo = await uploadFile(file, actions, setPercent, stop.current.signal).finally(() => setPercent(null));
      if ("error" in photo) return photo;
      sentPhoto.current = { file, fileId: photo.fileId };
    }
    const text = (name: string) => String(form.get(name) ?? "");
    const result = await register({
      leaderId: leader.id,
      phone: text("phone"),
      memberIds: members.map(({ id }) => id),
      canTakeMore: form.has("canTakeMore"),
      idCardId: sentPhoto.current.fileId,
      company: companyId
        ? { kind: "saved", id: companyId }
        : { kind: "new", name: text("companyName"), website: text("website"), address: text("address") },
      contactName: text("contactName"),
      contactDesignation: text("contactDesignation"),
      contactEmail: text("contactEmail"),
      contactPhone: text("contactPhone"),
      typeOfWork: text("typeOfWork"),
      startsOn: text("startsOn"),
      endsOn: text("endsOn"),
    } satisfies RegistrationInput);
    if (result.error?.includes("photo")) sentPhoto.current = null;
    return result;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(undefined);
    const result = await send(form).catch((): FormState => ({ error: BROKEN }));
    setBusy(false);
    setError(result.error);
    if (result.saved) window.scrollTo(0, 0);
  }

  return (
    <form method="post" onSubmit={submit} className="space-y-5">
      <Part title="1. Your team">
        {leader ? (
          <div>
            <p className="mb-1 font-medium">You (team leader)</p>
            <Chosen student={leader} action="Change" onClick={() => setLeader(null)} />
          </div>
        ) : (
          <StudentSearch
            label="Your own student ID"
            hint="Type at least 3 characters of your ID or name, then choose yourself."
            required
            chosen={chosen}
            onPick={setLeader}
          />
        )}
        <Field label="Your phone number" name="phone" type="tel" autoComplete="tel" required maxLength={25} />
        <StudentSearch
          label="Other members"
          hint="Add them one by one. Leave this empty if you go alone."
          chosen={chosen}
          onPick={(student) => setMembers([...members, student])}
          inputRef={memberSearch}
        />
        {members.length > 0 && (
          <ul aria-label="Chosen members" className="space-y-2">
            {members.map((member) => (
              <li key={member.id}>
                <Chosen
                  student={member}
                  action="Remove"
                  onClick={() => {
                    setMembers(members.filter(({ id }) => id !== member.id));
                    memberSearch.current?.focus();
                  }}
                />
              </li>
            ))}
          </ul>
        )}
        <Checkbox name="canTakeMore">We can take more members</Checkbox>
      </Part>

      <Part title="2. Your ID card">
        <FileField
          label="Photo of your own student ID card"
          name="photo"
          accept="image/jpeg,image/png"
          hint="Only the team leader's card. Name and ID must be easy to read. JPG or PNG, up to 10 MB. Only the course teachers can see it."
          maxMegabytes={10}
        />
      </Part>

      <Part title="3. Company">
        {companies.length > 0 && (
          <SelectField
            label="Company"
            value={companyId}
            onChange={(event) => setCompanyId(event.currentTarget.value)}
            options={[{ value: "", label: "Add a new company" }, ...companies.map(({ id, name }) => ({ value: id, label: name }))]}
          />
        )}
        {company ? (
          <p className="break-words text-muted">
            {company.address}
            {company.website && <span className="block">{company.website}</span>}
          </p>
        ) : (
          <>
            <Field label="Company name" name="companyName" autoComplete="organization" required maxLength={150} />
            <Field label="Website (optional)" name="website" inputMode="url" autoCapitalize="none" maxLength={200} />
            <Field label="Company address" name="address" autoComplete="off" required maxLength={300} />
          </>
        )}
        <Field label="HR or contact person" name="contactName" autoComplete="off" required maxLength={120} />
        <Field label="Designation" name="contactDesignation" autoComplete="off" required maxLength={120} />
        <Field
          label="Official email"
          hint="We write to the company at this address, so check it carefully."
          name="contactEmail"
          type="email"
          autoComplete="off"
          required
          maxLength={200}
        />
        <Field label="Company phone" name="contactPhone" type="tel" autoComplete="off" required maxLength={25} />
        <Field label="Type of work" hint="For example: web development or networking." name="typeOfWork" required maxLength={200} />
      </Part>

      <Part title="4. Dates">
        <p className="text-muted">The attachment must cover at least 14 days. The first and the last day count.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Start date" name="startsOn" type="date" required />
          <Field label="End date" name="endsOn" type="date" required />
        </div>
      </Part>

      <Card className="space-y-4">
        <p>
          Please check everything. You can&apos;t change it after sending. This Google account will manage the team:{" "}
          <strong className="break-words">{email}</strong>
        </p>
        {percent !== null && <UploadProgress percent={percent} />}
        <FormError message={error} />
        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={busy} className={`${buttonClass} disabled:opacity-70`}>
            {percent !== null ? "Uploading the photo…" : busy ? "Sending…" : "Send registration"}
          </button>
          {percent !== null && percent < 100 && (
            <button type="button" className={quietButtonClass} onClick={() => stop.current?.abort()}>
              Cancel
            </button>
          )}
        </div>
      </Card>
    </form>
  );
}
