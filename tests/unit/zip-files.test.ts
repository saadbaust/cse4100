import { strFromU8, unzipSync } from "fflate";
import { expect, it } from "vitest";
import { type ZipItem, zipFiles } from "@/lib/zip-files";

const item = (name: string, size = 5): ZipItem => ({ id: name, path: `Invented Winter/Group 01/${name}`, size, kind: "photo", mimeType: "image/jpeg" });
const content = (name: string, size = 5) => new Uint8Array(size).fill(name.charCodeAt(0));

async function run(items: ZipItem[], change: Partial<Parameters<typeof zipFiles>[0]> = {}) {
  const zips: { name: string; blob: Blob }[] = [];
  const steps: number[][] = [];
  const result = await zipFiles({
    name: "Files", items, load: async ({ id, size }) => content(id, size), save: (name, blob) => zips.push({ name, blob }), onProgress: (...step) => steps.push(step), ...change,
  });
  const open = await Promise.all(zips.map(async ({ name, blob }) => ({ name, files: unzipSync(new Uint8Array(await blob.arrayBuffer())) })));
  return { result, open, steps };
}

it("puts every file unchanged into one zip, with a list", async () => {
  const { result, open, steps } = await run([item("a.jpg"), item("রহিম b.jpg", 7)]);
  expect(result).toEqual({ saved: 2, parts: 1, failed: [] });
  expect(steps).toEqual([[1, 5], [2, 12]]);
  expect(open.map(({ name }) => name)).toEqual(["Files.zip"]);
  const { files } = open[0]!;
  expect(files["Invented Winter/Group 01/রহিম b.jpg"]).toEqual(content("রহিম b.jpg", 7));
  expect(JSON.parse(strFromU8(files["files.json"]!))).toMatchObject({ files: [{ id: "a.jpg" }, { id: "রহিম b.jpg", size: 7 }], failed: [] });
});

it("starts a new zip before one gets too large, and each has its own list", async () => {
  const { result, open } = await run([item("a.jpg", 6), item("b.jpg", 6), item("c.jpg", 20), item("d.jpg", 1)], { maxBytes: 12 });
  expect(result).toMatchObject({ saved: 4, parts: 3 });
  expect(open.map(({ name, files }) => [name, Object.keys(files).map((path) => path.split("/").pop())])).toEqual([
    ["Files-Part-1.zip", ["a.jpg", "b.jpg", "files.json"]], ["Files-Part-2.zip", ["c.jpg", "files.json"]], ["Files-Part-3.zip", ["d.jpg", "files.json"]],
  ]);
});

it("goes on when a file is lost, and says which one", async () => {
  const load = async ({ id, size }: ZipItem) => {
    if (id === "a.jpg") throw new Error("The file was not found.");
    return content(id, size);
  };
  const { result, open } = await run([item("a.jpg"), item("b.jpg")], { load });
  expect(result).toEqual({ saved: 1, parts: 1, failed: [{ path: "Invented Winter/Group 01/a.jpg", reason: "The file was not found." }] });
  expect(JSON.parse(strFromU8(open[0]!.files["files.json"]!)).failed).toHaveLength(1);
  const stopped = async () => Promise.reject(new DOMException("Stopped", "AbortError"));
  await expect(run([item("a.jpg")], { load: stopped })).rejects.toThrow("Stopped");
});

it("fetches three files at once, and packs them in their order also when a later one arrives first", async () => {
  let open = 0;
  let most = 0;
  const names = ["a.jpg", "b.jpg", "c.jpg", "d.jpg", "e.jpg"];
  const load = async ({ id, size }: ZipItem) => {
    most = Math.max(most, ++open);
    await new Promise((resolve) => setTimeout(resolve, id === "a.jpg" ? 30 : 5));
    open--;
    if (id === "c.jpg") throw new Error("Lost");
    return content(id, size);
  };
  const { result, open: zips, steps } = await run(names.map((name) => item(name)), { load });
  expect(most).toBe(3);
  expect(result).toMatchObject({ saved: 4, failed: [{ path: "Invented Winter/Group 01/c.jpg" }] });
  expect(Object.keys(zips[0]!.files).map((path) => path.split("/").pop())).toEqual(["a.jpg", "b.jpg", "d.jpg", "e.jpg", "files.json"]);
  expect(zips[0]!.files["Invented Winter/Group 01/b.jpg"]).toEqual(content("b.jpg"));
  expect(steps.map(([done]) => done)).toEqual([1, 2, 3, 4, 5]);
});
