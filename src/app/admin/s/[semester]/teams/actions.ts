"use server";

import { after } from "next/server";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { type Step, STEPS } from "@/lib/progress";
import { companyEmailSchema } from "@/lib/templates";
import { currentOrigin } from "@/server/auth/origin";
import { requireSemester } from "@/server/auth/viewer";
import { saveForm } from "@/server/save-form";
import { approveRequest, refuseRequest } from "@/server/services/change-requests";
import { markAsSent, notifyLeaders, sendCompanyEmail, settleEmail } from "@/server/services/emails";
import { setStep } from "@/server/services/steps";
import {
  addNote,
  approvalSchema,
  approveTeam,
  changeLeader,
  fileTeam,
  leaderSchema,
  noteSchema,
  reasonSchema,
  rejectionSchema,
  rejectTeams,
  setBlocked,
  undoApproval,
  verifyCompany,
} from "@/server/services/teams";

const id = z.uuid();
const idsAnd = <Schema extends z.ZodRawShape>(shape: Schema) => z.object({ teamId: id, ...shape });

export async function approve(semesterId: string, teamId: string, _state: FormState, form: FormData): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  const origin = await currentOrigin();
  return saveForm(approvalSchema, Object.fromEntries(form), async (values) => {
    await approveTeam(semester.id, id.parse(teamId), values, viewer);
    after(() => notifyLeaders("approved", semester.id, [teamId], origin));
  });
}

/** For one team or for several at once. */
export async function reject(semesterId: string, _state: FormState, form: FormData): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  const input = { ids: form.getAll("team"), reason: form.get("reason") };
  const origin = await currentOrigin();
  return saveForm(rejectionSchema, input, async (values) => {
    await rejectTeams(semester.id, values, viewer);
    after(() => notifyLeaders("rejected", semester.id, values.ids, origin));
  });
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
  const origin = await currentOrigin();
  return saveForm(idsAnd({ step: z.enum(STEPS), done: z.boolean() }), { teamId, step, done }, async (values) => {
    await setStep(semester.id, values.teamId, values.step, values.done, viewer.userId);
    if (values.step === "documents-ready" && values.done) after(() => notifyLeaders("documents", semester.id, [values.teamId], origin));
  });
}

const readEmail = (form: FormData) => ({ ...Object.fromEntries(form), teamIds: form.getAll("teamIds") });

export async function sendEmail(semesterId: string, form: FormData): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(companyEmailSchema, readEmail(form), (email) => sendCompanyEmail(semester.id, email, viewer.userId));
}

export async function sentByHand(semesterId: string, form: FormData): Promise<FormState> {
  const { viewer, semester } = await requireSemester(semesterId);
  return saveForm(companyEmailSchema, readEmail(form), (email) => markAsSent(semester.id, email, viewer.userId));
}

export async function settle(semesterId: string, emailId: string, wasSent: boolean): Promise<FormState> {
  const { semester } = await requireSemester(semesterId);
  return saveForm(z.object({ emailId: id, wasSent: z.boolean() }), { emailId, wasSent }, (values) =>
    settleEmail(semester.id, values.emailId, values.wasSent),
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
