export type ZipEntry = { path: string; size: number; /** Reads only this file, so a large zip does not fill the memory. */ open: () => Promise<Blob> };

const DAMAGED = "This zip file is damaged or not complete. Download it again.";
const view = async (part: Blob) => new DataView(await part.arrayBuffer());

/** Reads the list at the end of a zip file. */
export async function readZip(zip: Blob): Promise<ZipEntry[]> {
  const start = Math.max(0, zip.size - 65_557);
  const tail = await view(zip.slice(start));
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error(DAMAGED);
  const count = tail.getUint16(end + 10, true);
  const from = tail.getUint32(end + 16, true);
  const list = await view(zip.slice(from, from + tail.getUint32(end + 12, true)));

  const entries: ZipEntry[] = [];
  for (let at = 0, n = 0; n < count; n++) {
    if (at + 46 > list.byteLength || list.getUint32(at, true) !== 0x02014b50) throw new Error(DAMAGED);
    const [method, packed, size, place] = [list.getUint16(at + 10, true), list.getUint32(at + 20, true), list.getUint32(at + 24, true), list.getUint32(at + 42, true)];
    const [nameLength, extra, comment] = [list.getUint16(at + 28, true), list.getUint16(at + 30, true), list.getUint16(at + 32, true)];
    const path = new TextDecoder().decode(new Uint8Array(list.buffer, at + 46, nameLength));
    const open = async () => {
      const head = await view(zip.slice(place, place + 30));
      if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50) throw new Error(DAMAGED);
      const first = place + 30 + head.getUint16(26, true) + head.getUint16(28, true);
      const data = zip.slice(first, first + packed);
      if (data.size !== packed || ![0, 8].includes(method)) throw new Error(DAMAGED);
      // Somebody may have unpacked the zip and packed it again, which makes the files smaller.
      return method === 0 ? data : new Response(data.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob();
    };
    entries.push({ path, size, open });
    at += 46 + nameLength + extra + comment;
  }
  return entries;
}
