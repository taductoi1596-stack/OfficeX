import { createRequire } from "module";
import path from "path";

const require = createRequire(import.meta.url);
let jsRecommended = {};
try {
  const js = require(path.resolve(process.cwd(), "node_modules/@eslint/js"));
  jsRecommended = js.configs?.recommended || {};
} catch {
  try {
    const js = require("@eslint/js");
    jsRecommended = js.configs?.recommended || {};
  } catch {
    // Fallback if @eslint/js isn't hoisted
  }
}

export default [
  jsRecommended,
  {
    rules: {
      "no-unused-vars": "warn",
      "no-undef": "off"
    }
  }
];
