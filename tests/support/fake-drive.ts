// A small Google Drive kept in memory. It refuses what the real one refuses.
import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

type Item = { id: string; name: string; mimeType: string; parents: string[]; trashed: boolean; content: Buffer };
const SCOPE = "https://www.googleapis.com/auth/drive.file";

export const drive = {
  items: new Map<string, Item>(),
  sessions: new Map<string, { item: Item; origin: string }>(),
  email: "drive@example.test",
  /** The permission is taken away, like in the settings of a Google account. */
  revoked: false,
  /** The next requests fail with these reasons. */
  failures: [] as { status: number; reason: string }[],
  requests: [] as string[],
  /** These files can't be deleted. */
  keep: new Set<string>(),
};

/** Answers for the token address. Returns null when the request is not about Drive. */
export function driveToken(form: URLSearchParams): [number, object] | null {
  const access = { access_token: "drive-access", token_type: "Bearer", expires_in: 3599 };
  if (form.get("grant_type") === "refresh_token") {
    const valid = form.get("refresh_token") === "drive-refresh" && !drive.revoked;
    return valid ? [200, { ...access, scope: SCOPE }] : [400, { error: "invalid_grant" }];
  }
  const code = form.get("code");
  if (!code?.startsWith("drive-")) return null;
  drive.revoked = false;
  const scope = code === "drive-not-ticked" ? "openid" : SCOPE;
  return [200, { ...access, refresh_token: "drive-refresh", scope }];
}

const failure = (status: number, reason: string) => ({ status, body: { error: { code: status, errors: [{ reason }] } } });

function answer(request: IncomingMessage, url: URL, body: Buffer): { status: number; body?: object | Buffer; headers?: Record<string, string> } {
  const path = url.pathname;
  if (path.startsWith("/upload/") && request.method === "PUT") {
    const id = url.searchParams.get("upload_id") ?? "";
    const session = drive.sessions.get(id);
    if (!session) return { status: 404 };
    drive.sessions.delete(id);
    drive.items.set(session.item.id, { ...session.item, content: body });
    // Google lets the page read the answer only when the upload was started for its address.
    return { status: 200, body: { id: session.item.id }, headers: { "access-control-allow-origin": session.origin } };
  }
  if (request.headers.authorization !== "Bearer drive-access" || drive.revoked) return failure(401, "authError");
  const next = drive.failures.shift();
  if (next) return failure(next.status, next.reason);
  if (path.includes("/permissions")) return failure(403, "theAppMustNeverShareFiles");

  if (path === "/drive/v3/about") {
    return {
      status: 200,
      body: { user: { permissionId: `id-of-${drive.email}`, emailAddress: drive.email }, storageQuota: { limit: "16106127360", usage: "1073741824" } },
    };
  }
  if (path === "/drive/v3/files/generateIds") return { status: 200, body: { ids: [randomUUID()] } };

  if (request.method === "POST") {
    const asked = JSON.parse(body.toString()) as Partial<Item>;
    const { name, mimeType, parents = ["root"] } = asked;
    const isDocument = mimeType === "application/vnd.google-apps.document";
    // Google refuses a chosen ID for its own documents.
    if (asked.id && isDocument) return failure(400, "invalid");
    const id = isDocument ? randomUUID() : asked.id;
    if (!id || !name || !mimeType) return failure(400, "required");
    if (drive.items.has(id)) return failure(409, "fileIdInUse");
    if (parents[0] !== "root" && !drive.items.has(parents[0]!)) return failure(404, "notFound");
    const item = { id, name, mimeType, parents, trashed: false, content: Buffer.alloc(0) };
    if (path === "/drive/v3/files") {
      drive.items.set(id, item);
      return { status: 200, body: { id } };
    }
    const session = randomUUID();
    drive.sessions.set(session, { item, origin: request.headers.origin ?? "none" });
    const location = `https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=${session}`;
    return { status: 200, headers: { location } };
  }

  if (path.endsWith("/export")) {
    const document = drive.items.get(path.split("/").at(-2)!);
    return document?.mimeType.includes("google-apps") ? { status: 200, body: Buffer.from("%PDF-1.7 made by Google") } : failure(403, "fileNotExportable");
  }
  const item = drive.items.get(path.split("/").pop()!);
  if (!item) return failure(404, "notFound");
  if (request.method === "DELETE") {
    if (drive.keep.has(item.id)) return failure(403, "forbidden");
    drive.items.delete(item.id);
    return { status: 204 };
  }
  if (request.method === "PATCH") {
    const [add, remove] = ["addParents", "removeParents"].map((name) => url.searchParams.get(name)?.split(",") ?? []);
    if (add!.some((id) => !drive.items.has(id))) return failure(404, "notFound");
    // A file can be in one folder only.
    if (add!.length > 0 && item.parents.some((id) => !remove!.includes(id))) return failure(403, "cannotAddParent");
    if (add!.length > 0) item.parents = add!;
    const change = JSON.parse(body.toString()) as Partial<Item>;
    item.name = change.name ?? item.name;
    item.trashed = change.trashed ?? item.trashed;
    return { status: 200, body: { id: item.id } };
  }
  if (url.searchParams.get("alt") === "media") {
    const range = /bytes=(\d+)-(\d+)/.exec(request.headers.range ?? "");
    return range ? { status: 206, body: item.content.subarray(Number(range[1]), Number(range[2]) + 1) } : { status: 200, body: item.content };
  }
  return { status: 200, body: { trashed: item.trashed, parents: item.parents, size: String(item.content.length) } };
}

export function answerDrive(request: IncomingMessage, response: ServerResponse, body: Buffer) {
  const url = new URL(request.url!, "https://www.googleapis.com");
  drive.requests.push(`${request.method} ${url.pathname}`);
  const result = answer(request, url, body);
  const content = Buffer.isBuffer(result.body) ? result.body : JSON.stringify(result.body ?? {});
  response.writeHead(result.status, { "content-type": "application/json", ...result.headers }).end(result.status === 204 ? undefined : content);
}
