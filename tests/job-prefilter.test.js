import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeUsState,
  detectRequiredResidencyStates,
  detectRelocationRequired,
  detectNonUsListing,
  detectNonUsPayOrLocation,
  detectHybridOrOnsite,
  hybridOnsiteVerdict,
  detectClosedListing,
  parseYesNo,
  prefilterJob
} from "../job-prefilter.js";

const MI = { candidateState: "Michigan", willingToRelocate: null };

test("state names and codes normalize to the code", () => {
  assert.equal(normalizeUsState("Michigan"), "MI");
  assert.equal(normalizeUsState("VA"), "VA");
  assert.equal(normalizeUsState("west virginia"), "WV");
  assert.equal(normalizeUsState("Calabarzon"), "");
});

test("residency: requirement wording names the state (Lewis queue rows 52, 79, 87, 108, 109)", () => {
  assert.deepEqual(
    detectRequiredResidencyStates({ title: "Sr. Salesforce Developer | Applicant Must Be Current WI Resident | No C2C" }),
    ["WI"]
  );
  assert.deepEqual(
    detectRequiredResidencyStates({ jdText: "100% remote. Candidates must be WI residents or willing to relocate to WI." }),
    ["WI"]
  );
  assert.deepEqual(
    detectRequiredResidencyStates({ jdText: "Candidate has to be a WI resident or relocate to WI before joining the position." }),
    ["WI"]
  );
  assert.deepEqual(
    detectRequiredResidencyStates({ title: "Senior Salesforce Developer - REMOTE (WI Resident/MUST Relocate to WI)" }),
    ["WI"]
  );
  assert.deepEqual(
    detectRequiredResidencyStates({ jdText: "In-person interview required; must live in Wisconsin or be willing to relocate." }),
    ["WI"]
  );
  assert.deepEqual(detectRequiredResidencyStates({ jdText: "Open to Texas residents only." }), ["TX"]);
});

test("residency: privacy / salary boilerplate is not a requirement", () => {
  for (const jdText of [
    "California residents should read our California privacy notice.",
    "If you are a California resident, live in or plan to work from Los Angeles County…",
    "Brightspeed’s Privacy Notice for California Residents",
    "The salary range for this role is currently for residents of the United States only.",
    "Remote within the US; residents in most states welcome."
  ]) {
    assert.deepEqual(detectRequiredResidencyStates({ jdText }), [], jdText);
  }
});

test("residency: lowercase words never read as state codes", () => {
  assert.deepEqual(
    detectRequiredResidencyStates({ jdText: "Applicants must be in or near the office; residents or visitors welcome." }),
    []
  );
});

test("relocation: required vs assistance / optional", () => {
  assert.equal(detectRelocationRequired({ title: "Developer (WI Resident/MUST Relocate to WI)" }), true);
  assert.equal(detectRelocationRequired({ jdText: "Relocation is required to Austin, TX." }), true);
  assert.equal(detectRelocationRequired({ jdText: "Candidate has to relocate to WI before joining the position." }), true);
  assert.equal(detectRelocationRequired({ jdText: "This position is not eligible for relocation assistance." }), false);
  assert.equal(detectRelocationRequired({ jdText: "Relocation Not Allowed" }), false);
  assert.equal(
    detectRelocationRequired({
      jdText: "The selected candidate must be currently located in, or willing to relocate to, one of the states supported by Tripoint."
    }),
    false
  );
});

test("non-US: title markers, Jobgether Remote-from lists, Arbeitnow country footer", () => {
  assert.match(detectNonUsListing({ title: "Salesforce Consultant / Trainer (m/f/d) – Core Cloud" }), /m\/f\/d/);
  assert.match(detectNonUsListing({ title: "Senior CRM Analyst (all genders)" }), /all genders/);
  assert.match(detectNonUsListing({ jdText: "Location: 100% Remote from LATAM\nAbout us" }), /LATAM/);
  assert.match(detectNonUsListing({ jdText: "Find more English Speaking Jobs in Germany on Arbeitnow" }), /Germany/);
});

test("non-US: US-inclusive or global wording stays in", () => {
  for (const jdText of [
    "Location: Remote from US, LATAM, or India",
    "Remote from: United States, Canada",
    "Location: Remote (US or Canada)",
    "remote from Wisconsin. In-person interview required",
    "Our teams are distributed globally, with teams in the U.S., Canada, the U.K.",
    "Remote from anywhere"
  ]) {
    assert.equal(detectNonUsListing({ jdText }), "", jdText);
  }
});

test("closed listing text", () => {
  assert.match(detectClosedListing({ jdText: "We are no longer accepting applications for this role." }), /closed/);
  assert.match(detectClosedListing({ jdText: "This job has expired." }), /closed/);
  assert.equal(detectClosedListing({ jdText: "Applications reviewed on a rolling basis." }), "");
});

test("yes/no answers", () => {
  assert.equal(parseYesNo("Yes"), true);
  assert.equal(parseYesNo("No"), false);
  assert.equal(parseYesNo(""), null);
});

test("prefilterJob: WI-only row skipped for a Michigan candidate, kept for a Wisconsin one", () => {
  const job = { title: "Salesforce developer", jdText: "Candidates must be WI residents or willing to relocate to WI." };
  const mi = prefilterJob(job, MI);
  assert.equal(mi.skip, true);
  assert.equal(mi.code, "state_residency");
  assert.match(mi.reason, /WI.*MI/);
  assert.equal(prefilterJob(job, { candidateState: "Wisconsin" }).skip, false);
});

test("prefilterJob: relocation required only when the candidate is not willing", () => {
  const job = { title: "Architect", jdText: "Relocation is required to Austin, TX." };
  assert.equal(prefilterJob(job, MI).code, "relocation_required");
  assert.equal(prefilterJob(job, { candidateState: "MI", willingToRelocate: true }).skip, false);
});

test("prefilterJob: ordinary US remote row is kept", () => {
  const res = prefilterJob(
    {
      title: "Senior Salesforce Engineer",
      jdText: "Remote, United States. Authorized to work in the United States or Canada. California residents should read our notice."
    },
    MI
  );
  assert.deepEqual(res, { skip: false, code: "", reason: "" });
});

test("closed listing: JazzHR job put on hold", () => {
  assert.match(
    detectClosedListing({ jdText: "Hiring for this position has been put on hold at this time." }),
    /^closed listing \("Hiring for this position has been put on hold"\)$/
  );
  assert.equal(detectClosedListing({ jdText: "We put our customers first and hold a high bar." }), "");
});

// ---- Non-US by pay currency / "Pan India" / "<Country> only" (2026-12-01 queue rows) ----

const SF = "Salesforce Developer";

test("non-US: Pan India location, pay only in a non-USD currency, '<Country> only'", () => {
  for (const [title, jdText] of [
    [SF, "Location - Pan India\nExperience: 5+ years"],
    [`${SF} - Pan India`, "Build Apex."],
    [SF, "Pan India (Remote)\nBuild Apex."],
    [SF, "Compensation: 18-25 LPA\nNotice period: 30 days"],
    [
      "Desarrollador Salesforce",
      "Buscamos un desarrollador Salesforce con experiencia en Apex.\nSalario: 30.000 - 40.000 € brutos anuales\nTeletrabajo 100%"
    ],
    [
      "Salesforce Marketing Consultant (Data 360)",
      "Salario acorde a tu experiencia aportada (hasta 42.000 euros brutos anuales).\nModalidad de trabajo: Full Remote en España (con visita puntual 1 vez al mes a la oficina de Barcelona)."
    ],
    [SF, "Salary: €60,000 - €70,000 per year\nRemote within Europe"],
    [SF, "Salary range: £55,000 to £65,000"],
    [SF, "Compensation: CAD $90,000 - $110,000"],
    [
      "Salesforce Technical Consultant",
      "Compensation range: $3,000 AUD - $4,000 AUD / Monthly\nWe help Australian companies hire top remote talent in the Philippines."
    ],
    [SF, "CTC: INR 2500000 per annum"],
    [SF, "India only\nBuild Apex."],
    [SF, "Location requirements: Canada only"],
    [SF, "Remote (Germany only)\nBuild Apex."]
  ]) {
    assert.match(detectNonUsPayOrLocation({ title, jdText }), /^non-US posting \(/, `${title} | ${jdText}`);
  }
});

test("non-US pay / location: reason names the evidence", () => {
  assert.equal(detectNonUsPayOrLocation({ title: SF, jdText: "Location - Pan India" }), 'non-US posting ("Location - Pan India")');
  assert.equal(detectNonUsPayOrLocation({ title: SF, jdText: "India only\nBuild Apex." }), "non-US posting (India only)");
  assert.match(detectNonUsPayOrLocation({ title: SF, jdText: "Salary: €60,000 per year" }), /pay in €, no USD figure: "€60,000"/);
});

test("non-US pay / location: US postings, USD figures and non-pay wording stay in", () => {
  for (const jdText of [
    "Remote (US)\nSalary: $120,000 - $150,000 per year",
    "Salary: $120,000 - $150,000",
    "Salary: €60,000 - €70,000 (EU) or $90,000 - $110,000 (US)",
    "We raised €50M in Series B. Remote.",
    "United States only\nBuild Apex.",
    "Location: United States, Canada, India",
    "Location: US, Canada only",
    "Benefits: RRSP matching (Canada only), 401k match",
    "Experience with pan-India rollouts is a plus. Location: Remote, United States",
    "You will manage 3 CAD tools and Apex.",
    "Our offices are in the US and Europe. Salary: €60,000",
    "Customers pay in EUR and GBP across markets.",
    ""
  ]) {
    assert.equal(detectNonUsPayOrLocation({ title: SF, jdText }), "", jdText);
  }
});

test("prefilterJob: Pan India row is non_us; a remote US posting with a USD salary is kept", () => {
  assert.deepEqual(prefilterJob({ title: SF, jdText: "Location - Pan India\nExperience: 5+ years" }, MI), {
    skip: true,
    code: "non_us",
    reason: 'non-US posting ("Location - Pan India")'
  });
  assert.deepEqual(
    prefilterJob({ title: `${SF} (Remote)`, jdText: "Remote (US)\nSalary: $120,000 - $150,000 per year\nHybrid cloud a plus." }, MI),
    { skip: false, code: "", reason: "" }
  );
});

// ---- Hybrid / on-site (opt-in remote-only rule) ----

test("hybrid / on-site: workplace label, office days per week, role wording, title tag, city list", () => {
  for (const [title, jdText] of [
    [SF, "Location Type: Hybrid\nWe build things."],
    [SF, "Workplace type: On-site\nAustin, TX"],
    [SF, "Work model - Hybrid (3 days in office)"],
    ["Hybrid role Salesforce Technical Architect - NJ", "Work Mode: Hybrid\nDuration: 12 months"],
    [SF, "You will be in the office 3 days per week."],
    [SF, "We ask for 3 days per week in the office."],
    [SF, "Expect 2-3 days a week in our Austin office."],
    [SF, "Schedule: on-site 3 days per week."],
    ["Lead Salesforce Software Engineer", "The team works onsite 5 days per week in Providence."],
    [SF, "This role is hybrid."],
    [SF, "This is a hybrid role based in Indianapolis."],
    [SF, "This is a hybrid position, a mix of in-office and remote work."],
    [SF, "The position is 100% on-site."],
    [SF, "This role is currently remote but will become hybrid once our Austin, TX office opens in 2027."],
    [SF, "The team is remote today and is expected to transition to a hybrid schedule in Austin, TX."],
    [SF, "Candidates must work on-site in Austin, TX."],
    [SF, "You must work on site in Columbus, OH five days a week."],
    [SF, "You must be able to commute to our Dallas office."],
    [SF, "Employees are required to be in the office Tuesday through Thursday."],
    [SF, "Please note this is not a remote position."],
    [
      "Specialized Engineer - Senior (Salesforce)",
      "Location: Arlington, Texas (Hybrid: 3 Days Onsite / 2 Days Remote)\nThe platform operates in a hybrid multi-cloud environment.\nWork Location & Hybrid Policy: Must be able to work onsite in Arlington, Texas a minimum of 3 days per week."
    ],
    [
      "Engineering Manager, Salesforce",
      "This role will be based in our New York office. We are a hybrid environment that combines the energy of being in the office with the flexibility of working from home. We currently require a minimum of three coordinated days in the office per week. As a perk, we also have up to four weeks per year of fully remote work!"
    ],
    [`${SF} (Hybrid)`, "Build Apex and LWC."],
    [`${SF} - Onsite`, "Build Apex and LWC."],
    ["Salesforce Administrator - Hybrid - Maumee, OH", "Administer the org."],
    [SF, "Location: New York, NY (Hybrid)\nBuild Apex."],
    [SF, "Hybrid remote in Austin, TX 78701\nBuild Apex."],
    [SF, "Locations: Austin, TX; Dallas, TX\nBuild Apex and LWC for our sales team."]
  ]) {
    assert.notEqual(detectHybridOrOnsite({ title, jdText }), "", `${title} | ${jdText}`);
  }
});

test("hybrid / on-site: remote postings, 'hybrid cloud', optional or occasional office wording stay in", () => {
  for (const [title, jdText] of [
    [`${SF} (Remote)`, "Build Apex and LWC. Hybrid cloud experience a plus."],
    [SF, "This is a fully remote role. Experience with hybrid cloud (AWS + on-prem) required."],
    [SF, "Remote (US). You will support a hybrid cloud environment."],
    ["Hybrid Cloud Engineer", "Design hybrid cloud deployments. Remote."],
    ["Hybrid Cloud Engineer", "Design hybrid cloud deployments."],
    [SF, "You will help customers move to hybrid cloud."],
    [SF, "Remote. You may be on-site at the client occasionally."],
    [SF, "Remote role. Must be able to work on-site at client location as needed."],
    [SF, "This role is a hybrid of admin and developer duties. Remote."],
    [SF, "This is a hybrid role combining admin and developer work."],
    [SF, "Location: Dallas, TX\nBuild Apex and LWC."],
    [SF, "Workplace type: Hybrid / Remote"],
    [SF, "This role is hybrid or remote depending on your location."],
    [
      "Salesforce Administrator",
      "This position may be performed Remotely within the United States -OR- as a hybrid position with a requirement of 3 full days in our Omaha, Nebraska or San Francisco, CA office."
    ],
    [SF, "Location: Columbus,Ohio ,1 hybrid, 2 remote\nInterviews - In person for hybrid role, teams for remote roles"],
    [
      "Senior Software Engineer (Salesforce)",
      "Remote restrictions apply\nThe company has a hybrid work model with hubs in San Francisco, New York City, and Chicago. Roles vary — some can be performed from anywhere in the country."
    ],
    [SF, "Fully remote. Our office is open if you would like to come in 2 days per week in the office."],
    [SF, "Location: Remote\nMust be on-site for onboarding in week one."],
    [SF, "Remote (US)\nIf you live within 50 miles of our HQ you are expected in the office 2 days per week."],
    [SF, "Locations: New York, NY; Austin, TX; Remote"],
    [SF, "Fully remote, with travel to our office once per quarter."],
    [SF, "100% remote. Team members can choose remote or in the office 3 days per week."],
    ["Web Developer", "You are expected to work on site performance and SEO."],
    ["Site Reliability Engineer", "You must work on Site Reliability topics."],
    [SF, "We offer flexible work. Benefits: 401k."],
    [SF, ""]
  ]) {
    assert.equal(detectHybridOrOnsite({ title, jdText }), "", `${title} | ${jdText}`);
  }
});

test("hybrid / on-site: office rhythm 'N x a week' / 'N days onsite' in the title and the body", () => {
  for (const [title, jdText] of [
    // The reported miss: rhythm only in the title tag.
    ["Salesforce Developer - NYC (Onsite 4x week)", "Build Apex and LWC."],
    ["Salesforce Developer - NYC (Onsite 4x week)", ""],
    ["Salesforce Developer - NYC (On-site 4x a week)", "Build Apex and LWC."],
    ["Salesforce Developer (In-office 3x/week)", "Build Apex and LWC."],
    ["Salesforce Developer (4 days onsite)", "Build Apex and LWC."],
    ["Salesforce Administrator - 3 days in office", "Administer the org."],
    ["Salesforce Administrator - 3 days/week in office", "Administer the org."],
    ["Salesforce Administrator - Onsite 3 days", "Administer the org."],
    ["Salesforce Developer (2-3 days a week onsite)", "Build Apex and LWC."],
    // The title rhythm outweighs remote boilerplate in the body.
    ["Salesforce Developer - NYC (Onsite 4x week)", "We are a remote-first company."],
    // Body / location text.
    [SF, "Location: New York, NY (Onsite 4x week)\nBuild Apex."],
    [SF, "You will be on-site 4x a week with the delivery team."],
    [SF, "The team is in-office 3 times per week."],
    [SF, "Expect to be onsite 3 days/week."],
    [SF, "We meet 4x a week in the office."],
    [SF, "You will work 3 times per week onsite."]
  ]) {
    assert.notEqual(detectHybridOrOnsite({ title, jdText }), "", `${title} | ${jdText}`);
  }
  for (const [title, jdText] of [
    // Remote jobs that only mention occasional travel stay in.
    [`${SF} (Remote)`, "Travel on-site 2x a year for planning."],
    [`${SF} - Remote, onsite 2 days per quarter`, "Build Apex."],
    [SF, "This is a fully remote role. Occasional travel: on-site 1x a week during go-live only."],
    [SF, "Remote (US)\nTeam offsite: 3 days onsite once a year."],
    [SF, "Work from home. Travel to the client on-site 2x per quarter."],
    [SF, "Work from home. Onsite 2x a week is optional."],
    [SF, "Remote role. You may be asked on-site 1x a week as needed."],
    [SF, "On-site support 24x7 week coverage is handled by another team. Remote."],
    ["Salesforce Developer (4+ years)", "Remote (US). Build Apex 5 days a week."],
    ["Salesforce Developer - 5 days onboarding", "Fully remote."]
  ]) {
    assert.equal(detectHybridOrOnsite({ title, jdText }), "", `${title} | ${jdText}`);
  }
});

test("hybridOnsiteVerdict: code, reason text, title fallbacks", () => {
  assert.deepEqual(hybridOnsiteVerdict({ title: SF, jdText: "Location Type: Hybrid" }), {
    skip: true,
    code: "hybrid_onsite",
    reason: 'hybrid / on-site posting ("Location Type: Hybrid")'
  });
  assert.equal(hybridOnsiteVerdict({ jobTitle: `${SF} (Hybrid)`, jdText: "" }).code, "hybrid_onsite");
  assert.match(
    hybridOnsiteVerdict({ title: SF, jdText: "Locations: Austin, TX; Dallas, TX\nBuild Apex." }).reason,
    /office locations "Austin, TX; Dallas, TX", no remote option in the posting/
  );
  assert.deepEqual(hybridOnsiteVerdict({ title: `${SF} (Remote)`, jdText: "Remote (US). Hybrid cloud a plus." }), {
    skip: false,
    code: "",
    reason: ""
  });
  assert.deepEqual(hybridOnsiteVerdict(), { skip: false, code: "", reason: "" });
});

test("prefilterJob never applies the opt-in hybrid rule by itself", () => {
  assert.deepEqual(prefilterJob({ title: SF, jdText: "Location Type: Hybrid\nAustin, TX" }, MI), {
    skip: false,
    code: "",
    reason: ""
  });
});
