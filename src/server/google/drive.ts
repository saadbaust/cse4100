import "server-only";
import { z } from "zod";
import { UserError } from "@/server/services/errors";
import { DRIVE_API_OFF, type DriveAccess, getDriveAccess, NotConnectedError } from "@/server/services/google-connections";

const API = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const FOLDER = "application/vnd.google-apps.folder";

type Reason = "missing" | "exists" | "full" | "busy" | "disabled" | "refused";
const messages: Record<Reason, string> = {
  missing: "The file is not in Google Drive any more.",
  exists: "The file already exists in Google Drive.",
  full: "Google Drive is full. An admin has to free some space.",
  busy: "Google Drive is not answering well at the moment. Nothing was lost. Wait a minute and try again.",
  disabled: DRIVE_API_OFF,
  refused: "Google Drive refused the request. An admin can test the connection in Admin settings.",
};

export class DriveError extends UserError {
  constructor(readonly reason: Reason) {
    super(messages[reason]);
  }
}

const errorSchema = z.object({ error: z.object({ errors: z.array(z.object({ reason: z.string() })).optional() }) });

async function explain(response: Response): Promise<DriveError> {
  const body: unknown = await response.json().catch(() => null);
  const reason = errorSchema.safeParse(body).data?.error.errors?.[0]?.reason ?? "";
  if (reason === "accessNotConfigured") return new DriveError("disabled");
  if (response.status === 404) return new DriveError("missing");
  if (response.status === 409) return new DriveError("exists");
  if (/quotaExceeded$/i.test(reason) && /storage/i.test(reason)) return new DriveError("full");
  if (response.status === 429 || response.status >= 500 || /rateLimitExceeded/i.test(reason)) return new DriveError("busy");
  console.error("Google Drive refused a request:", response.status, reason || "no reason");
  return new DriveError("refused");
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Every request can be repeated safely: files are made with an ID that was
 * chosen before, so a second try can't make a second file.
 */
async function send(url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
  for (let attempt = 0; ; attempt++) {
    const access = await getDriveAccess();
    let problem: UserError = new DriveError("busy");
    try {
      const response = await fetch(url, {
        ...init,
        headers: { ...init.headers, Authorization: `Bearer ${access.token}` },
        signal: AbortSignal.timeout(20_000),
        cache: "no-store",
      });
      if (response.ok) return response;
      if (response.status === 401) {
        access.forget();
        problem = new NotConnectedError();
      } else {
        problem = await explain(response);
        if (problem instanceof DriveError && problem.reason !== "busy") throw problem;
      }
    } catch (error) {
      if (error instanceof UserError) throw error;
    }
    if (attempt === 2) throw problem;
    await wait(300 * 2 ** attempt);
  }
}

const json = (value: object) => ({ headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });

export async function driveAccountId(): Promise<DriveAccess["accountId"]> {
  return (await getDriveAccess()).accountId;
}

/** Reserves an ID, so that the app knows a file before it exists. */
export async function newDriveId(): Promise<string> {
  const response = await send(`${API}/generateIds?count=1&space=drive&type=files`);
  return z.object({ ids: z.tuple([z.string().min(1)]) }).parse(await response.json()).ids[0];
}

export async function createEmptyFile(id: string, name: string) {
  await send(API, { method: "POST", ...json({ id, name, mimeType: "text/plain" }) });
}

export async function createFolder(id: string, name: string, parentId: string | null) {
  const parents = parentId ? { parents: [parentId] } : {};
  await send(API, { method: "POST", ...json({ id, name, mimeType: FOLDER, ...parents }) });
}

const detailsSchema = z.object({
  trashed: z.boolean().default(false),
  size: z.coerce.number().optional(),
  parents: z.array(z.string()).default([]),
});

/** Returns null when the file or folder does not exist. */
export async function readDetails(id: string) {
  try {
    const response = await send(`${API}/${encodeURIComponent(id)}?fields=trashed,size,parents`);
    return detailsSchema.parse(await response.json());
  } catch (error) {
    if (error instanceof DriveError && error.reason === "missing") return null;
    throw error;
  }
}

/** "to" is not included. */
export async function readPart(id: string, from: number, to: number) {
  const response = await send(`${API}/${encodeURIComponent(id)}?alt=media`, { headers: { Range: `bytes=${from}-${to - 1}` } });
  return new Uint8Array(await response.arrayBuffer());
}

export async function openContent(id: string) {
  return (await send(`${API}/${encodeURIComponent(id)}?alt=media`)).body;
}

export async function deleteFile(id: string) {
  try {
    await send(`${API}/${encodeURIComponent(id)}`, { method: "DELETE" });
  } catch (error) {
    if (!(error instanceof DriveError && error.reason === "missing")) throw error;
  }
}

/** Google keeps a folder in the trash for 30 days, so a mistake can be repaired there. */
export async function moveToTrash(id: string) {
  try {
    await send(`${API}/${encodeURIComponent(id)}`, { method: "PATCH", ...json({ trashed: true }) });
  } catch (error) {
    if (!(error instanceof DriveError && error.reason === "missing")) throw error;
  }
}

/** Renames a file or folder, and moves it when it is not in the wanted folder yet. */
export async function placeFile(id: string, name: string, folderId?: string) {
  const query = new URLSearchParams();
  if (folderId) {
    const details = await readDetails(id);
    if (!details) throw new DriveError("missing");
    if (!details.parents.includes(folderId)) {
      query.set("addParents", folderId);
      if (details.parents.length > 0) query.set("removeParents", details.parents.join(","));
    }
  }
  await send(`${API}/${encodeURIComponent(id)}?${query}`, { method: "PATCH", ...json({ name }) });
}

type NewUpload = { /** Google chooses the ID of its own documents. */ id?: string; name: string; folderId?: string; mimeType: string; size: number; /** Google turns the file into this type. */ becomes?: string; /** Only for uploads from a browser. */ origin?: string };

/** Returns a one-time address. Whoever has it can send this one file and nothing else. */
export async function startUploadSession({ id, name, folderId, mimeType, size, origin, becomes }: NewUpload) {
  const { headers, body } = json({ id, name, mimeType: becomes ?? mimeType, ...(folderId ? { parents: [folderId] } : {}) });
  const response = await send(`${UPLOAD}?uploadType=resumable`, {
    method: "POST",
    body,
    headers: {
      ...headers,
      "X-Upload-Content-Type": mimeType,
      "X-Upload-Content-Length": String(size),
      // Google then lets a page from this address send the file.
      ...(origin ? { Origin: origin } : {}),
    },
  });
  const address = response.headers.get("location");
  if (!address?.startsWith("https://www.googleapis.com/upload/")) throw new DriveError("refused");
  return address;
}

/** Saves a file that the app made itself. A file that arrived only in part is removed again. */
export async function saveNewFile({ data, ...file }: { name: string; folderId: string; mimeType: string; data: Uint8Array }) {
  const id = await newDriveId();
  const address = await startUploadSession({ ...file, id, size: data.length });
  const response = await fetch(address, {
    method: "PUT",
    headers: { "Content-Type": file.mimeType },
    body: new Uint8Array(data),
    signal: AbortSignal.timeout(40_000),
    cache: "no-store",
  }).catch(() => null);
  const details = await readDetails(id);
  if (response?.ok && details?.size === data.length) return;
  await deleteFile(id);
  throw new DriveError("busy");
}

/** Google turns the Word file into a document of its own and gives it back as PDF. The document is deleted at once. */
export async function convertToPdf(word: Uint8Array): Promise<Uint8Array> {
  const mimeType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const becomes = "application/vnd.google-apps.document";
  const address = await startUploadSession({ name: "PDF (can be deleted)", mimeType, becomes, size: word.length });
  const answer: unknown = await fetch(address, {
    method: "PUT",
    headers: { "Content-Type": mimeType },
    body: new Uint8Array(word),
    signal: AbortSignal.timeout(40_000),
    cache: "no-store",
  })
    .then((response) => response.json())
    .catch(() => null);
  const id = z.object({ id: z.string().min(1) }).safeParse(answer).data?.id;
  if (!id) throw new DriveError("busy");
  try {
    const response = await send(`${API}/${encodeURIComponent(id)}/export?mimeType=application%2Fpdf`);
    return new Uint8Array(await response.arrayBuffer());
  } finally {
    await deleteFile(id).catch(() => console.error("A helper document could not be deleted from Google Drive."));
  }
}
