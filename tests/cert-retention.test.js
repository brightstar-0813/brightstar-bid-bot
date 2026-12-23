import test from "node:test";
import assert from "node:assert/strict";

import {
  applyCertificationsForOutput,
  certificationsForOutput,
  certificationsFromSourceText,
  countCertifications,
  extractMasterCertifications,
  mergeMissingCertifications
} from "../resume-text.js";
import { enforceMasterCertifications } from "../ai-answers.js";
import { resumeJsonToHtml } from "../templates/index.js";
import { masterOf, needPeople } from "./helpers/local-people.js";

const NEDUT_DISU_MASTER = masterOf("nedut-disu");
const LEZURA_KUBODUF_SF_MASTER = masterOf("lezura-kuboduf");
const LEZURA_KUBODUF_DE_MASTER = masterOf("lezura-kuboduf-de");

const SOURCE = `Nuliluz Rumesi Vepuko Gonu
Senior Salesforce Developer

Certifications
- AWS Data Analytics Specialty — Amazon Web Services (AWS)
- SnowPro Core Certification — Snowflake
- AWS Big Data Specialty — Amazon Web Services (AWS)
- AWS Cloud Practitioner — Amazon Web Services (AWS)
- Datorama Certified Consultant — Datorama, a Salesforce company
- Data Science Foundations: Fundamentals — Lynda.com
- Domo Certified Consultant — Domo
`;

test("certificationsFromSourceText reads every line under the Certifications heading", () => {
  const certs = certificationsFromSourceText(SOURCE);
  assert.equal(certs.length, 7);
  assert.match(certs[4], /^Datorama Certified Consultant/);
  assert.match(certs[6], /^Domo Certified Consultant/);
});

test("certificationsFromSourceText is empty without a certifications section", () => {
  assert.deepEqual(certificationsFromSourceText("Jane Doe\nSummary\nBuilds things."), []);
  assert.deepEqual(certificationsFromSourceText(""), []);
});

test("a draft that kept only two certifications gets the other five back", () => {
  const sourceCerts = certificationsFromSourceText(SOURCE);
  const draft = {
    name: "Nuliluz Rumesi Vepuko Gonu",
    certifications: ["Datorama Certified Consultant", "Domo Certified Consultant"]
  };
  const merged = mergeMissingCertifications(draft, sourceCerts);
  assert.equal(merged.data.certifications.length, 7);
  assert.equal(merged.added.length, 5);
  // The two the model kept are not duplicated.
  assert.equal(
    merged.data.certifications.filter((c) => /Datorama Certified Consultant/.test(c)).length,
    1
  );
  assert.ok(merged.data.certifications.some((c) => /Amazon Web Services/.test(c)));
});

test("nothing is added when the draft already has every source certification", () => {
  const sourceCerts = certificationsFromSourceText(SOURCE);
  const draft = { certifications: [...sourceCerts] };
  const merged = mergeMissingCertifications(draft, sourceCerts);
  assert.deepEqual(merged.added, []);
  assert.equal(merged.data, draft);
});

test("name matching: a shortened label does not hide a different certification", () => {
  const merged = mergeMissingCertifications(
    { certifications: ["AWS"] },
    ["AWS Certified Cloud Practitioner — Amazon Web Services (AWS)"]
  );
  assert.equal(merged.added.length, 1);
  assert.equal(merged.data.certifications.length, 2);
});

test("object-shaped certifications from the model are matched by name", () => {
  const merged = mergeMissingCertifications(
    { certifications: [{ name: "Domo Certified Consultant" }] },
    ["Domo Certified Consultant — Domo", "SnowPro Core Certification — Snowflake"]
  );
  assert.equal(merged.added.length, 1);
  assert.equal(merged.added[0], "SnowPro Core Certification — Snowflake");
});

test("a draft without a certifications field receives the source list", () => {
  const merged = mergeMissingCertifications({ name: "X" }, ["SnowPro Core Certification — Snowflake"]);
  assert.deepEqual(merged.data.certifications, ["SnowPro Core Certification — Snowflake"]);
});

test("None. masters never yield a literal None certification", () => {
  const extracted = extractMasterCertifications("Name\nCERTIFICATIONS\nNone.\n");
  assert.equal(extracted.hasSection, true);
  assert.equal(extracted.explicitEmpty, true);
  assert.deepEqual(extracted.certifications, []);
  assert.deepEqual(certificationsFromSourceText("Name\nCERTIFICATIONS\nNone.\n"), []);
});

test("Disavu-style disclaimer is not glued onto the SCA bullet", () => {
  const master = `Disavu
CERTIFICATIONS
- Salesforce Certified Administrator (SCA)
No developer-track, architect-track, or consultant-track Salesforce certification.
`;
  const certs = certificationsFromSourceText(master);
  assert.deepEqual(certs, ["Salesforce Certified Administrator (SCA)"]);
});

test("Platform Developer I does not suppress Platform Developer II", () => {
  const merged = mergeMissingCertifications(
    { certifications: ["Salesforce Certified Platform Developer I"] },
    [
      "Salesforce Certified Platform Developer I",
      "Salesforce Certified Platform Developer II"
    ]
  );
  assert.equal(merged.added.length, 1);
  assert.match(merged.added[0], /Developer II/);
});

test("built-in Lezura SF master locks six Salesforce credentials", needPeople("lezura-kuboduf"), () => {
  const out = enforceMasterCertifications(
    { name: "Lezura", certifications: ["Made Up"] },
    LEZURA_KUBODUF_SF_MASTER
  );
  assert.equal(out.certifications.length, 6);
  assert.ok(out.certifications.every((c) => /Salesforce Certified/i.test(c)));
});

test("built-in Lezura DE master clears invented certs (explicit None)", needPeople("lezura-kuboduf-de"), () => {
  const out = enforceMasterCertifications(
    { name: "Lezura", certifications: ["AWS Solutions Architect"] },
    LEZURA_KUBODUF_DE_MASTER
  );
  assert.deepEqual(out.certifications, []);
});

test("built-in Nedut master keeps every DE credential including Teaching Certificate", needPeople("nedut-disu"), () => {
  const certs = certificationsFromSourceText(NEDUT_DISU_MASTER);
  assert.ok(certs.length >= 7);
  assert.ok(certs.some((c) => /SnowPro/i.test(c)));
  assert.ok(certs.some((c) => /Teaching Certificate/i.test(c)));
  const locked = enforceMasterCertifications({ certifications: ["Domo Certified Consultant"] }, NEDUT_DISU_MASTER);
  assert.equal(locked.certifications.length, certs.length);
});

const TRUNCATED_CERTS = ["Datorama Certified Consultant", "Domo Certified Consultant"];

const PASTE_ISSUER_LINES = [
  "Amazon Web Services Data Analytics Specialty – Amazon Web Services (AWS)",
  "SnowPro Core Certification – Snowflake",
  "Amazon Web Services Big Data Specialty – Amazon Web Services (AWS)",
  "Amazon Web Services Cloud Practitioner – Amazon Web Services (AWS)",
  "Datorama Certified Consultant – Datorama, a Salesforce Company",
  "Data Science Foundations: Fundamentals – Lynda.com",
  "Domo Certified Consultant – Domo",
  "Teaching Certificate – Beth Jacob of Jerusalem Teachers Seminary"
];

test("print lock restores every Nedut certification the model dropped", needPeople("nedut-disu"), () => {
  const out = certificationsForOutput(
    { name: "Nedut Disu", certifications: TRUNCATED_CERTS },
    { masterText: NEDUT_DISU_MASTER }
  );
  assert.equal(out.certifications.length, 8);
  assert.match(out.certifications[0], /Amazon Web Services Data Analytics Specialty/);
  const html = resumeJsonToHtml(out, "ats-modern");
  assert.match(html, /SnowPro/);
  assert.match(html, /Teaching Certificate/);
  assert.match(html, /Lynda\.com/);
});

test("preserveCertifications keeps pasted issuer lines instead of the master list", needPeople("nedut-disu"), () => {
  const pasted = { name: "Nedut Disu", certifications: PASTE_ISSUER_LINES };
  const out = certificationsForOutput(pasted, {
    masterText: NEDUT_DISU_MASTER,
    preserveCertifications: true
  });
  assert.equal(out, pasted);
  assert.deepEqual(out.certifications, PASTE_ISSUER_LINES);
  const html = resumeJsonToHtml(out, "ats-modern");
  assert.match(html, /Amazon Web Services \(AWS\)/);
  assert.match(html, /Datorama, a Salesforce Company/);
  assert.doesNotMatch(html, /SnowPro Core Certification \(Snowflake\)/);
});

test("applyCertificationsForOutput notes a lock from a truncated model list", needPeople("nedut-disu"), () => {
  const result = applyCertificationsForOutput(
    { name: "Nedut Disu", certifications: TRUNCATED_CERTS },
    { masterText: NEDUT_DISU_MASTER }
  );
  assert.equal(countCertifications(result.data), 8);
  assert.equal(result.before, 2);
  assert.equal(result.after, 8);
  assert.equal(result.masterCount, 8);
  assert.match(result.note, /locked 8 certifications from master/);
});

test("applyCertificationsForOutput preserve note keeps the preview count", needPeople("nedut-disu"), () => {
  const result = applyCertificationsForOutput(
    { name: "Nedut Disu", certifications: PASTE_ISSUER_LINES },
    { masterText: NEDUT_DISU_MASTER, preserveCertifications: true }
  );
  assert.equal(result.after, 8);
  assert.match(result.note, /kept from preview/);
  assert.deepEqual(result.data.certifications, PASTE_ISSUER_LINES);
});
