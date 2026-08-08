/**
 * Generates the PWA icon set from a pixel map.
 *
 * Run: npm run icons
 *
 * Why not just ship PNGs? Because the source of truth should be the pixel grid
 * itself — the icons are literally the app's `wallet` glyph scaled by an
 * integer factor, so they stay crisp at every size and can be regenerated if
 * the glyph changes.
 *
 * Why hand-roll a PNG encoder instead of using sharp or canvas? Both are heavy
 * native dependencies for what is, at this resolution, a few hundred bytes of
 * uncompressed RGBA and a zlib call that Node already ships. No install step,
 * no platform-specific binaries in a repo that otherwise has none.
 */

import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "public", "icons");

const BG = [0x0b, 0x0b, 0x0f, 0xff]; // --color-base
const FG = [0x5b, 0xf0, 0x8f, 0xff]; // --color-lime

/** The same wallet glyph the app header uses, 12x12. */
const WALLET = [
  "............",
  "............",
  ".##########.",
  "############",
  "##........##",
  "##.......###",
  "##......####",
  "##.......###",
  "##........##",
  "############",
  ".##########.",
  "............",
];

/* -------------------------------------------------------------------------- */
/* Minimal PNG encoder                                                        */
/* -------------------------------------------------------------------------- */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeAndData = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData), 0);
  return Buffer.concat([length, typeAndData, crc]);
}

/** `pixels` is RGBA, row-major, width*height*4 bytes. */
function encodePng(width, height, pixels) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: RGBA
  ihdr[10] = 0; // deflate
  ihdr[11] = 0; // adaptive filtering
  ihdr[12] = 0; // no interlace

  // Each scanline is prefixed with its filter type; 0 = None. At this size the
  // extra compression from real filtering isn't worth the code.
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/* -------------------------------------------------------------------------- */
/* Drawing                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Draw the glyph on a `gridSize` cell canvas, then scale each cell to a whole
 * number of pixels. `size` must be divisible by `gridSize` or the result would
 * need resampling — which is exactly what a pixel icon must never do.
 */
function render({ size, gridSize, glyphOffset, border, glyphScale = 1 }) {
  if (size % gridSize !== 0) {
    throw new Error(`${size} is not divisible by grid ${gridSize}`);
  }
  const scale = size / gridSize;

  // Build the cell grid first: false = background, true = foreground.
  const cells = Array.from({ length: gridSize }, () => new Array(gridSize).fill(false));

  if (border) {
    for (let i = 0; i < gridSize; i++) {
      cells[0][i] = true;
      cells[gridSize - 1][i] = true;
      cells[i][0] = true;
      cells[i][gridSize - 1] = true;
    }
  }

  // glyphScale blows each glyph cell up to an integer block of grid cells, so
  // the glyph can be sized independently of the canvas resolution while still
  // landing exactly on the grid.
  WALLET.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] !== "#") continue;
      for (let dy = 0; dy < glyphScale; dy++) {
        for (let dx = 0; dx < glyphScale; dx++) {
          const gy = y * glyphScale + dy + glyphOffset;
          const gx = x * glyphScale + dx + glyphOffset;
          if (gy >= 0 && gy < gridSize && gx >= 0 && gx < gridSize) cells[gy][gx] = true;
        }
      }
    }
  });

  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const colour = cells[Math.floor(y / scale)][Math.floor(x / scale)] ? FG : BG;
      const i = (y * size + x) * 4;
      pixels[i] = colour[0];
      pixels[i + 1] = colour[1];
      pixels[i + 2] = colour[2];
      pixels[i + 3] = colour[3];
    }
  }

  return encodePng(size, size, pixels);
}

/* -------------------------------------------------------------------------- */

mkdirSync(OUT, { recursive: true });

const targets = [
  // 16-cell grid: 1-cell frame, 12-cell glyph inset by 2.
  { file: "icon-192.png", size: 192, gridSize: 16, glyphOffset: 2, border: true },
  { file: "icon-512.png", size: 512, gridSize: 16, glyphOffset: 2, border: true },
  { file: "apple-touch-icon.png", size: 180, gridSize: 20, glyphOffset: 4, border: false },
  // Maskable: the glyph at 3x fills 36 of 64 cells = 56% of the canvas,
  // comfortably inside the 80% safe zone Android crops to, and with no frame
  // for a circular mask to clip. 64 divides 512; 20 does not, which is what
  // the divisibility guard above is there to catch.
  {
    file: "maskable-512.png",
    size: 512,
    gridSize: 64,
    glyphScale: 3,
    glyphOffset: 14,
    border: false,
  },
];

for (const t of targets) {
  writeFileSync(join(OUT, t.file), render(t));
  console.log(`wrote public/icons/${t.file} (${t.size}x${t.size})`);
}

// Favicon as SVG: sharper than a 32px PNG in every browser tab, and it is the
// same glyph expressed as rects.
const rects = WALLET.flatMap((row, y) => {
  const out = [];
  let x = 0;
  while (x < row.length) {
    if (row[x] !== "#") {
      x++;
      continue;
    }
    let w = 0;
    while (x + w < row.length && row[x + w] === "#") w++;
    out.push(`<rect x="${x + 2}" y="${y + 2}" width="${w}" height="1" fill="#5BF08F"/>`);
    x += w;
  }
  return out;
});

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
<rect width="16" height="16" fill="#0B0B0F"/>
<path d="M0 0h16v1H0zM0 15h16v1H0zM0 0h1v16H0zM15 0h1v16h-1z" fill="#5BF08F"/>
${rects.join("\n")}
</svg>
`;

writeFileSync(join(ROOT, "public", "favicon.svg"), svg);
console.log("wrote public/favicon.svg");
