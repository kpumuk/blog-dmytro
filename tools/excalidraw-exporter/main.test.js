import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { convert } from "./main.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..", "..");
const sampleInput = path.join(
  repoRoot,
  "content",
  "posts",
  "20240827165643-on-dangers-of-open3-popen3",
  "open3-deadlock.excalidraw"
);

test("convert rewrites embedded fonts to local font assets", async () => {
  const tempRoot = await fs.mkdtemp(
    path.join(os.tmpdir(), "excalidraw-exporter-")
  );
  const tempInput = path.join(tempRoot, "open3-deadlock.excalidraw");
  const tempFontDir = path.join(tempRoot, "fonts");

  await fs.copyFile(sampleInput, tempInput);
  await convert(tempInput, { darkMode: false, fontOutputDir: tempFontDir });

  const svg = await fs.readFile(
    path.join(tempRoot, "open3-deadlock-light.svg"),
    "utf8"
  );
  const linkedFonts = [
    ...svg.matchAll(/\/fonts\/excalidraw\/([^'")\s]+\.woff2)/g),
  ].map((match) => match[1]);

  assert.ok(linkedFonts.length > 0);
  assert.doesNotMatch(svg, /data:font\/woff2/);
  assert.doesNotMatch(svg, /https:\/\/.*woff2/);
  assert.match(svg, /font-family="Excalifont,/);
  assert.match(svg, /font-family="Nunito,/);
  assert.match(svg, /font-family="Comic Shanns,/);
  assert.doesNotMatch(svg, /font-family="Virgil,/);
  assert.doesNotMatch(svg, /font-family="Helvetica,/);
  assert.doesNotMatch(svg, /font-family="Cascadia,/);
  assert.match(svg, /<svg[^>]*style="[^"]*background-color:\s*#fffef8/);

  for (const fontFile of linkedFonts) {
    await fs.access(path.join(tempFontDir, fontFile));
  }
});

test("convert measures text with Excalidraw's fonts, not the OS fonts", async () => {
  const tempRoot = await fs.mkdtemp(
    path.join(os.tmpdir(), "excalidraw-exporter-")
  );
  const tempInput = path.join(tempRoot, "open3-deadlock.excalidraw");

  await fs.copyFile(sampleInput, tempInput);
  await convert(tempInput, {
    darkMode: false,
    fontOutputDir: path.join(tempRoot, "fonts"),
  });

  const svg = await fs.readFile(
    path.join(tempRoot, "open3-deadlock-light.svg"),
    "utf8"
  );
  // Each text element is a group rotated around its center, so its width is
  // twice the center's x offset.
  const svgWidths = new Map(
    [...svg.matchAll(/rotate\(0 ([\d.]+) [\d.]+\)"><text[^>]*>([^<]*)</g)].map(
      ([, centerX, firstLine]) => [firstLine, 2 * Number(centerX)]
    )
  );
  // Excalidraw in the browser measured these widths with the same fonts.
  const { elements } = JSON.parse(await fs.readFile(sampleInput, "utf8"));
  const texts = elements.filter((element) => element.type === "text");

  assert.ok(texts.length > 0);
  for (const { text, width } of texts) {
    const [firstLine] = text.split("\n");
    assert.ok(svgWidths.has(firstLine), `no SVG text for ${firstLine}`);
    assert.ok(
      Math.abs(svgWidths.get(firstLine) - width) < 0.01,
      `${firstLine}: ${svgWidths.get(firstLine)} != ${width}`
    );
  }
});

test("convert keeps dark-mode filter off the root svg", async () => {
  const tempRoot = await fs.mkdtemp(
    path.join(os.tmpdir(), "excalidraw-exporter-")
  );
  const tempInput = path.join(tempRoot, "open3-deadlock.excalidraw");

  await fs.copyFile(sampleInput, tempInput);
  await convert(tempInput, {
    darkMode: true,
    fontOutputDir: path.join(tempRoot, "fonts"),
  });

  const svg = await fs.readFile(
    path.join(tempRoot, "open3-deadlock-dark.svg"),
    "utf8"
  );

  assert.doesNotMatch(svg, /<svg[^>]*\sfilter="/);
  assert.match(svg, /<svg[^>]*style="[^"]*background-color:\s*#1f222a/);
  assert.match(svg, /<g filter="invert\(93%\) hue-rotate\(180deg\)">/);
});
