/**
 * Collapsible profile editor panel inside the Person section.
 * Uses the same storage + person-profile-form as the popup,
 * so built-in and custom profiles always appear in the picker.
 */

import {
  getResumeProfiles,
  getActivePersonId,
  setActivePersonId,
  getProfileById,
  getBuiltinPreset,
  deleteCustomProfile,
  getPersonSheetConfig,
  DEFAULT_PROFILE_ID,
  resolveCoverLetterTemplateForTrack,
  applyUsApplicantDefaults,
  profileMenuLabel,
  BUILTIN_PROFILES
} from "./profiles.js";
import {
  fillPersonForm,
  readPersonFromForm,
  savePersonFromForm,
  isEditingBuiltin,
  requiredExperienceToText
} from "./person-profile-form.js";
import { resolveSheetTabNameForPerson, defaultSheetTabNameForPerson } from "./sheets.js";
import {
  normalizeRoleTrackId,
  resolveRoleTrackForPerson,
  applyRoleTrackSelectState,
  isTrackDefaultPrompt,
  isTrackDefaultCoverLetter
} from "./role-tracks.js";
import { makeExport, parseExport, guessBasedOn, exportFileName } from "./person-export.js";
import { parseRequiredExperienceFromPrompt } from "./experience-rules.js";
import { parseEmployersFromResume } from "./resume-profile.js";
import { DEFAULT_TEMPLATE_ID, getAllTemplates } from "./templates/index.js";
import { showToast } from "./ui-toast.js";
import { confirmDialog } from "./ui-dialog.js";
import { openProfileEditor } from "./open-profile-editor.js";

const NEW_PROFILE_ID = "__new__";

/**
 * @param {{
 *   panelEl: HTMLElement,
 *   panelBodyEl?: HTMLElement,
 *   toggleBtn?: HTMLButtonElement|null,
 *   onClose?: () => void,
 *   onSaved?: (profile: object) => void,
 *   setStatus?: (msg: string, kind?: string) => void
 * }} opts
 */
export function createInlineProfileEditor(opts) {
  const panelEl = opts.panelEl;
  const panelBodyEl = opts.panelBodyEl || panelEl.closest(".panel-body");
  const toggleBtn = opts.toggleBtn || null;
  const formRoot = panelEl.querySelector("#inlineProfileForm");
  const selectEl = panelEl.querySelector("#inlineProfileSelect");
  const saveBtn = panelEl.querySelector("#inlineProfileSave");
  const openFullEditorBtn = panelEl.querySelector("#inlineOpenFullEditor");
  const deleteBtn = panelEl.querySelector("#inlineProfileDelete");
  const exportBtn = panelEl.querySelector("#inlineProfileExport");
  const importBtn = panelEl.querySelector("#inlineProfileImport");
  const importFileEl = panelEl.querySelector("#inlineProfileImportFile");
  const saveStatusEl = panelEl.querySelector("#inlineProfileSaveStatus");
  const templateSelectEl = panelEl.querySelector("#inlineTemplateSelect");
  const roleTrackSelectEl = panelEl.querySelector("#inlineRoleTrackSelect");
  const tabBtns = Array.from(panelEl.querySelectorAll(".profile-tab"));

  let profilesCache = [];
  let editingPersonId = null;
  let activeRoleTrack = "sf";
  let activeTab = "apply";
  let isOpen = false;

  function setPanelOpen(open, { persist = true } = {}) {
    isOpen = Boolean(open);
    if (panelBodyEl) panelBodyEl.hidden = !isOpen;
    if (toggleBtn) {
      toggleBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
      toggleBtn.textContent = isOpen ? "Hide profile editor" : "Edit or add profile";
    }
    if (persist) opts.setPanelOpen?.(isOpen);
    if (!isOpen) opts.onClose?.();
  }

  function setSaveStatus(message, { ok = true } = {}) {
    if (!saveStatusEl) return;
    if (!message) {
      saveStatusEl.hidden = true;
      saveStatusEl.textContent = "";
      return;
    }
    saveStatusEl.hidden = false;
    saveStatusEl.textContent = message;
    saveStatusEl.className = `inline-profile-save-status ${ok ? "ok" : "err"}`;
  }

  function setActiveTab(tabId) {
    activeTab = ["apply", "resume", "batch"].includes(tabId) ? tabId : "apply";
    for (const btn of tabBtns) {
      const on = btn.dataset.tab === activeTab;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    }
    for (const panel of formRoot?.querySelectorAll(":scope > .profile-tab-panel") || []) {
      const on = panel.dataset.panel === activeTab;
      panel.classList.toggle("is-active", on);
      panel.hidden = !on;
      panel.setAttribute("aria-hidden", on ? "false" : "true");
    }
  }

  function setActiveRoleTrackUi(track, { locked = false } = {}) {
    activeRoleTrack = normalizeRoleTrackId(track);
    applyRoleTrackSelectState(roleTrackSelectEl, {
      track: activeRoleTrack,
      locked
    });
  }

  function syncTrackLockForPerson(_person) {
    const isNew = !editingPersonId || selectEl?.value === NEW_PROFILE_ID;
    // Only a brand-new draft can pick a track; built-in + saved custom stay locked.
    setActiveRoleTrackUi(activeRoleTrack, { locked: !isNew });
  }

  function syncSaveLabel() {
    if (saveBtn) saveBtn.textContent = isEditingBuiltin(editingPersonId) ? "Save as mine" : "Save";
  }

  function populateSelect(selectedId) {
    if (!selectEl) return;
    selectEl.innerHTML = "";

    const addOpt = document.createElement("option");
    addOpt.value = NEW_PROFILE_ID;
    addOpt.textContent = "Add a new profile";
    selectEl.appendChild(addOpt);

    for (const profile of profilesCache) {
      const opt = document.createElement("option");
      opt.value = profile.id;
      opt.textContent = profileMenuLabel(profile);
      selectEl.appendChild(opt);
    }

    const valid = new Set(profilesCache.map((p) => p.id));
    let next = NEW_PROFILE_ID;
    if (selectedId === NEW_PROFILE_ID) next = NEW_PROFILE_ID;
    else if (valid.has(selectedId)) next = selectedId;
    else if (valid.has(DEFAULT_PROFILE_ID)) next = DEFAULT_PROFILE_ID;
    else if (profilesCache[0]?.id) next = profilesCache[0].id;

    selectEl.value = next;
    if (deleteBtn) {
      const selected = profilesCache.find((p) => p.id === next);
      deleteBtn.hidden = !(selected && !selected.builtin);
    }
  }

  function populateTemplates(selectedId) {
    if (!templateSelectEl) return;
    const templates = getAllTemplates();
    templateSelectEl.innerHTML = "";
    for (const t of templates) {
      const opt = document.createElement("option");
      opt.value = t.id;
      opt.textContent = t.label;
      templateSelectEl.appendChild(opt);
    }
    const valid = new Set(templates.map((t) => t.id));
    templateSelectEl.value = valid.has(selectedId) ? selectedId : DEFAULT_TEMPLATE_ID;
  }

  function blankPerson() {
    const track = "sf";
    return applyUsApplicantDefaults({
      id: null,
      label: "",
      name: "",
      email: "",
      phone: "",
      linkedin: "",
      portfolio: "",
      location: "",
      address: "",
      zip: "",
      masterResume: "",
      requiredExperience: [],
      roleTrack: track,
      promptTemplate: "",
      coverLetterPrompt: resolveCoverLetterTemplateForTrack({ roleTrack: track }, track),
      templateId: DEFAULT_TEMPLATE_ID,
      resumeFilePrefix: "",
      signatureTitle: "",
      autofillExtras: {},
      builtin: false
    });
  }

  function applyTrackPrompts(nextTrack, previousTrack) {
    const saved = profilesCache.find((p) => p.id === editingPersonId) || {};
    const person = {
      ...saved,
      ...readPersonFromForm(formRoot, {
        editingPersonId,
        roleTrack: previousTrack,
        templateId: templateSelectEl?.value
      }),
      roleTrack: previousTrack
    };
    const coverEl = formRoot.querySelector("#personCoverPrompt");
    if (coverEl) coverEl.value = resolveCoverLetterTemplateForTrack(person, nextTrack);
    const tabEl = formRoot.querySelector("#inlineSheetTabName");
    if (tabEl) {
      const prevDefault = defaultSheetTabNameForPerson({ ...person, roleTrack: previousTrack });
      const currentTab = String(tabEl.value || "").trim();
      if (!currentTab || currentTab === prevDefault) {
        tabEl.value = defaultSheetTabNameForPerson({ ...person, roleTrack: nextTrack });
      }
    }
  }

  async function loadPerson(person) {
    editingPersonId = person?.id || null;
    const track = person?.roleTrack || resolveRoleTrackForPerson(person);
    setActiveRoleTrackUi(track);
    syncTrackLockForPerson(person);
    populateTemplates(person?.templateId || DEFAULT_TEMPLATE_ID);
    fillPersonForm(formRoot, person || {}, { roleTrack: track });
    const tabEl = formRoot.querySelector("#inlineSheetTabName");
    if (tabEl) {
      tabEl.value = resolveSheetTabNameForPerson({
        ...(person || {}),
        roleTrack: track
      });
    }
    populateSelect(person?.id || NEW_PROFILE_ID);
    syncSaveLabel();
    setSaveStatus("");
  }

  async function loadById(profileId) {
    const id = String(profileId || "").trim();
    if (!id || id === NEW_PROFILE_ID) {
      await loadPerson(blankPerson());
      populateSelect(NEW_PROFILE_ID);
      return;
    }
    const full = await getProfileById(id);
    if (!full?.id) throw new Error("Profile not found.");
    await setActivePersonId(full.id);
    const sheet = await getPersonSheetConfig(full.id);
    await loadPerson({
      ...full,
      sheetTabName: resolveSheetTabNameForPerson({
        ...full,
        sheetTabName: sheet?.sheetTabName || full.sheetTabName || ""
      }),
      outputDir: sheet?.outputDir || full.outputDir || ""
    });
  }

  async function refreshAndSelect(selectedId) {
    profilesCache = await getResumeProfiles();
    populateSelect(selectedId || (await getActivePersonId()));
  }

  async function saveProfile({ asNew = false } = {}) {
    if (saveBtn) saveBtn.disabled = true;
    setSaveStatus("Saving…");
    try {
      const result = await savePersonFromForm(formRoot, {
        asNew: asNew || selectEl?.value === NEW_PROFILE_ID,
        editingPersonId: asNew || selectEl?.value === NEW_PROFILE_ID ? null : editingPersonId,
        roleTrack: activeRoleTrack,
        templateId: templateSelectEl?.value,
        sheetTabName: formRoot.querySelector("#inlineSheetTabName")?.value?.trim() || ""
      });
      const saved = result?.profile || result;
      editingPersonId = saved?.id || editingPersonId;
      if (saved?.id) {
        await setActivePersonId(saved.id);
      }
      await refreshAndSelect(saved?.id);
      await loadPerson(saved);
      const msg = result?.fromBuiltin ? `Saved as ${saved.label}` : `Saved ${saved.label}`;
      setSaveStatus(msg, { ok: true });
      showToast(msg, { kind: "ok" });
      opts.onSaved?.(saved);
      return saved;
    } catch (err) {
      const msg = String(err?.message || err);
      setSaveStatus(msg, { ok: false });
      showToast(msg, { kind: "err", duration: 4500 });
      if (err.focusKey === "promptTemplate" || err.focusKey === "coverLetterPrompt") setActiveTab("batch");
      if (err.focusKey === "masterResume" || err.focusKey === "requiredExperience") setActiveTab("resume");
      if (err.focusKey === "label") setActiveTab("apply");
      return null;
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  }

  /** Download the selected person (saved data + unsaved form edits) as .person.json — never the password. */
  async function exportCurrent() {
    const id = String(selectEl?.value || "");
    const saved = id && id !== NEW_PROFILE_ID ? (await getProfileById(id)) || {} : {};
    const form = readPersonFromForm(formRoot, { roleTrack: activeRoleTrack });
    const person = {
      ...saved,
      ...form,
      id: saved.id || "",
      roleTrack: activeRoleTrack,
      templateId: templateSelectEl?.value || saved.templateId || DEFAULT_TEMPLATE_ID,
      sheetTabName: formRoot.querySelector("#inlineSheetTabName")?.value?.trim() || saved.sheetTabName || ""
    };
    // The inline form has no output-folder field; keep the saved one (save derives it from the sheet tab).
    if (!String(person.outputDir || "").trim()) person.outputDir = saved.outputDir || person.sheetTabName || "";
    // The form shows the track default when a person has no own prompt — that is not "their" prompt.
    if (isTrackDefaultPrompt(person.promptTemplate, activeRoleTrack)) person.promptTemplate = "";
    if (saved.coverLetterPrompt && person.coverLetterPrompt === String(saved.coverLetterPrompt).trim()) {
      person.coverLetterPrompt = saved.coverLetterPrompt;
    } else if (isTrackDefaultCoverLetter(person.coverLetterPrompt, activeRoleTrack) && !saved.coverLetterPrompt) {
      person.coverLetterPrompt = "";
    }
    if (!String(person.label || person.name || "").trim()) throw new Error("Nothing to export — pick a profile first.");
    const data = makeExport(person, { basedOn: guessBasedOn(saved.id ? saved : person, BUILTIN_PROFILES) });
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = exportFileName(data.basedOn ? { id: data.basedOn } : person);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    const msg = `Exported ${person.label || person.name} (${a.download})`;
    setSaveStatus(msg, { ok: true });
    showToast(msg, { kind: "ok" });
  }

  /** Load a .person.json into the form as a new draft; the user reviews it and clicks Save. */
  async function importFile(file) {
    const { person } = parseExport(await file.text());
    editingPersonId = null;
    await loadPerson({ ...person, id: null });
    populateSelect(NEW_PROFILE_ID);
    syncTrackLockForPerson(person);
    setActiveTab("apply");
    setSaveStatus(`Imported ${person.label || person.name} — review, then Save to add it.`, { ok: true });
  }

  function close() {
    setPanelOpen(false);
  }

  async function open({ profileId = "", tab = "apply", presetId = "" } = {}) {
    setPanelOpen(true, { persist: true });
    setActiveTab(tab === "prompts" || tab === "integrations" ? "batch" : tab);

    profilesCache = await getResumeProfiles();

    if (presetId) {
      const preset = getBuiltinPreset(presetId);
      if (preset) {
        await loadPerson({ ...preset, id: preset.id });
        setActiveTab("batch");
        return;
      }
    }

    const target =
      String(profileId || "").trim() ||
      (await getActivePersonId()) ||
      profilesCache[0]?.id ||
      NEW_PROFILE_ID;

    await loadById(target);
  }

  /** Start a blank custom profile in the inline editor. */
  async function startNew() {
    setPanelOpen(true, { persist: true });
    setActiveTab("apply");
    profilesCache = await getResumeProfiles();
    await loadPerson(blankPerson());
    populateSelect(NEW_PROFILE_ID);
    setSaveStatus("Fill contact details, then Save to create a new profile.", { ok: true });
  }

  if (panelEl.dataset.bound !== "1") {
    panelEl.dataset.bound = "1";

    toggleBtn?.addEventListener("click", () => {
      if (isOpen) close();
      else open().catch((err) => opts.setStatus?.(String(err.message || err), "err"));
    });

    tabBtns.forEach((btn) => {
      btn.addEventListener("click", () => setActiveTab(btn.dataset.tab));
    });

    selectEl?.addEventListener("change", () => {
      loadById(selectEl.value).catch((err) => opts.setStatus?.(String(err.message || err), "err"));
    });

    formRoot?.addEventListener("submit", (e) => {
      e.preventDefault();
      saveProfile({ asNew: false }).catch(() => {});
    });

    openFullEditorBtn?.addEventListener("click", () => {
      const selected = String(selectEl?.value || "").trim();
      const id =
        !selected || selected === NEW_PROFILE_ID
          ? NEW_PROFILE_ID
          : selected;
      openProfileEditor({
        profileId: id,
        tab: activeTab === "batch" ? "batch" : activeTab
      }).catch((err) => opts.setStatus?.(String(err?.message || err), "err"));
    });

    exportBtn?.addEventListener("click", () => {
      exportCurrent().catch((err) => {
        setSaveStatus(String(err?.message || err), { ok: false });
      });
    });

    importBtn?.addEventListener("click", () => importFileEl?.click());
    importFileEl?.addEventListener("change", () => {
      const file = importFileEl.files?.[0];
      importFileEl.value = "";
      if (!file) return;
      importFile(file).catch((err) => setSaveStatus(String(err?.message || err), { ok: false }));
    });

    deleteBtn?.addEventListener("click", async () => {
      const id = selectEl?.value;
      const selected = profilesCache.find((p) => p.id === id);
      if (!selected || selected.builtin) return;
      if (
        !(await confirmDialog({
          title: "Delete person?",
          message: `"${selected.label}" will be removed permanently.`,
          confirmText: "Delete",
          danger: true
        }))
      )
        return;
      await deleteCustomProfile(id);
      await setActivePersonId(DEFAULT_PROFILE_ID);
      await refreshAndSelect(DEFAULT_PROFILE_ID);
      await loadById(selectEl.value);
      setSaveStatus(`Deleted ${selected.label}`, { ok: true });
      opts.onSaved?.({ id: DEFAULT_PROFILE_ID, label: "default" });
    });

    roleTrackSelectEl?.addEventListener("change", () => {
      const isNew = !editingPersonId || selectEl?.value === NEW_PROFILE_ID;
      if (!isNew || roleTrackSelectEl.disabled) {
        applyRoleTrackSelectState(roleTrackSelectEl, {
          track: activeRoleTrack,
          locked: true
        });
        return;
      }
      const track = normalizeRoleTrackId(roleTrackSelectEl.value);
      if (track === activeRoleTrack) return;
      const previousTrack = activeRoleTrack;
      setActiveRoleTrackUi(track, { locked: false });
      applyTrackPrompts(track, previousTrack);
    });

    formRoot?.querySelector("#detectRequiredExperience")?.addEventListener("click", () => {
      const prompt = formRoot.querySelector("#personResumePrompt")?.value || "";
      const resume = formRoot.querySelector("#personMasterResume")?.value || "";
      const fromPrompt = parseRequiredExperienceFromPrompt(prompt);
      const detected = fromPrompt.length ? fromPrompt : parseEmployersFromResume(resume);
      if (!detected.length) {
        setSaveStatus("No employers detected.", { ok: false });
        return;
      }
      const el = formRoot.querySelector("#personRequiredExperience");
      if (el) el.value = requiredExperienceToText(detected);
      setSaveStatus(`Detected ${detected.length} employer(s).`, { ok: true });
    });
  }

  return {
    open,
    close,
    startNew,
    refreshAndSelect,
    setPanelOpen,
    isOpen: () => isOpen
  };
}
