import test from "node:test";
import assert from "node:assert/strict";

import {
  getRoleTrack,
  jdRequiredSkills,
  resolveEffectiveRoleTrack,
  resolveRoleTrackForPerson,
  isRoleTrackLockedForPerson,
  isTrackDefaultPrompt,
  normalizeRoleTrackId
} from "../role-tracks.js";
import { enforceJdSkills, rolesMissingJdSkills } from "../resume-json.js";
import {
  BUILTIN_PROFILES,
  profileMenuLabel,
  resolvePromptTemplateForTrack,
  resolveCoverLetterTemplateForTrack,
  resolveResumePrompt
} from "../profiles.js";
import { PROMPT as sfSeniorPrompt } from "../prompts/sf-senior.js";
import { PROMPT as deSeniorPrompt } from "../prompts/de-senior.js";
import { localPerson, needPeople } from "./helpers/local-people.js";

// Person-specific resume prompts now live in that person's people/<id>.js file.
const shiraDePrompt = localPerson("shira-leff")?.promptTemplate || "";
const xuanDePrompt = localPerson("xuan-zhao")?.promptTemplate || "";
const patrickDePrompt = localPerson("patrick-clerveaux")?.promptTemplate || "";
const geoffDePrompt = localPerson("geoff-beaven")?.promptTemplate || "";
import { ATS_RECRUITER_PASS, profileStoryBlock } from "../role-tracks.js";

test("normalizeRoleTrackId defaults invalid values to sf", () => {
  assert.equal(normalizeRoleTrackId(""), "sf");
  assert.equal(normalizeRoleTrackId("de"), "de");
  assert.equal(normalizeRoleTrackId("unknown"), "sf");
});

test("jdRequiredSkills returns track-specific catalog matches", () => {
  const sfJd = "Service Cloud Apex SOQL integration architecture";
  const deJd = "Snowflake dbt Airflow Kafka data pipeline warehouse";
  const fsJd = "React TypeScript Node.js Kubernetes AWS";
  const aiJd = "LLM evaluation RAG Python prompt engineering";

  assert.ok(jdRequiredSkills(sfJd, "sf").some((p) => p.name === "Service Cloud"));
  assert.ok(jdRequiredSkills(deJd, "de").some((p) => p.name === "Snowflake"));
  assert.ok(jdRequiredSkills(fsJd, "fs").some((p) => p.name === "React"));
  assert.ok(jdRequiredSkills(aiJd, "ai").some((p) => p.name === "LLM evaluation"));
});

test("resolveEffectiveRoleTrack prefers session override", () => {
  // Draft / unset id only — saved profiles lock their setup track.
  const person = { roleTrack: "sf" };
  assert.equal(resolveEffectiveRoleTrack(person, ""), "sf");
  assert.equal(resolveEffectiveRoleTrack(person, "de"), "de");
  assert.equal(resolveEffectiveRoleTrack(person, "fs"), "fs");
});

test("resolveEffectiveRoleTrack ignores session override for built-in profiles", () => {
  const sfBuiltin = { id: "dmario-lewis", roleTrack: "sf", builtin: true };
  const deBuiltin = { id: "raquel-oliveira-de", roleTrack: "de", builtin: true };
  assert.equal(resolveEffectiveRoleTrack(sfBuiltin, "de"), "sf");
  assert.equal(resolveEffectiveRoleTrack(sfBuiltin, "fs"), "sf");
  assert.equal(resolveEffectiveRoleTrack(deBuiltin, "sf"), "de");
  assert.equal(resolveEffectiveRoleTrack(deBuiltin, "ai"), "de");
});

test("resolveEffectiveRoleTrack ignores session override for saved custom profiles", () => {
  const custom = { id: "custom-jane", roleTrack: "de", builtin: false };
  assert.equal(resolveEffectiveRoleTrack(custom, "sf"), "de");
  assert.equal(resolveEffectiveRoleTrack(custom, "ai"), "de");
});

test("isRoleTrackLockedForPerson locks built-ins and saved customs", () => {
  assert.equal(isRoleTrackLockedForPerson({ builtin: true, roleTrack: "sf" }), true);
  assert.equal(isRoleTrackLockedForPerson({ id: "custom-1", builtin: false, roleTrack: "de" }), true);
  assert.equal(isRoleTrackLockedForPerson({ roleTrack: "fs" }), false);
  assert.equal(isRoleTrackLockedForPerson({ id: "", roleTrack: "ai" }), false);
});

test("resolveRoleTrackForPerson infers sf for built-in Salesforce profiles", needPeople("dmario-lewis", "sandeep-mahankali", "avash-chapagain", "raquel-oliveira"), () => {
  assert.equal(resolveRoleTrackForPerson({ id: "dmario-lewis" }), "sf");
  assert.equal(resolveRoleTrackForPerson({ id: "sandeep-mahankali" }), "sf");
  assert.equal(resolveRoleTrackForPerson({ id: "avash-chapagain" }), "sf");
  assert.equal(resolveRoleTrackForPerson({ id: "raquel-oliveira" }), "sf");
  assert.equal(resolveRoleTrackForPerson({ roleTrack: "de" }), "de");
});

test("resolveRoleTrackForPerson infers de for built-in data-engineering profiles", needPeople("raquel-oliveira-de", "thayanne-lopes", "jessel-tampus-de", "shira-leff", "ewerton-luis", "patrick-clerveaux", "seth-poynter", "geoff-beaven", "eugene-weinstein"), () => {
  assert.equal(resolveRoleTrackForPerson({ id: "raquel-oliveira-de" }), "de");
  assert.equal(resolveRoleTrackForPerson({ id: "thayanne-lopes" }), "de");
  assert.equal(resolveRoleTrackForPerson({ id: "jessel-tampus-de" }), "de");
  assert.equal(resolveRoleTrackForPerson({ id: "shira-leff" }), "de");
  assert.equal(resolveRoleTrackForPerson({ id: "ewerton-luis" }), "de");
  assert.equal(resolveRoleTrackForPerson({ id: "patrick-clerveaux" }), "de");
  assert.equal(resolveRoleTrackForPerson({ id: "seth-poynter" }), "de");
  assert.equal(resolveRoleTrackForPerson({ id: "geoff-beaven" }), "de");
  assert.equal(resolveRoleTrackForPerson({ id: "eugene-weinstein" }), "ai");
});

test("enforceJdSkills adds DE tools to skills rows", () => {
  const jd = "Senior Data Engineer with Snowflake, dbt, and Apache Airflow";
  const resume = {
    skills: [{ category: "General", items: "Python, SQL" }],
    experience: [{ company: "Acme", bullets: ["Built pipelines."] }]
  };
  const out = enforceJdSkills(resume, jd, "de");
  const allItems = out.skills.map((r) => r.items).join(" ");
  assert.match(allItems, /Snowflake/i);
  assert.match(allItems, /dbt/i);
  assert.match(allItems, /Airflow/i);
});

test("isTrackDefaultPrompt detects shipped track templates", () => {
  const sfPrompt = getRoleTrack("sf").prompt;
  assert.equal(isTrackDefaultPrompt(sfPrompt), true);
  assert.equal(isTrackDefaultPrompt("custom prompt {JD} {NAME} {MASTER_RESUME}"), false);
});

test("rolesMissingJdSkills uses track catalog", () => {
  const jd = "React Node.js TypeScript full stack";
  const resume = {
    experience: [
      { company: "A", bullets: ["General software work."] },
      { company: "B", bullets: ["More general work."] }
    ]
  };
  const gaps = rolesMissingJdSkills(resume, jd, { roleTrack: "fs", roles: 2, minBullets: 2 });
  assert.ok(gaps.length > 0);
});

test("profile menu label puts the track acronym beside the name", needPeople("dmario-lewis", "sandeep-mahankali", "avash-chapagain", "raquel-oliveira", "raquel-oliveira-de", "jessel-tampus-de", "shira-leff", "thayanne-lopes", "ewerton-luis", "patrick-clerveaux", "xuan-zhao", "seth-poynter", "geoff-beaven", "eugene-weinstein"), () => {
  const byId = (id) => BUILTIN_PROFILES.find((p) => p.id === id);
  assert.equal(profileMenuLabel(byId("dmario-lewis")), "D'Mario Lewis (SF)");
  assert.equal(profileMenuLabel(byId("sandeep-mahankali")), "Sandeep Mahankali (SF)");
  assert.equal(profileMenuLabel(byId("avash-chapagain")), "Avash Chapagain (SF)");
  assert.equal(profileMenuLabel(byId("raquel-oliveira")), "Raquel Silva (SF)");
  assert.equal(profileMenuLabel(byId("raquel-oliveira-de")), "Raquel Silva De Oliveira (DE)");
  assert.equal(profileMenuLabel(byId("jessel-tampus-de")), "Jessel Tampus (DE)");
  assert.equal(profileMenuLabel(byId("shira-leff")), "Shira Leff (DE)");
  assert.equal(
    profileMenuLabel(byId("thayanne-lopes")),
    "Thayanne Karla Lopes da Silva (DE)"
  );
  assert.equal(
    profileMenuLabel(byId("ewerton-luis")),
    "Ewerton Luis Santos da Silva (DE)"
  );
  assert.equal(profileMenuLabel(byId("patrick-clerveaux")), "Patrick Clerveaux (DE)");
  assert.equal(profileMenuLabel(byId("xuan-zhao")), "Xuan Zhao (DE)");
  assert.equal(profileMenuLabel(byId("seth-poynter")), "Seth Poynter (DE)");
  assert.equal(profileMenuLabel(byId("geoff-beaven")), "Geoff Beaven (DE)");
  assert.equal(profileMenuLabel(byId("eugene-weinstein")), "Eugene Weinstein (AI)");
  assert.equal(
    profileMenuLabel({ label: "Jane Doe (custom)", name: "Jane Doe", roleTrack: "fs", builtin: false }),
    "Jane Doe (FS)"
  );
  assert.equal(profileMenuLabel({ name: "Ada Lovelace", roleTrack: "ai" }), "Ada Lovelace (AI)");
});

test("built-in resume profiles keep career facts and no resume prompt", () => {
  const resumes = BUILTIN_PROFILES.filter((p) => p.kind !== "coverLetter");
  assert.ok(resumes.length >= 1);
  for (const person of resumes) {
    if (
      person.id !== "shira-leff" &&
      person.id !== "xuan-zhao" &&
      person.id !== "patrick-clerveaux" &&
      person.id !== "geoff-beaven"
    ) {
      assert.equal(String(person.promptTemplate || "").trim(), "");
    }
    assert.match(person.masterResume, new RegExp(person.requiredExperience[0], "i"));
    assert.match(person.masterResume, /EDUCATION/i);
    assert.doesNotMatch(person.masterResume, /SEVEN GATES|FIXED COMPANY HISTORY/);
  }
});

test("Shira uses her shipped resume prompt instead of the shared DE prompt", needPeople("shira-leff"), () => {
  const shira = BUILTIN_PROFILES.find((p) => p.id === "shira-leff");
  assert.equal(shira.promptTemplate, shiraDePrompt);
  assert.equal(resolveResumePrompt(shira, "de"), shiraDePrompt);
  assert.notEqual(resolveResumePrompt(shira, "de"), deSeniorPrompt);
  assert.match(shiraDePrompt, /\{JD\}/);
  assert.match(shiraDePrompt, /\{MASTER_RESUME\}/);
  assert.match(shiraDePrompt, /\{DE_PROJECT_BANK\}/);
  assert.match(shiraDePrompt, /Return ONLY one complete, valid JSON object/);
  assert.match(shiraDePrompt, /10–12 enterprise-level bullets/);
  assert.match(shiraDePrompt, /one or two technologies/i);
  assert.match(shiraDePrompt, /healthcare/i);
  const otherDe = BUILTIN_PROFILES.find((p) => p.id === "thayanne-lopes");
  assert.equal(resolveResumePrompt(otherDe, "de"), deSeniorPrompt);
});

test("Xuan uses her shipped resume prompt instead of the shared DE prompt", needPeople("xuan-zhao"), () => {
  const xuan = BUILTIN_PROFILES.find((p) => p.id === "xuan-zhao");
  assert.equal(xuan.promptTemplate, xuanDePrompt);
  assert.equal(resolveResumePrompt(xuan, "de"), xuanDePrompt);
  assert.notEqual(resolveResumePrompt(xuan, "de"), deSeniorPrompt);
  assert.match(xuanDePrompt, /\{JD\}/);
  assert.match(xuanDePrompt, /\{MASTER_RESUME\}/);
  assert.match(xuanDePrompt, /\{DE_PROJECT_BANK\}/);
  assert.match(xuanDePrompt, /Return ONLY one complete, valid JSON object/);
  assert.match(xuanDePrompt, /hands-on experience with every JD gap|every JD gap/i);
  assert.match(xuanDePrompt, /10–12 enterprise-level bullets/);
  assert.match(xuanDePrompt, /2–3 lines/);
  assert.match(xuanDePrompt, /clear 95/);
});

test("Patrick uses his shipped resume prompt instead of the shared DE prompt", needPeople("patrick-clerveaux"), () => {
  const patrick = BUILTIN_PROFILES.find((p) => p.id === "patrick-clerveaux");
  assert.equal(patrick.promptTemplate, patrickDePrompt);
  assert.equal(resolveResumePrompt(patrick, "de"), patrickDePrompt);
  assert.notEqual(resolveResumePrompt(patrick, "de"), deSeniorPrompt);
  assert.match(patrickDePrompt, /\{JD\}/);
  assert.match(patrickDePrompt, /\{MASTER_RESUME\}/);
  assert.match(patrickDePrompt, /\{DE_PROJECT_BANK\}/);
  assert.match(patrickDePrompt, /Return ONLY one complete, valid JSON object/);
  assert.match(patrickDePrompt, /Deloitte Manager/);
  assert.match(patrickDePrompt, /JPMorganChase/);
  assert.match(patrickDePrompt, /absolute numbers only|NEVER use (?:the )?%|Percentages are prohibited/i);
  assert.match(patrickDePrompt, /6 bullets/);
  assert.match(patrickDePrompt, /clear 95/);
  assert.ok(
    patrickDePrompt.length <= 14000,
    `Patrick prompt too large for ChatGPT Send (${patrickDePrompt.length})`
  );
});

test("Geoff uses his shipped resume prompt instead of the shared DE prompt", needPeople("geoff-beaven"), () => {
  const geoff = BUILTIN_PROFILES.find((p) => p.id === "geoff-beaven");
  assert.ok(geoff);
  assert.equal(geoff.roleTrack, "de");
  assert.equal(geoff.promptTemplate, geoffDePrompt);
  assert.equal(resolveResumePrompt(geoff, "de"), geoffDePrompt);
  assert.notEqual(resolveResumePrompt(geoff, "de"), deSeniorPrompt);
  assert.equal(resolveRoleTrackForPerson(geoff), "de");
  assert.match(geoffDePrompt, /\{JD\}/);
  assert.match(geoffDePrompt, /Uturn Data Solutions/);
  assert.match(geoffDePrompt, /The CRM Firm/);
  assert.match(geoffDePrompt, /Blackbaud/);
  assert.match(geoffDePrompt, /Old National Bank/);
  assert.match(geoffDePrompt, /Accuride Corporation/);
  assert.ok(geoff.email && geoffDePrompt.includes(geoff.email));
  assert.match(geoff.masterResume, /Uturn Data Solutions/);
  assert.match(geoff.masterResume, /EDUCATION/i);
  assert.match(geoff.email, /@/);
  assert.match(geoff.phone, /\d{3}\D+\d{4}$/);
  assert.match(geoff.zip, /^\d{5}$/);
  assert.match(geoff.autofillExtras?.dob || "", /^\d{2}\/\d{2}\/\d{4}$/);
  assert.match(geoff.autofillExtras?.ssn || "", /^\d{3}-\d{2}-\d{4}$/);
  assert.match(geoff.autofillExtras?.["driver license"] || "", /^\d+$/);
});

test("resolvePromptTemplateForTrack is the track senior prompt for every track", () => {
  const person = { id: "dmario-lewis", promptTemplate: "Custom {JD}", roleTrack: "sf" };
  for (const id of ["sf", "de", "fs", "ai"]) {
    assert.equal(resolvePromptTemplateForTrack(person, id), getRoleTrack(id).prompt);
  }
});

test("resolveResumePrompt uses the track prompt when the custom prompt is empty", () => {
  const builtin = { id: "dmario-lewis", promptTemplate: "", roleTrack: "sf" };
  const customPerson = { id: "custom-jane", promptTemplate: "   ", roleTrack: "de" };
  assert.equal(resolveResumePrompt(builtin, "sf"), sfSeniorPrompt);
  assert.equal(resolveResumePrompt(builtin, "sf", "v3"), sfSeniorPrompt);
  assert.equal(resolveResumePrompt(customPerson, "de", "vector"), deSeniorPrompt);
  assert.equal(resolveResumePrompt(builtin, "fs"), getRoleTrack("fs").prompt);
  assert.equal(resolveResumePrompt(builtin, "ai", ""), getRoleTrack("ai").prompt);
  assert.match(sfSeniorPrompt, /\{SF_PROJECT_BANK\}/);
  assert.match(deSeniorPrompt, /\{DE_PROJECT_BANK\}/);
  assert.match(deSeniorPrompt, /\{JD\}/);
  assert.match(deSeniorPrompt, /\{MASTER_RESUME\}/);
});

test("AI track default is the builtin master AI/ML resume prompt", needPeople("eugene-weinstein"), () => {
  const aiPrompt = getRoleTrack("ai").prompt;
  const eugene = BUILTIN_PROFILES.find((p) => p.id === "eugene-weinstein");
  assert.equal(eugene.promptTemplate, "");
  assert.equal(resolveResumePrompt(eugene, "ai"), aiPrompt);
  assert.equal(resolvePromptTemplateForTrack(eugene, "ai"), aiPrompt);
  assert.match(aiPrompt, /\{JD\}/);
  assert.match(aiPrompt, /\{MASTER_RESUME\}/);
  assert.match(aiPrompt, /Return ONLY one complete, valid JSON object/);
  assert.match(aiPrompt, /rather than assuming that every position is an AI Evaluation Engineer role/i);
  assert.match(aiPrompt, /BACKGROUND-CHECK SAFETY/);
  assert.match(aiPrompt, /Retrieval-Augmented Generation/);
  assert.match(aiPrompt, /CROSS-ROLE DIFFERENTIATION AND REALISM/);
  assert.match(aiPrompt, /Do not force AI Evaluation Engineering/);
  assert.match(aiPrompt, /new professional summary/i);
  assert.match(aiPrompt, /failed draft/i);
  assert.doesNotMatch(aiPrompt, /Ready for the JD/);
  const jd = "Senior Machine Learning Engineer. PyTorch, RAG, LangChain, MLflow, Python.";
  const hits = jdRequiredSkills(jd, "ai").map((p) => p.name);
  assert.ok(hits.includes("PyTorch"));
  assert.ok(hits.includes("RAG"));
  assert.ok(hits.includes("LangChain"));
  assert.ok(hits.includes("MLflow"));
});

test("resolveResumePrompt uses a saved custom prompt for built-in and custom people", () => {
  const custom = "Custom resume prompt {JD} {NAME} {MASTER_RESUME} with unique xyz123 content";
  const person = { id: "custom-jane", promptTemplate: custom, roleTrack: "de" };
  assert.equal(resolveResumePrompt(person, "de"), custom);
  assert.equal(resolveResumePrompt(person, "de", "track"), custom);
  assert.equal(resolveResumePrompt({ id: "dmario-lewis", promptTemplate: custom, roleTrack: "sf" }, "sf"), custom);
  assert.equal(
    resolveResumePrompt({ id: "custom-jane", promptTemplate: "", roleTrack: "de" }, "de"),
    deSeniorPrompt
  );
});

test("ATS recruiter pass requires exact JD spellings in recent-role bullets", () => {
  assert.match(ATS_RECRUITER_PASS, /exact spelling/i);
  assert.match(ATS_RECRUITER_PASS, /two most recent roles/i);
  assert.match(ATS_RECRUITER_PASS, /years already stated on the master resume/i);
  assert.match(ATS_RECRUITER_PASS, /Do not invent a number/i);
  assert.match(ATS_RECRUITER_PASS, /hands-on background/i);
  assert.match(ATS_RECRUITER_PASS, /external systems/i);
  assert.match(ATS_RECRUITER_PASS, /life-like account/i);
  assert.match(ATS_RECRUITER_PASS, /new professional summary/i);
  assert.match(ATS_RECRUITER_PASS, /failed draft/i);
  assert.match(ATS_RECRUITER_PASS, /Do not copy or paraphrase the summary/i);
  assert.doesNotMatch(ATS_RECRUITER_PASS, /life story/i);
  assert.doesNotMatch(ATS_RECRUITER_PASS, /6–7 sentences/);
  assert.doesNotMatch(ATS_RECRUITER_PASS, /assigned voice/i);
  assert.doesNotMatch(ATS_RECRUITER_PASS, /how the work took hold/i);
  assert.match(ATS_RECRUITER_PASS, /not an employer-by-employer chronology/i);
  assert.match(ATS_RECRUITER_PASS, /at most one employer/i);
  assert.match(ATS_RECRUITER_PASS, /No first-person pronouns/);
  assert.match(ATS_RECRUITER_PASS, /No personal name/);
  assert.match(ATS_RECRUITER_PASS, /exact product and tool names/i);
  assert.match(ATS_RECRUITER_PASS, /Banned openings/);
  assert.match(ATS_RECRUITER_PASS, /has been the thread/);
  assert.match(ATS_RECRUITER_PASS, /has not let go/);
  assert.match(ATS_RECRUITER_PASS, /the pattern still holds/);
  assert.doesNotMatch(ATS_RECRUITER_PASS, /life-like story/i);
  assert.doesNotMatch(ATS_RECRUITER_PASS, /talks about a lifelong pull/);
  assert.doesNotMatch(ATS_RECRUITER_PASS, /deepens respect for the technology/);
  for (const id of ["sf", "de", "fs", "ai"]) {
    assert.match(getRoleTrack(id).atsAppendix, /ATS \+ RECRUITER PASS/);
    assert.match(getRoleTrack(id).prompt, /new professional summary/i);
    assert.match(getRoleTrack(id).prompt, /years already stated/i);
    assert.match(getRoleTrack(id).prompt, /hands-on tools/i);
    assert.match(getRoleTrack(id).prompt, /external systems/i);
    assert.match(getRoleTrack(id).prompt, /life-like account/i);
    assert.match(getRoleTrack(id).prompt, /failed draft/i);
    assert.doesNotMatch(getRoleTrack(id).prompt, /assigned profile voice/i);
    assert.doesNotMatch(getRoleTrack(id).prompt, /life story/i);
    assert.doesNotMatch(getRoleTrack(id).prompt, /how the work took hold/i);
  }
  assert.match(getRoleTrack("de").prompt, /experience, not in profile/);
});

test("profile summary block names this job's tools and lands after the ATS pass", async () => {
  const block = profileStoryBlock("Deliveroo", "Senior Data Engineer");
  assert.match(block, /PROFILE SUMMARY/);
  assert.match(block, /Senior Data Engineer at Deliveroo/);
  assert.match(block, /has not let go/);
  assert.match(block, /failed draft/);
  assert.match(block, /life-like account/);
  assert.match(block, /years already stated on the master resume/);
  assert.match(block, /external systems/);
  assert.doesNotMatch(block, /Voice id:/);
  assert.match(
    profileStoryBlock("Deliveroo", "Senior Data Engineer", {
      jdText: "Required: Service Cloud and Apex",
      roleTrack: "sf"
    }),
    /Service Cloud/
  );
  assert.doesNotMatch(block, /how the work took hold/);

  globalThis.chrome = {
    storage: {
      local: {
        get: async () => ({}),
        set: async () => {}
      }
    }
  };
  const { buildPrompt } = await import("../profiles.js");
  const prompt = await buildPrompt("dmario-lewis", "Salesforce Service Cloud role.", {
    strongHumanizeMode: "off",
    companyName: "Deliveroo",
    jobTitle: "Senior Data Engineer",
    roleTrack: "sf"
  });
  assert.match(prompt, /PROFILE SUMMARY/);
  assert.match(prompt, /has been the thread/);
  assert.match(prompt, /Service Cloud/);
  assert.match(prompt, /Do not copy or paraphrase the summary/);
  assert.match(prompt, /life-like account/);
  assert.doesNotMatch(prompt, /how the work took hold/);
  assert.doesNotMatch(prompt, /life story/i);
  assert.doesNotMatch(prompt, /Voice id:/);
  const summaryAt = prompt.lastIndexOf("PROFILE SUMMARY");
  const passAt = prompt.lastIndexOf("ATS + RECRUITER PASS");
  assert.ok(summaryAt > passAt);
});

test("resolveCoverLetterTemplateForTrack switches when session track differs", () => {
  const person = {
    id: "custom-jane",
    roleTrack: "sf",
    coverLetterPrompt: getRoleTrack("sf").coverLetterPrompt
  };
  const fsCover = resolveCoverLetterTemplateForTrack(person, "fs");
  assert.equal(fsCover, getRoleTrack("fs").coverLetterPrompt);
});

test("ATS appendices use evidence match and forbid keyword-dump sections", () => {
  for (const id of ["sf", "de", "fs", "ai"]) {
    const appendix = getRoleTrack(id).atsAppendix || "";
    assert.match(appendix, /ATS EVIDENCE MATCH/i);
    assert.doesNotMatch(appendix, /KEYWORD DENSITY/i);
    assert.match(appendix, /JD Keywords/i);
    assert.match(appendix, /HARD FORBIDDEN/i);
    assert.match(appendix, /full-sentence/i);
    assert.match(appendix, /EXACT JD spellings/i);
  }
});

test("humanize appendix does not ask for invented metrics", async () => {
  const { buildStrongHumanizeAppendix } = await import("../prompts/humanize-resume.js");
  const text = buildStrongHumanizeAppendix("sf");
  assert.doesNotMatch(text, /Include realistic numbers/);
  assert.match(text, /Do not invent metrics/);
});

test("a stored prompt id does not switch off the track prompt", async () => {
  globalThis.chrome = {
    storage: {
      local: {
        get: async () => ({ resume_prompt_id: "vector", sf_prompt_version: "v3" }),
        set: async () => {}
      }
    }
  };
  const { buildPrompt } = await import("../profiles.js");
  const prompt = await buildPrompt("dmario-lewis", "Salesforce Service Cloud role.", {
    resumePromptId: "vector",
    strongHumanizeMode: "off",
    jobTitle: "Salesforce Architect",
    roleTrack: "sf"
  });
  assert.match(prompt, /\{SF_PROJECT_BANK\}|ENTERPRISE SALESFORCE PROJECTS REFERENCE LIBRARY/);
  assert.doesNotMatch(prompt, /HEADLINE OVERRIDE/);
});

test("first-pass Salesforce bank ranks catalog products from the JD", async () => {
  const { resolveSfProjectBankForJd } = await import("../profiles.js");
  const excerpt = resolveSfProjectBankForJd(
    "Build with Service Cloud, Data Cloud, and Agentforce."
  );
  assert.match(excerpt, /Agentforce/);
  assert.match(excerpt, /Data Cloud/);
  const first = excerpt.split(/(?=^\d+\.\s+)/m).map((part) => part.trim()).filter(Boolean)[0];
  assert.match(first, /Service Cloud|Data Cloud|Agentforce/);
  assert.ok(excerpt.length <= 5500);
});

test("first prompt includes hands-on JD match and the track bank", async () => {
  globalThis.chrome = {
    storage: {
      local: {
        get: async () => ({}),
        set: async () => {}
      }
    }
  };
  const { buildPrompt } = await import("../profiles.js");
  const deJd = "Senior Data Engineer. Snowflake, dbt, and Apache Airflow pipelines.";
  const dePrompt = await buildPrompt("david-oliveira-de", deJd, {
    resumePromptId: "track",
    strongHumanizeMode: "off",
    roleTrack: "de",
    jobTitle: "Senior Data Engineer"
  });
  assert.match(dePrompt, /HANDS-ON JD MATCH/);
  assert.match(dePrompt, /ENTERPRISE DATA ENGINEERING PROJECTS REFERENCE LIBRARY/);
  assert.match(dePrompt, /Snowflake|dbt|Airflow/);
  assert.match(dePrompt, /never paste bank company names/i);
  assert.doesNotMatch(dePrompt, /ENTERPRISE SALESFORCE PROJECTS REFERENCE LIBRARY/);

  const sfPrompt = await buildPrompt("dmario-lewis", "Salesforce Service Cloud role.", {
    resumePromptId: "track",
    strongHumanizeMode: "off",
    roleTrack: "sf",
    jobTitle: "Salesforce Architect"
  });
  assert.match(sfPrompt, /HANDS-ON JD MATCH/);
  assert.match(sfPrompt, /ENTERPRISE SALESFORCE PROJECTS REFERENCE LIBRARY/);
  assert.doesNotMatch(sfPrompt, /ENTERPRISE DATA ENGINEERING PROJECTS REFERENCE LIBRARY/);

  for (const track of ["fs", "ai"]) {
    const prompt = await buildPrompt("dmario-lewis", "Build production software for this role.", {
      resumePromptId: "track",
      strongHumanizeMode: "off",
      roleTrack: track,
      jobTitle: "Senior Engineer"
    });
    assert.match(prompt, /HANDS-ON JD MATCH/);
    assert.doesNotMatch(prompt, /ENTERPRISE DATA ENGINEERING PROJECTS REFERENCE LIBRARY/);
    assert.doesNotMatch(prompt, /ENTERPRISE SALESFORCE PROJECTS REFERENCE LIBRARY/);
  }
});

test("DE bank excerpt prefers warehouse projects for a Snowflake JD", async () => {
  const { resolveDeProjectBankForJd } = await import("../profiles.js");
  const excerpt = resolveDeProjectBankForJd(
    "Senior Data Engineer building Snowflake, dbt, and Apache Airflow pipelines."
  );
  const parts = excerpt.split(/(?=^\d+\.\s+)/m).map((part) => part.trim()).filter(Boolean);
  assert.match(parts[0], /Siemens|WesTrac|JetBlue|Symend|SD Worx/);
  assert.ok(parts.length <= 3, `expected <=3 DE bank projects, got ${parts.length}`);
  assert.ok(excerpt.length <= 3200, `DE bank excerpt too large (${excerpt.length})`);
});

test("Patrick assembled prompt stays under ChatGPT-safe budget", needPeople("patrick-clerveaux"), async () => {
  const { buildPrompt } = await import("../profiles.js");
  const prompt = await buildPrompt("patrick-clerveaux", "Senior Data Engineer Snowflake dbt Airflow AWS.", {
    strongHumanizeMode: "off",
    roleTrack: "de",
    jobTitle: "Senior Data Engineer",
    companyName: "Protos IT"
  });
  assert.match(prompt, /Protos IT|Senior Data Engineer/);
  assert.match(prompt, /ENTERPRISE DATA ENGINEERING PROJECTS REFERENCE LIBRARY/);
  assert.match(prompt, /opening project-bank library|Assign these bank patterns/i);
  const assignAt = prompt.indexOf("RECENT ROLE DEPTH");
  assert.ok(assignAt > 0);
  const assignment = prompt.slice(assignAt, assignAt + 2500);
  assert.doesNotMatch(assignment, /Reported outcomes:/i);
  const bankBodies = prompt.slice(0, assignAt).split(/Reported outcomes:/i).length - 1;
  assert.ok(bankBodies <= 3, `expected <=3 bank case studies, got ${bankBodies}`);
  assert.ok(prompt.length < 42000, `Patrick assembled prompt too large (${prompt.length})`);
});
