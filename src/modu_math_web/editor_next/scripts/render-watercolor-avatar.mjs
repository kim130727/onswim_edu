import { api, createCanvas, Image } from "./watercolor-test-runtime.mjs";

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const input = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
const gender = input.gender === "boy" ? "boy" : "girl";
const base = api.getDefaultAvatarConfig(gender);
const config = {
  ...base,
  ...(input.hair ? { hair: input.hair } : {}),
  ...(input.pose ? { pose: input.pose } : {}),
  ...(input.skinTone ? { skinTone: input.skinTone } : {}),
  ...(input.hairColor ? { hairColor: input.hairColor } : {}),
  ...(input.clothColor ? { clothColor: input.clothColor } : {}),
  ...(input.eyes ? { eyes: input.eyes } : {}),
  ...(input.mouth ? { mouth: input.mouth } : {}),
  ...(input.accessory ? { accessory: input.accessory } : {}),
};
const webpUrl = await api.renderWatercolorAvatar(config);
const bytes = Buffer.from(webpUrl.split(",")[1], "base64");
const img = new Image();
img.src = bytes;
await img.decode();
const canvas = createCanvas(img.width, img.height);
canvas.getContext("2d").drawImage(img, 0, 0);
process.stdout.write(`data:image/png;base64,${canvas.toBuffer("image/png").toString("base64")}`);
