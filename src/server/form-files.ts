import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { FORMS, type FormKind } from "@/lib/forms";

/** The empty form from the folder "forms" of the repository. It comes with the app, so the live app always has the newest one. */
export const readForm = (kind: FormKind) => readFile(path.join(process.cwd(), "forms", FORMS[kind].file));
