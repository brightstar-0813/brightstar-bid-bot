import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(join(root, "content/autofill.js"), "utf8");
const m = /\/\/ @pure-begin address-suggestion[^\n]*\n([\s\S]*?)\/\/ @pure-end address-suggestion/.exec(src);
assert.ok(m, "address-suggestion block not found in content/autofill.js");
const sb = {};
vm.runInNewContext(`${m[1]}\nthis.match = addressSuggestionMatches; this.tokens = addressSuggestionTokens;`, sb);

test("suggestion rows that start with the street match", () => {
  assert.deepEqual([...sb.tokens("123 Main St")], ["123", "main"]);
  assert.equal(sb.match("123 Main St, Springfield, IL, USA", "123 Main St"), true);
  assert.equal(sb.match("123 Main Street Springfield IL 62701-1234", "123 Main St"), true);
});

test("other streets do not match", () => {
  assert.equal(sb.match("1234 Main St, Springfield", "123 Main St"), false);
  assert.equal(sb.match("123 Oak Ave, Springfield", "123 Main St"), false);
  assert.equal(sb.match("anything", ""), false);
});
