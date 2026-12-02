import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeCompanyName,
  titlesMatch,
  isSameJobByCompanyTitle,
  findAppliedSameJob
} from "../job-dedupe.js";

test("company names ignore legal suffixes and punctuation", () => {
  assert.equal(normalizeCompanyName("FormativGroup, LLC."), normalizeCompanyName("FormativGroup"));
  assert.equal(normalizeCompanyName("Xoriant Corporation"), normalizeCompanyName("Xoriant"));
});

test("FormativGroup: short title is the start of the long one (rows 75 vs 132)", () => {
  assert.equal(
    titlesMatch("Senior Salesforce Certified Developer", "Senior Salesforce Certified Developer - Government Cloud"),
    true
  );
  assert.equal(
    titlesMatch("Senior Salesforce Certified Developer – Government Cloud", "Senior Salesforce Certified Developer - Government Cloud"),
    true
  );
});

test("short or different titles do not match", () => {
  assert.equal(titlesMatch("Senior Salesforce Developer", "Senior Salesforce Developer - Marketing Cloud"), false);
  assert.equal(titlesMatch("Salesforce Business Analyst", "Salesforce Product Owner/Strategist"), false);
  assert.equal(titlesMatch("", "Anything"), false);
});

test("different companies with the same title are different jobs", () => {
  assert.equal(
    isSameJobByCompanyTitle(
      { company: "FormativGroup", title: "Senior Salesforce Certified Developer" },
      { company: "NeuraFlash", title: "Senior Salesforce Certified Developer" }
    ),
    false
  );
});

test("findAppliedSameJob only matches applied rows and skips the row itself", () => {
  const queue = [
    { csvRow: 75, applied: true, company: "FormativGroup", title: "Senior Salesforce Certified Developer - Government Cloud" },
    { csvRow: 132, applied: false, company: "FormativGroup", title: "Senior Salesforce Certified Developer" },
    { csvRow: 99, applied: false, company: "FormativGroup", title: "Senior Salesforce Solution Architect – Presales" }
  ];
  const hit = findAppliedSameJob(queue[1], queue, { excludeCsvRow: 132 });
  assert.equal(hit?.csvRow, 75);
  assert.equal(findAppliedSameJob(queue[2], queue, { excludeCsvRow: 99 }), null);
  assert.equal(findAppliedSameJob(queue[0], queue, { excludeCsvRow: 75 }), null);
});

import { extractRequisitionIds, isSameEmployer, findCoveringJob } from "../job-dedupe.js";

test("requisition ids from Workday links and JD text", () => {
  assert.deepEqual(
    extractRequisitionIds({
      jdLink: "https://myhrabc.wd5.myworkdayjobs.com/Global/job/Remote-Pennsylvania/Salesforce-Business-Analyst_R2618936?source=jobgether"
    }),
    ["R2618936"]
  );
  assert.deepEqual(
    extractRequisitionIds({ jdLink: "https://veradigm.wd12.myworkdayjobs.com/VR/job/Remote---US/Expert-Business-Analyst--Salesforce_JR11186" }),
    ["JR11186"]
  );
  assert.deepEqual(extractRequisitionIds({ jdText: "Req ID: 398253 · Plano, TX" }), ["398253"]);
  assert.deepEqual(extractRequisitionIds({ jdText: "job requisition id JR11186" }), ["JR11186"]);
  // Short numbers (years, zips) are not requisitions.
  assert.deepEqual(extractRequisitionIds({ jdText: "Req 2026 hiring plan" }), []);
});

test("same employer: equal names, or the old/parent name appears in the other JD", () => {
  assert.equal(isSameEmployer({ company: "Veradigm" }, { company: "Veradigm, Inc." }), true);
  assert.equal(
    isSameEmployer({ company: "Allscripts", jdText: "Veradigm is a healthcare technology company…" }, { company: "Veradigm" }),
    true
  );
  assert.equal(isSameEmployer({ company: "Allscripts", jdText: "Healthcare IT." }, { company: "Veradigm" }), false);
});

test("findCoveringJob: Allscripts row 96 is covered by applied Veradigm row 44 (same title)", () => {
  const queue = [
    { csvRow: 44, company: "Veradigm", title: "Expert Business Analyst, Salesforce", applied: true, status: "done" },
    { csvRow: 96, company: "Allscripts", title: "Expert Business Analyst, Salesforce", status: "pending" }
  ];
  const job = { ...queue[1], jdText: "At Veradigm, we believe…" };
  const hit = findCoveringJob(job, queue, { excludeCsvRow: 96 });
  assert.equal(hit?.row?.csvRow, 44);
  assert.match(hit.reason, /applied row 44/);
});

test("findCoveringJob: same requisition id at the same employer", () => {
  const queue = [
    {
      csvRow: 92,
      company: "AmerisourceBergen",
      title: "Salesforce Business Analyst",
      applied: true,
      jdLink: "https://myhrabc.wd5.myworkdayjobs.com/Global/job/X/Salesforce-Business-Analyst_R2618936"
    }
  ];
  const job = {
    csvRow: 300,
    company: "Cencora",
    title: "Business Analyst - Salesforce (USPAH)",
    jdText: "AmerisourceBergen is now Cencora. job requisition id R2618936"
  };
  const hit = findCoveringJob(job, queue, { excludeCsvRow: 300 });
  assert.match(hit?.reason || "", /requisition R2618936/);
});

test("findCoveringJob: built rows only count when includeBuilt (pre-generate)", () => {
  const queue = [{ csvRow: 47, company: "EverCommerce", title: "EverHealth - Sr Salesforce Administrator / Architect (Remote, US)", status: "done" }];
  const job = { csvRow: 218, company: "EverCommerce", title: "EverHealth - Sr Salesforce Administrator / Architect (Remote, US)" };
  assert.equal(findCoveringJob(job, queue, { excludeCsvRow: 218 }), null);
  assert.equal(findCoveringJob(job, queue, { excludeCsvRow: 218, includeBuilt: true })?.row?.csvRow, 47);
});

/* Applied-company history (2026-12-01): a fresh Load from sheet dropped Applied rows that were no
 * longer on the capture sheet (queue applied count 56 → 52), so these employers came back as new
 * pending rows and the same-company skip did not know them. */
import { companyHistoryKey, addAppliedCompanies, findAppliedCompanyInHistory } from "../job-dedupe.js";

const PAST_APPLIED = [
  { company: "TechniPros, LLC", link: "dice.com/job-detail/technipros-1" },
  { company: "Saltbox Mgmt", link: "saltbox.com/jobs/1" },
  { company: "Peraton", link: "careers.peraton.com/jobs/1" },
  { company: "DaVita", link: "careers.davita.com/job/123" },
  { company: "Veeam", link: "careers.veeam.com/vacancies/1" },
  { company: "Codeforce 360", link: "dice.com/job-detail/codeforce-1" },
  { company: "Growth Acceleration Partners", link: "jobs.lever.co/wearegap/1" },
  { company: "Gaggle Net, Inc.", link: "gaggle.bamboohr.com/careers/1" }
];

test("applied history: employers of past runs are found again after a fresh sheet load", () => {
  const { map, added } = addAppliedCompanies({}, PAST_APPLIED, { at: "2026-12-01T12:00:00Z", src: "sheet" });
  assert.equal(added, 8);
  for (const company of [
    "TechniPros",
    "technipros llc",
    "Saltbox Management",
    "Saltbox Mgmt.",
    "PERATON",
    "Peraton Inc.",
    "DaVita, Inc.",
    "Veeam",
    "Codeforce 360",
    "CodeForce 360 LLC",
    "Growth Acceleration Partners",
    "Growth Acceleration Partners, LLC"
  ]) {
    const hit = findAppliedCompanyInHistory({ csvRow: 300, company, title: "Salesforce Developer" }, map);
    assert.ok(hit, `${company} should match the applied history`);
    assert.match(hit.reason, /^already applied .+ \(applied history, other title\)$/);
  }
  assert.equal(
    findAppliedCompanyInHistory({ company: "TechniPros" }, map).reason,
    "already applied TechniPros, LLC (applied history, other title)"
  );
  assert.equal(map.technipros.src, "sheet");
  assert.equal(map.technipros.at, "2026-12-01T12:00:00Z");
});

test("applied history: Gaggle matches Gaggle Net, Inc. (trailing domain word), both ways", () => {
  assert.equal(companyHistoryKey("Gaggle Net, Inc."), "gaggle");
  assert.equal(companyHistoryKey("Gaggle.Net"), "gaggle");
  assert.equal(companyHistoryKey("Gaggle"), "gaggle");
  const { map } = addAppliedCompanies({}, PAST_APPLIED);
  assert.ok(findAppliedCompanyInHistory({ company: "Gaggle" }, map));
  const other = addAppliedCompanies({}, ["Gaggle"]).map;
  assert.ok(findAppliedCompanyInHistory({ company: "Gaggle Net, Inc." }, other));
  // Short names keep the word: "Blue Net" is not "Blue", "Box.com" is not "Box".
  assert.equal(companyHistoryKey("Blue Net"), "blue net");
  assert.equal(companyHistoryKey("Box.com"), "box com");
});

test("applied history: a different company with a similar name never matches", () => {
  const { map } = addAppliedCompanies({}, [
    ...PAST_APPLIED,
    "Delta",
    "Sky Solutions",
    "Blue",
    "Acme Health",
    "Peak Technologies"
  ]);
  for (const company of [
    "Delta Dental",
    "Delta Air Lines",
    "Sky Systems",
    "Blue Net",
    "Blue Cross",
    "Veeam Software",
    "Peraton Labs",
    "DaVita Kidney Care",
    "Codeforce",
    "Codeforce 365",
    "Growth Partners",
    "Saltbox",
    "TechniPro",
    "Techni Pros Staffing",
    "Acme",
    "Peak"
  ]) {
    assert.equal(
      findAppliedCompanyInHistory({ company, title: "Salesforce Developer" }, map),
      null,
      `${company} must not match`
    );
  }
});

test("applied history: placeholder employers are never stored or matched", () => {
  const { map, added } = addAppliedCompanies({}, ["Company", "", "Confidential", "The Company", "Co.", null, { company: "Client" }]);
  assert.equal(added, 0);
  assert.deepEqual(map, {});
  assert.equal(companyHistoryKey("Company"), "");
  assert.equal(companyHistoryKey("The Company"), "");
  const real = addAppliedCompanies({}, ["Peraton"]).map;
  assert.equal(findAppliedCompanyInHistory({ company: "Company" }, real), null);
  assert.equal(findAppliedCompanyInHistory({ company: "" }, real), null);
  assert.equal(findAppliedCompanyInHistory({ company: "Peraton" }, null), null);
  assert.equal(findAppliedCompanyInHistory({ company: "Peraton" }, {}), null);
  // Object keys of the map prototype are not employers.
  assert.equal(findAppliedCompanyInHistory({ company: "Constructor" }, real), null);
});

test("applied history: case, punctuation, legal suffixes and a leading The do not matter", () => {
  assert.equal(companyHistoryKey("ACME, Inc."), "acme");
  assert.equal(companyHistoryKey("Acme Corp"), "acme");
  assert.equal(companyHistoryKey("acme GmbH"), "acme");
  assert.equal(companyHistoryKey("Acme Ltd."), "acme");
  assert.equal(companyHistoryKey("Acme L.L.C."), "acme");
  assert.equal(companyHistoryKey("The Hartford"), "hartford");
  assert.equal(companyHistoryKey("Johnson & Johnson"), companyHistoryKey("Johnson and Johnson"));
  assert.equal(companyHistoryKey("Northwind Intl Svcs"), "northwind international services");
});

test("applied history: first entry wins, the input map is not changed, the row's own link is exempt", () => {
  const first = addAppliedCompanies({}, [{ company: "Veeam", link: "careers.veeam.com/vacancies/1" }], { at: "t1", src: "mark" });
  const second = addAppliedCompanies(first.map, [{ companyName: "VEEAM Inc.", link: "other.link/2" }, "Peraton"], {
    at: "t2",
    src: "queue"
  });
  assert.equal(second.added, 1);
  assert.deepEqual(second.map.veeam, { name: "Veeam", at: "t1", src: "mark", link: "careers.veeam.com/vacancies/1" });
  assert.equal(second.map.peraton.src, "queue");
  assert.equal(first.map.peraton, undefined);
  // The recorded application is this very row (its Applied mark was undone) → not "another title".
  const job = { company: "Veeam", title: "Salesforce Developer" };
  assert.equal(findAppliedCompanyInHistory(job, second.map, { linkKey: "careers.veeam.com/vacancies/1" }), null);
  assert.ok(findAppliedCompanyInHistory(job, second.map, { linkKey: "careers.veeam.com/vacancies/9" }));
  assert.ok(findAppliedCompanyInHistory(job, second.map));
});
