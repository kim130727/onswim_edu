import { fileURLToPath } from "node:url";

export const editorNodeEsbuildOptions = {
  nodePaths: [fileURLToPath(new URL("../node_modules", import.meta.url))],
  loader: { ".css": "empty" },
};
