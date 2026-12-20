const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { createRequire } = require("node:module");

const root = path.resolve(__dirname, "..");
const ts = createRequire(path.join(root, "apps/mobile/package.json"))("typescript");
const renderer = path.join(root, "packages/student-renderer");

// Existing imports at 45b64cbe. Remove the corresponding entry when migrated.
const existing = new Set([
  "konva_editor/converters.ts -> src/inlineMathParser",
  "konva_editor/RichMathTextEditor.tsx -> src/inlineMathParser",
  "konva_editor/ShapeRenderer.tsx -> src/inlineMathParser",
  "konva_editor/ShapeRenderer.tsx -> src/mathTokens",
  "teacher/PublicationForm.tsx -> src/ProgressButton",
  "teacher/TeacherApp.tsx -> src/AuthField",
]);

for (const app of ["apps/mobile", "src/modu_math_web/editor_next"]) {
  test(`${app} uses the public renderer entry point for new imports`, () => {
    const source = path.join(root, app, "src");
    const violations = [];
    for (const file of fs.readdirSync(source, { recursive: true })) {
      if (!/\.[cm]?[jt]sx?$/.test(file)) continue;
      const absolute = path.join(source, file);
      const imports = ts.preProcessFile(fs.readFileSync(absolute, "utf8"), true, true);
      for (const specifier of imports.importedFiles) {
        const name = specifier.fileName;
        if (name.startsWith("@modu/student-renderer/")) {
          violations.push(`${file} -> ${name}`);
        } else if (name.startsWith(".")) {
          const target = path.resolve(path.dirname(absolute), name);
          if (target !== renderer && !target.startsWith(renderer + path.sep)) continue;
          const edge = `${file} -> ${path.relative(renderer, target)}`.replaceAll("\\", "/");
          if (app === "apps/mobile" || !existing.has(edge)) violations.push(edge);
        }
      }
    }
    assert.deepEqual(violations, []);
  });
}
