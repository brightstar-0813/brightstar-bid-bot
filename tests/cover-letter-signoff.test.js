import test from "node:test";
import assert from "node:assert/strict";
import { dropTrailingSignoff } from "../cover-letter-harvest.js";

const body = [
  "I am excited to apply for the Salesforce Architect role at Monks, where I can lead cross-cloud design.",
  "I would welcome the opportunity to discuss how my experience could contribute to the CRM practice.",
  "Thank you for your time and consideration."
];

test("drops 'Sincerely, <name>' and the ChatGPT suggestion chips after it (#119)", () => {
  const paras = [...body, "Sincerely, Zuzog Labapek", "Tailor my opening to Monks Add a concrete architecture outcome"];
  assert.deepEqual(dropTrailingSignoff(paras, "Zuzog Labapek"), body);
});

test("drops a bare closing line", () => {
  assert.deepEqual(dropTrailingSignoff([...body, "Best regards,"], "Zuzog Labapek"), body);
});

test("keeps a closing sentence that is part of the body", () => {
  assert.deepEqual(dropTrailingSignoff(body, "Zuzog Labapek"), body);
});

test("keeps 'Sincerely' followed by something that is not the name", () => {
  const paras = [...body, "Sincerely hope to hear from you about next steps soon"];
  assert.deepEqual(dropTrailingSignoff(paras, "Zuzog Labapek"), paras);
});

test("first-name-only signature", () => {
  assert.deepEqual(dropTrailingSignoff([...body, "Regards, Zuzog"], "Zuzog Labapek"), body);
});
