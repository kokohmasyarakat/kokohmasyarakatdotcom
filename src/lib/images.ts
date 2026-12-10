export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

const SIGNATURES: { type: string; ext: string; match: (b: Uint8Array) => boolean }[] = [
  { type: "image/jpeg", ext: "jpg", match: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    type: "image/png",
    ext: "png",
    match: (b) => [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v),
  },
  {
    type: "image/webp",
    ext: "webp",
    match: (b) =>
      String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP",
  },
];

/** Checks the file's real bytes, not the name or the declared type. Returns null for anything that is not a JPEG, PNG or WebP. */
export function sniffImage(bytes: Uint8Array) {
  const found = SIGNATURES.find((s) => s.match(bytes));
  return found ? { type: found.type, ext: found.ext } : null;
}
