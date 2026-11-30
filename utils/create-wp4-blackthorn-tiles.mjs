import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const [sourceImage, sharpModule = "sharp"] = process.argv.slice(2);
if (!sourceImage) throw new Error("Provide the path to the original Blackthorn image from Te Papa.");

const scan = await readFile(sourceImage);
const expectedHash = "ad6cf5a80173ea177c18054d7038b0c79d9ccb7ddaf8c766d42b6ed68521a53e";
if (createHash("sha256").update(scan).digest("hex") !== expectedHash) {
  throw new Error("Use the original Blackthorn image from Te Papa listed in the artwork credits.");
}

const sharp = createRequire(import.meta.url)(sharpModule);
const scanInfo = await sharp(scan).metadata();
const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => value * value * (3 - 2 * value);
const webp = { quality: 91, alphaQuality: 100, effort: 6, smartSubsample: true };

// Each row gives the crop's x, y, width, height, and clockwise rotation
// measured on the 860 by 835 reference view of the scan.
const right = [
  [26, 138, 180, 530, 0],    // Opening spray and fritillaries
  [80, 650, 640, 167, 270],  // Violets and smaller flowers
  [325, 75, 170, 672, 180],  // Pale branches leading into rust daisies
  [576, 119, 196, 313, 0],   // Pale blossoms and pointed foliage
  [225, 8, 454, 145, 90],    // Twisted stems from the top of the print
  [561, 288, 160, 509, 180], // Branches leaning back into the opening
];
const left = [
  [258, 4, 172, 524, 0],
  [258, 584, 380, 178, 90],
  [574, 104, 172, 634, 180],
  [4, 37, 176, 710, 0],
  [211, 515, 199, 316, 180],
  [460, 116, 158, 505, 180],
];
const header = [
  [120, 2, 620, 103, 270],
  [35, 147, 350, 78, 270],
  [20, 604, 820, 100, 270],
  [450, 230, 390, 89, 90],
];

function cropPrint([x, y, width, height]) {
  return sharp(scan).extract({
    left: Math.round(x * scanInfo.width / 860),
    top: Math.round(y * scanInfo.height / 835),
    width: Math.round(width * scanInfo.width / 860),
    height: Math.round(height * scanInfo.height / 835),
  });
}

function writePrintPixel(output, offset, red, green, blue, edge) {
  // Lift the dark backing and soften the bright ink against the paper.
  const light = .30 * red + .59 * green + .11 * blue;
  const alpha = Math.round(smooth(clamp((light - 64) / 23)) * edge * 255);
  if (!alpha) return;
  const soften = Math.max(0, light - 142) * .21;
  output[offset] = Math.max(0, red - soften);
  output[offset + 1] = Math.max(0, green - soften);
  output[offset + 2] = Math.max(0, blue - soften);
  output[offset + 3] = alpha;
}

async function buildStrip(sections, width, overlap, edgeFade = .13) {
  const samples = await Promise.all(sections.map(async section => {
    const { data, info } = await cropPrint(section).rotate(section[4]).ensureAlpha().raw()
      .toBuffer({ resolveWithObject: true });
    return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
      .resize({ width }).raw().toBuffer({ resolveWithObject: true });
  }));
  const height = samples.reduce((sum, sample) => sum + sample.info.height - overlap, 0);
  const stride = width * 4;
  const strip = Buffer.alloc(stride * height);
  const edge = Array.from({ length: width }, (_, x) =>
    smooth(clamp(Math.min(x, width - 1 - x) / (width * edgeFade))));
  const joinOffsets = Array.from({ length: width }, (_, x) =>
    .23 * Math.sin(2 * Math.PI * x / (width - 1)));

  let writeOffset = 0;
  for (const [index, sample] of samples.entries()) {
    const next = samples[(index + 1) % samples.length].data;
    for (let y = overlap; y < sample.info.height; y++) {
      // Stagger the transition across the width. The last section joins
      // back into the first at the same source row where the strip starts.
      const wrap = Math.max(0, y - (sample.info.height - overlap));
      const progress = wrap / (overlap - 1);
      for (let x = 0; x < width; x++) {
        const source = y * stride + x * 4;
        const following = wrap * stride + x * 4;
        const mix = smooth(clamp((progress - .25 + joinOffsets[x]) / .5));
        const red = (1 - mix) * sample.data[source] + mix * next[following];
        const green = (1 - mix) * sample.data[source + 1] + mix * next[following + 1];
        const blue = (1 - mix) * sample.data[source + 2] + mix * next[following + 2];
        writePrintPixel(strip, writeOffset, red, green, blue, edge[x]);
        writeOffset += 4;
      }
    }
  }
  return sharp(strip, { raw: { width, height, channels: 4 } });
}

async function buildMoonRing() {
  const size = 448;
  const center = (size - 1) / 2;
  const innerRadius = 151;
  const outerRadius = 218;
  const feather = 10;
  // The border follows the stems surrounding the center of Dearle's print.
  const print = await cropPrint([46, 20, 768, 768]).resize(size, size, { fit: "fill" }).ensureAlpha().raw().toBuffer();
  const ring = Buffer.alloc(print.length);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const radius = Math.hypot(x - center, y - center);
      if (radius <= innerRadius || radius >= outerRadius) continue;
      const edge = smooth(clamp((radius - innerRadius) / feather)) *
        smooth(clamp((outerRadius - radius) / feather));
      const offset = 4 * (y * size + x);
      writePrintPixel(ring, offset, print[offset], print[offset + 1], print[offset + 2], edge);
    }
  }
  return sharp(ring, { raw: { width: size, height: size, channels: 4 } });
}

const artworkPath = file => fileURLToPath(new URL(`../public/wp4-assets/${file}`, import.meta.url));
const [rightStrip, leftStrip, headerStrip, moonRing] = await Promise.all([
  buildStrip(right, 192, 42),
  buildStrip(left, 320, 58, .075),
  buildStrip(header, 124, 22, .09),
  buildMoonRing(),
]);
await Promise.all([
  rightStrip.webp(webp).toFile(artworkPath("blackthorn-right.webp")),
  leftStrip.clone().webp(webp).toFile(artworkPath("blackthorn-left.webp")),
  leftStrip.rotate(90).resize({ height: 96 }).webp(webp).toFile(artworkPath("blackthorn-band.webp")),
  headerStrip.rotate(90).webp(webp).toFile(artworkPath("blackthorn-header.webp")),
  moonRing.webp(webp).toFile(artworkPath("blackthorn-moon.webp")),
]);

// Use a whole bloom from the contents strip so it reads at browser tab size.
await sharp(artworkPath("blackthorn-left.webp"))
  .extract({ left: 60, top: 4920, width: 200, height: 200 })
  .resize(64, 64)
  .flatten({ background: "#e9dfc2" })
  .png()
  .toFile(artworkPath("blackthorn-favicon.png"));
