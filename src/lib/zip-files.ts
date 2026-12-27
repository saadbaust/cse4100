import { strToU8, Zip, ZipPassThrough } from "fflate";

export type ZipItem = { id: string; path: string; size: number; kind: string; mimeType: string };
export type ZipResult = { saved: number; parts: number; failed: { path: string; reason: string }[] };

type Options = {
  name: string;
  items: ZipItem[];
  /** Fetches one file completely, or throws. */
  load: (item: ZipItem) => Promise<Uint8Array>;
  /** Gets each finished zip. */
  save: (name: string, zip: Blob) => void;
  onProgress: (done: number, bytes: number) => void;
  /** A new zip starts when one has this many bytes, because a browser can't hold everything at once. */
  maxBytes?: number;
};

/** A file takes about a second to arrive, so the next ones are fetched already. They are still packed in their order. */
const AT_ONCE = 3;

/** Photos and PowerPoint files are compressed already, so they are only stored. That is fast, also on a phone. */
export async function zipFiles({ name, items, load, save, onProgress, maxBytes = 400_000_000 }: Options): Promise<ZipResult> {
  const failed: ZipResult["failed"] = [];
  let saved = 0;
  let parts = 0;
  let bytes = 0;
  let chunks: Uint8Array<ArrayBuffer>[] = [];
  let inside: ZipItem[] = [];
  let size = 0;
  let zip = start();

  function start() {
    chunks = [];
    inside = [];
    size = 0;
    return new Zip((error, chunk) => {
      if (error) throw error;
      chunks.push(new Uint8Array(chunk));
    });
  }
  function add(path: string, data: Uint8Array) {
    const entry = new ZipPassThrough(path);
    zip.add(entry);
    entry.push(data, true);
  }
  function finish(isLast: boolean) {
    parts++;
    // Says which file of the database each one is, for the day when they have to be put back.
    add("files.json", strToU8(JSON.stringify({ files: inside, failed: isLast ? failed : [] }, null, 2)));
    zip.end();
    save(isLast && parts === 1 ? `${name}.zip` : `${name}-Part-${parts}.zip`, new Blob(chunks as BlobPart[], { type: "application/zip" }));
    zip = start();
  }

  const started = new Map<number, Promise<Uint8Array>>();
  function fetchAhead(from: number) {
    for (let index = from; index < Math.min(from + AT_ONCE, items.length); index++) {
      if (started.has(index)) continue;
      const file = load(items[index]!);
      // Its turn comes later. Until then, nobody else looks at the problem.
      file.catch(() => undefined);
      started.set(index, file);
    }
  }

  for (const [index, item] of items.entries()) {
    fetchAhead(index);
    try {
      const data = await started.get(index)!;
      if (size > 0 && size + data.length > maxBytes) finish(false);
      add(item.path, data);
      inside.push(item);
      saved++;
      size += data.length;
      bytes += data.length;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      failed.push({ path: item.path, reason: error instanceof Error ? error.message : "Unknown" });
    }
    started.delete(index);
    onProgress(index + 1, bytes);
  }
  finish(true);
  return { saved, parts, failed };
}
