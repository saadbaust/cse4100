"use client";

import { useState } from "react";
import { ActionForm, Checkbox } from "@/components/form";
import { type Choices, PlacementFields, type PlacementValues, readPlacement } from "@/components/placement-fields";
import { type Student, StudentList } from "@/components/student-search";
import type { FormState } from "@/lib/form-state";

type Send = (input: unknown) => Promise<FormState>;
type Texts = { submit: string; saved: string };

type MembersProps = Texts & { members: Student[]; leaderId: string; send: Send };

/** For the request of a leader. */
export function MembersForm({ members, leaderId, send, submit, saved }: MembersProps) {
  const [added, setAdded] = useState<Student[]>([]);
  const others = members.filter(({ id }) => id !== leaderId);
  return (
    <ActionForm
      action={async (_state, form) => {
        const result = await send({ add: added.map(({ id }) => id), remove: form.getAll("remove").map(String) });
        if (result.saved) setAdded([]);
        return result.saved ? { saved } : result;
      }}
      submit={submit}
      clearAfterSaving
    >
      <StudentList
        label="Add members"
        hint="Type at least 3 characters of an ID or name, then choose the student."
        listLabel="Members to add"
        value={added}
        taken={members}
        onChange={setAdded}
      />
      {others.length > 0 && (
        <fieldset>
          <legend className="font-medium">Remove members</legend>
          {others.map((member) => (
            <Checkbox key={member.id} name="remove" value={member.id}>
              {member.studentId} {member.name}
            </Checkbox>
          ))}
        </fieldset>
      )}
    </ActionForm>
  );
}

type CompanyProps = Texts & { send: Send; values?: PlacementValues; titles: [string, string]; choices: Choices; forLeader?: boolean };

export function CompanyForm({ send, values, titles, submit, saved, choices, forLeader }: CompanyProps) {
  // An empty form starts again after sending.
  const [round, setRound] = useState(0);
  return (
    <ActionForm
      action={async (_state, form) => {
        const result = await send(readPlacement(form));
        if (result.saved && !values) setRound((before) => before + 1);
        return result.saved ? { saved } : result;
      }}
      submit={submit}
      clearAfterSaving={!values}
    >
      <PlacementFields key={round} values={values} titles={titles} choices={choices} forLeader={forLeader} />
    </ActionForm>
  );
}
