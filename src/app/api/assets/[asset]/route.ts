import { databaseState } from "@/lib/environment";
import { findImage } from "@/server/services/images";

/** The logo and banner are public, because the home page shows them. */
export async function GET(_request: Request, { params }: RouteContext<"/api/assets/[asset]">) {
  const image = databaseState(process.env) === "available" ? await findImage((await params).asset) : null;
  if (!image) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(image.data), {
    headers: {
      "Content-Type": image.mimeType,
      // A changed picture gets a new address.
      "Cache-Control": "public, max-age=31536000, immutable",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
