"use client";

import { useState } from "react";
import { ActionForm, Checkbox } from "@/components/form";
import { type Company, PlacementFields, readPlacement } from "@/components/placement-fields";
import { type Student, StudentList } from "@/components/student-search";
import { sendCompany, sendMembers } from "./actions";

export function MembersForm({ members, leaderId }: { members: Student[]; leaderId: string }) {
  const [added, setAdded] = useState<Student[]>([]);
  const others = members.filter(({ id }) => id !== leaderId);
  return (
    <ActionForm
      action={async (_state, form) => {
        const result = await sendMembers({ add: added.map(({ id }) => id), remove: form.getAll("remove").map(String) });
        if (result.saved) setAdded([]);
        return result.saved ? { saved: "Your request was sent." } : result;
      }}
      submit="Send request"
      busy="Sending…"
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

export function CompanyForm({ companies }: { companies: Company[] }) {
  return (
    <ActionForm
      action={async (_state, form) => {
        const result = await sendCompany(readPlacement(form));
        return result.saved ? { saved: "Your request was sent." } : result;
      }}
      submit="Send request"
      busy="Sending…"
      clearAfterSaving
    >
      <PlacementFields companies={companies} titles={["New company", "Dates"]} />
    </ActionForm>
  );
}
