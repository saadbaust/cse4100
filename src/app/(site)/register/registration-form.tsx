"use client";

import { type FormEvent, useRef, useState } from "react";
import { FileField } from "@/components/file-field";
import { Checkbox, Field, FormError, FormPart } from "@/components/form";
import { PlacementFields, type PlacementValues, readPlacement } from "@/components/placement-fields";
import { Chosen, type Student, StudentList, StudentSearch } from "@/components/student-search";
import { buttonClass, Card, quietButtonClass } from "@/components/ui";
import { BROKEN, uploadFile, UploadProgress } from "@/components/upload";
import { fullCompanyText, isFullCompany } from "@/lib/company-name";
import type { FormState } from "@/lib/form-state";
import type { RegistrationInput } from "@/lib/registration";
import { cancelIdCard, finishIdCard, register, startIdCard } from "./actions";

export type Previous = {
  leader: Student | null;
  members: Student[];
  phone: string;
  canTakeMore: boolean;
  placement: PlacementValues;
};

type Props = {
  email: string;
  /** What was sent before, when a teacher rejected the registration. */
  previous: Previous | null;
  /** Companies that take no more students. */
  full: string[];
};

export function RegistrationForm({ email, previous, full }: Props) {
  const [leader, setLeader] = useState<Student | null>(previous?.leader ?? null);
  const [members, setMembers] = useState<Student[]>(previous?.members ?? []);
  const [percent, setPercent] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const stop = useRef<AbortController>(null);
  /** A photo that arrived is not sent again when something else in the form has to be corrected. */
  const sentPhoto = useRef<{ file: File; fileId: string }>(null);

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
      ...readPlacement(form),
    } satisfies RegistrationInput);
    if (result.error?.includes("photo")) sentPhoto.current = null;
    return result;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    // The server checks it too. Here it saves the upload of the photo.
    const company = String(form.get("companyName") ?? "");
    if (isFullCompany(company, full)) return setError(fullCompanyText(company));
    setBusy(true);
    setError(undefined);
    const result = await send(form).catch((): FormState => ({ error: BROKEN }));
    setBusy(false);
    setError(result.error);
    if (result.saved) window.scrollTo(0, 0);
  }

  return (
    <form method="post" onSubmit={submit} className="space-y-5">
      <FormPart title="1. Your team">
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
            chosen={members}
            onPick={setLeader}
          />
        )}
        <Field label="Your phone number" name="phone" defaultValue={previous?.phone} type="tel" autoComplete="tel" required maxLength={25} />
        <StudentList
          label="Other members"
          hint="Add them one by one. Leave this empty if you go alone."
          listLabel="Chosen members"
          value={members}
          taken={leader ? [leader] : []}
          onChange={setMembers}
        />
        <Checkbox name="canTakeMore" defaultChecked={previous?.canTakeMore}>We can take more members</Checkbox>
      </FormPart>

      <FormPart title="2. Your ID card">
        <FileField
          label="Photo of your own student ID card"
          name="photo"
          accept="image/jpeg,image/png"
          hint="Only the team leader's card. Name and ID must be easy to read. JPG or PNG, up to 10 MB. Only the course teachers can see it."
          maxMegabytes={10}
        />
      </FormPart>

      <PlacementFields values={previous?.placement} titles={["3. Company", "4. Dates"]} full={full} />

      <Card className="space-y-4">
        <p>
          Please check everything. You can&apos;t change it after sending. This Google account will manage the team:{" "}
          <strong className="wrap-anywhere">{email}</strong>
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
