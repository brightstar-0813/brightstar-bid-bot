// Example person. Copy to people/<id>.js (gitignored) and list it in people/index.js.
// `npm run setup:people` copies this folder to people/ when people/index.js is missing.
// Fields match the profile editor; "" means unknown / not set.
import { PROMPT as coverLetterPrompt } from "../prompts/cover-letter.js";

export default {
  id: "example-person",
  label: "Example Person",
  roleTrack: "sf", // sf | de | fs | ai
  promptTemplate: "", // "" = the role track's default resume prompt
  templateId: "ats-modern",
  resumeFilePrefix: "Example_Resume",
  sheetTabName: "Example-SF",
  outputDir: "Example-SF",
  builtin: true,
  kind: "resume",
  name: "Example Person",
  email: "example.person@example.com",
  phone: "+1 (555) 010-0000",
  linkedin: "https://www.linkedin.com/in/example-person/",
  portfolio: "",
  password: "", // "" = the bot's DEFAULT_ATS_PASSWORD from .env
  location: "Springfield, Illinois, United States",
  address: "1 Example St",
  zip: "00000",
  gender: "",
  ethnicity: "",
  disability: "",
  veteran: "",
  citizenship: "",
  workAuthorized: "",
  sponsorship: "",
  hispanicLatino: "",
  smsConsent: "", // "Yes" | "No" | "" (= No)
  signatureTitle: "Senior Salesforce Engineer",
  masterResume: `Example Person
example.person@example.com | +1 (555) 010-0000 | Springfield, IL

SUMMARY
Senior engineer (example data).

EXPERIENCE
Example Corp — Senior Engineer — 2020 – Present
- Example bullet.

EDUCATION
B.S. Computer Science — Example University`,
  coverLetterPrompt,
  autofillExtras: {},
  requiredExperience: ["Example Corp"] // employers every generated resume must keep
};
