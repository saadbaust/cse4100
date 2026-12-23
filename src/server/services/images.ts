import "server-only";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { z } from "zod";
import { getDb } from "@/server/db";
import { appSettings, assets } from "@/server/db/schema";
import { logActivity } from "./activity";
import { UserError } from "./errors";
import { lockSettings } from "./setup";

export type ImageKind = "logo" | "banner";

const SIZES = { logo: { width: 512, height: 256 }, banner: { width: 1600, height: 1600 } };

/**
 * Draws the picture again at a sensible size. This proves that it is a real
 * picture and removes hidden details such as the place where it was taken.
 */
async function redraw(kind: ImageKind, bytes: Buffer) {
  try {
    const picture = sharp(bytes, { limitInputPixels: 50_000_000 });
    const { format } = await picture.metadata();
    if (!["png", "jpeg", "webp"].includes(format ?? "")) throw new Error("Unsupported type");
    return await picture
      .rotate()
      .resize({ ...SIZES[kind], fit: "inside", withoutEnlargement: true })
      .webp({ quality: 88, alphaQuality: 100 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw new UserError("This file is not a picture that can be used. Please choose a PNG or JPG picture.");
  }
}

export async function saveImage(kind: ImageKind, bytes: Buffer, userId: string) {
  const { data, info } = await redraw(kind, bytes);
  await getDb().transaction(async (tx) => {
    const settings = await lockSettings(tx);
    const [asset] = await tx
      .insert(assets)
      .values({ mimeType: "image/webp", width: info.width, height: info.height, data })
      .returning({ id: assets.id });
    await tx.update(appSettings).set(kind === "logo" ? { logoId: asset!.id } : { bannerId: asset!.id });
    const old = kind === "logo" ? settings.logoId : settings.bannerId;
    if (old) await tx.delete(assets).where(eq(assets.id, old));
    await logActivity(tx, kind === "logo" ? "Changed the logo" : "Changed the banner", userId);
  });
}

export async function findImage(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [row] = await getDb().select().from(assets).where(eq(assets.id, id));
  return row ?? null;
}
