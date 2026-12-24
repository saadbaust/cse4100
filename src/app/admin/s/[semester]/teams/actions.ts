"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { type Step, STEPS } from "@/lib/progress";
import { placementSchema } from "@/lib/registration";
import { semesterPath } from "@/lib/semester-address";
import { requireSemester } from "@/server/auth/viewer";
import { saveForm, withMessage } from "@/server/save-form";
import { approveRequest, refuseRequest } from "@/server/services/change-requests";
import { fillMain } from "@/server/services/semester-companies";
import { setStep } from "@/server/services/steps";
import {
  addNote,
  approvalSchema,
  approveTeam,
  changeGroupNumber,
  changeLeader,
  deleteTeam,
  editPlacement,
  fileTeam,
  groupNumberSchema,
  leaderSchema,
  noteSchema,
  reasonSchema,
  rejectedApprovalSchema,
  rejectionSchema,
  rejectTeams,
  setBlocked,
  undoApproval,
  undoRejection,
  verifyCompany,
} from "@/server/services/teams";

const id = z.uuid();
const idsAnd = <Schema extends z.ZodRawShape>(shape: Schema) => z.object({ teamId: id, ...shape });

export async function approve(semesterId: string, teamId: string, _state: FormState, form: FormData): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(approvalSchema, Object.fromEntries(form), (values) => approveTeam(semester.id, id.parse(teamId), values, viewer));
}

/** Without a new form from the leader. */
export async function approveRejected(semesterId: string, teamId: string, _state: FormState, form: FormData): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(rejectedApprovalSchema, Object.fromEntries(form), (values) => approveTeam(semester.id, id.parse(teamId), values, viewer));
}

export async function backToPending(semesterId: string, teamId: string): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(id, teamId, (team) => undoRejection(semester.id, team, viewer));
}

/** For one team or for several at once. */
export async function reject(semesterId: string, _state: FormState, form: FormData): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  const input = { ids: form.getAll("team"), reason: form.get("reason") };
  return saveForm(rejectionSchema, input, (values) => rejectTeams(semester.id, values, viewer));
}

/** The page says whether it has warned that the company already got an email. */
export async function undo(semesterId: string, teamId: string, warned: boolean): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(idsAnd({ warned: z.boolean() }), { teamId, warned }, (values) =>
    undoApproval(semester.id, values.teamId, values.warned, viewer),
  );
}

export async function markStep(semesterId: string, teamId: string, step: Step, done: boolean): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(idsAnd({ step: z.enum(STEPS), done: z.boolean() }), { teamId, step, done }, (values) =>
    setStep(semester.id, values.teamId, values.step, values.done, viewer.userId),
  );
}

export async function verify(semesterId: string, teamId: string): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(id, teamId, (team) => verifyCompany(semester.id, team, viewer));
}

export async function makeFolder(semesterId: string, teamId: string): Promise<FormState> {
  const { semester } = await requireSemester(semesterId);
  return saveForm(id, teamId, (team) => fileTeam(semester.id, team));
}

export async function block(semesterId: string, teamId: string, blocked: boolean): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(idsAnd({ blocked: z.boolean() }), { teamId, blocked }, (values) =>
    setBlocked(semester.id, values.teamId, values.blocked, viewer),
  );
}

export async function saveLeader(semesterId: string, teamId: string, _state: FormState, form: FormData): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(leaderSchema, Object.fromEntries(form), (values) => changeLeader(semester.id, id.parse(teamId), values, viewer));
}

export async function saveNote(semesterId: string, teamId: string, _state: FormState, form: FormData): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(noteSchema, Object.fromEntries(form), ({ text }) => addNote(semester.id, id.parse(teamId), text, viewer));
}

export async function acceptRequest(
  semesterId: string,
  teamId: string,
  requestId: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(idsAnd({ requestId: id }), { teamId, requestId }, (ids) =>
    approveRequest(semester.id, ids.teamId, ids.requestId, form.has("companyVerified"), viewer.userId),
  );
}

export async function declineRequest(
  semesterId: string,
  teamId: string,
  requestId: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(idsAnd({ requestId: id, reason: reasonSchema }), { teamId, requestId, reason: form.get("reason") }, (values) =>
    refuseRequest(semester.id, values.teamId, values.requestId, values.reason, viewer.userId),
  );
}

export async function saveCompany(semesterId: string, teamId: string, input: unknown): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return withMessage(async () =>
    saveForm(placementSchema, await fillMain(input, async () => semester.id), (placement) => editPlacement(semester.id, id.parse(teamId), placement, viewer)),
  );
}

export async function saveNumber(semesterId: string, teamId: string, _state: FormState, form: FormData): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(groupNumberSchema, Object.fromEntries(form), ({ number }) => changeGroupNumber(semester.id, id.parse(teamId), number, viewer));
}

export async function deleteGroup(semesterId: string, teamId: string): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  const state = await saveForm(id, teamId, (team) => deleteTeam(semester.id, team, viewer));
  if (state.error) return state;
  redirect(`${semesterPath(semester)}/teams`);
}
