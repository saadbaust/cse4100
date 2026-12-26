import { strFromU8, strToU8, zipSync } from "fflate";
import { expect, it } from "vitest";
import { readZip } from "@/lib/read-zip";
import { zipFiles } from "@/lib/zip-files";

const text = async (blob: Blob) => strFromU8(new Uint8Array(await blob.arrayBuffer()));

it("reads what the app has written, and a zip that was packed again", async () => {
  let made: Blob | undefined;
  const item = { id: "1", path: "Invented/Group 01/রহিম.jpg", size: 5, kind: "photo", mimeType: "image/jpeg" };
  await zipFiles({ name: "x", items: [item], load: async () => strToU8("hello"), save: (_name, zip) => (made = zip), onProgress: () => undefined });
  const again = new Blob([new Uint8Array(zipSync({ [item.path]: strToU8("hello ".repeat(50)), "files.json": strToU8("{}") }, { level: 9, comment: "packed again" }))]);
  for (const [zip, content] of [[made!, "hello"], [again, "hello ".repeat(50)]] as const) {
    const entries = await readZip(zip);
    expect(entries.map(({ path }) => path)).toEqual([item.path, "files.json"]);
    expect(entries[0]!.size).toBe(content.length);
    expect(await text(await entries[0]!.open())).toBe(content);
  }
});

it("says when a zip is damaged", async () => {
  const zip = zipSync({ "a.txt": strToU8("hello") });
  for (const bad of [new Uint8Array(), strToU8("not a zip at all, only some words"), zip.slice(0, -30)]) await expect(readZip(new Blob([new Uint8Array(bad)]))).rejects.toThrow("damaged");
  const broken = new Uint8Array(zip);
  broken[0] = 0;
  await expect((await readZip(new Blob([broken])))[0]!.open()).rejects.toThrow("damaged");
});
