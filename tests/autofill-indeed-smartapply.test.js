import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(join(root, "content/autofill.js"), "utf8");
const m = /\/\/ @pure-begin indeed-smartapply[^\n]*\n([\s\S]*?)\/\/ @pure-end indeed-smartapply/.exec(src);
assert.ok(m, "indeed-smartapply block not found in content/autofill.js");
const sandbox = { URL };
vm.runInNewContext(
  `${m[1]}\nthis.isIndeedViewJobUrl = isIndeedViewJobUrl;\nthis.pickIndeedSmartApplyHref = pickIndeedSmartApplyHref;`,
  sandbox
);
const { isIndeedViewJobUrl, pickIndeedSmartApplyHref } = sandbox;

test("Indeed viewjob pages are recognised, smartapply and search are not", () => {
  assert.equal(isIndeedViewJobUrl("https://www.indeed.com/viewjob?jk=abc123"), true);
  assert.equal(isIndeedViewJobUrl("https://www.indeed.com/m/viewjob?jk=abc123"), true);
  assert.equal(isIndeedViewJobUrl("https://ca.indeed.com/viewjob?jk=abc123&from=serp"), true);
  assert.equal(isIndeedViewJobUrl("https://smartapply.indeed.com/beta/indeedapply/form/resume"), false);
  assert.equal(isIndeedViewJobUrl("https://www.indeed.com/jobs?q=salesforce&vjk=abc"), false);
  assert.equal(isIndeedViewJobUrl("https://www.notindeed.com/viewjob?jk=1"), false);
  assert.equal(isIndeedViewJobUrl(""), false);
});

test("pickIndeedSmartApplyHref returns the hosted smartapply link only", () => {
  const hosted =
    "https://smartapply.indeed.com/beta/indeedapply/form/profile-location?jk=abc123&from=viewjob";
  assert.equal(
    pickIndeedSmartApplyHref(["https://www.indeed.com/cmp/acme", hosted]),
    new URL(hosted).toString()
  );
  assert.equal(pickIndeedSmartApplyHref(["https://acme.wd5.myworkdayjobs.com/job/1"]), "");
  assert.equal(pickIndeedSmartApplyHref(["http://smartapply.indeed.com/x"]), "");
  assert.equal(pickIndeedSmartApplyHref(["https://smartapply.indeed.com.evil.io/x"]), "");
  assert.equal(pickIndeedSmartApplyHref(["not a url", ""]), "");
  assert.equal(pickIndeedSmartApplyHref(undefined), "");
});
