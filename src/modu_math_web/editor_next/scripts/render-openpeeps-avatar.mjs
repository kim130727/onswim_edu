import { createAvatar } from "@dicebear/core";
import { openPeeps } from "@dicebear/collection";

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const raw = Buffer.concat(chunks).toString("utf8").trim();
const cfg = raw ? JSON.parse(raw) : {};

const options = {
  seed: String(cfg.seed || "student"),
  facialHairProbability: 0,
  maskProbability: 0,
  accessoriesProbability: 0,
};

if (cfg.head) options.head = [String(cfg.head)];
if (cfg.face) options.face = [String(cfg.face)];
if (cfg.accessories && cfg.accessories !== "none") {
  options.accessories = [String(cfg.accessories)];
  options.accessoriesProbability = 100;
}
if (cfg.clothingColor) options.clothingColor = [String(cfg.clothingColor).replace(/^#/, "")];
if (cfg.skinColor) options.skinColor = [String(cfg.skinColor).replace(/^#/, "")];
if (cfg.headContrastColor) options.headContrastColor = [String(cfg.headContrastColor).replace(/^#/, "")];
if (cfg.flip) options.flip = true;

const svg = createAvatar(openPeeps, options).toString();
process.stdout.write(svg);
