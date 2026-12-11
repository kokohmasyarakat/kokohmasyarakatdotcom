/**
 * Draws the site icons into public/ (favicon.ico, apple-touch-icon.png, icon-192/512, logo-512).
 * Run once after a brand change: `node --import tsx scripts/generate-icons.tsx`. The PNGs are committed.
 */
import { readFile, writeFile } from "node:fs/promises";
import { ImageResponse } from "next/og";

const BRAND = "#b91c1c";
const root = new URL("../public/", import.meta.url);
const bold = await readFile(new URL("fonts/og/Inter-Bold.woff", root));

async function draw(size: number, { padding = 0, radius = 0.22 }: { padding?: number; radius?: number } = {}) {
  const inner = size - padding * 2;
  const image = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: padding ? BRAND : "transparent" }}>
        <div style={{ width: inner, height: inner, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: padding ? 0 : inner * radius, background: BRAND, color: "#fff", fontFamily: "Inter", fontWeight: 700, fontSize: inner * 0.46, letterSpacing: -inner * 0.02 }}>KM</div>
      </div>
    ),
    { width: size, height: size, fonts: [{ name: "Inter", data: bold, weight: 700, style: "normal" }] },
  );
  return Buffer.from(await image.arrayBuffer());
}

/** An .ico file holding one PNG image (supported by every current browser). */
function ico(png: Buffer, size: number) {
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(1, 4); // one image
  header.writeUInt8(size >= 256 ? 0 : size, 6);
  header.writeUInt8(size >= 256 ? 0 : size, 7);
  header.writeUInt8(0, 8); // no palette
  header.writeUInt8(0, 9);
  header.writeUInt16LE(1, 10); // colour planes
  header.writeUInt16LE(32, 12); // bits per pixel
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(22, 18); // image data offset
  return Buffer.concat([header, png]);
}

await writeFile(new URL("favicon.ico", root), ico(await draw(32), 32));
await writeFile(new URL("apple-touch-icon.png", root), await draw(180, { padding: 1 }));
await writeFile(new URL("icon-192.png", root), await draw(192));
await writeFile(new URL("icon-512.png", root), await draw(512));
await writeFile(new URL("icon-maskable-512.png", root), await draw(512, { padding: 1 }));
await writeFile(new URL("logo-512.png", root), await draw(512, { padding: 1 }));
console.log("icons written");
