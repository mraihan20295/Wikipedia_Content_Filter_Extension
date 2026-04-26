(async function initOptions() {
  "use strict";

  const { SURFACES, sanitizeRule, validateRule, cryptoId, normalizeText } = globalThis.WikiFilterRules;
  const { getRules, setRules, getOptionsLock, setOptionsLock } = globalThis.WikiFilterStorage;
  const elements = {
    form: document.querySelector("#ruleForm"),
    ruleId: document.querySelector("#ruleId"),
    primary: document.querySelector("#primary"),
    secondary: document.querySelector("#secondary"),
    surfaceTitle: document.querySelector("#surfaceTitle"),
    surfaceInfobox: document.querySelector("#surfaceInfobox"),
    surfaceCaptions: document.querySelector("#surfaceCaptions"),
    enabled: document.querySelector("#enabled"),
    autoPluralize: document.querySelector("#autoPluralize"),
    resetForm: document.querySelector("#resetForm"),
    status: document.querySelector("#status"),
    rulesBody: document.querySelector("#rulesBody"),
    emptyState: document.querySelector("#emptyState"),
    filterRules: document.querySelector("#filterRules"),
    exportRules: document.querySelector("#exportRules"),
    importRules: document.querySelector("#importRules"),
    bulkKeywords: document.querySelector("#bulkKeywords"),
    bulkAddRules: document.querySelector("#bulkAddRules"),
    clearBulk: document.querySelector("#clearBulk"),
    lockStatus: document.querySelector("#lockStatus"),
    lockToggle: document.querySelector("#lockToggle"),
    changePassword: document.querySelector("#changePassword"),
    removePassword: document.querySelector("#removePassword"),
    unlockDialog: document.querySelector("#unlockDialog"),
    unlockForm: document.querySelector("#unlockForm"),
    unlockTitle: document.querySelector("#unlockTitle"),
    unlockHelp: document.querySelector("#unlockHelp"),
    passwordRow: document.querySelector("#passwordRow"),
    passwordLabel: document.querySelector("#passwordLabel"),
    unlockPassword: document.querySelector("#unlockPassword"),
    confirmPasswordRow: document.querySelector("#confirmPasswordRow"),
    confirmPassword: document.querySelector("#confirmPassword"),
    unlockError: document.querySelector("#unlockError"),
    cancelUnlock: document.querySelector("#cancelUnlock"),
    submitUnlock: document.querySelector("#submitUnlock")
  };
  let rules = await getRules();
  let lock = await getOptionsLock();
  let unlocked = false;
  let dialogMode = "unlock";

  render();
  resetForm();
  applyLockState();

  elements.form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const isEditing = Boolean(elements.ruleId.value);
    if (isEditing && !requireUnlocked()) return;

    const candidate = readForm();
    const { rule, errors } = validateRule(candidate);
    if (errors.length) {
      setStatus(errors.join(" "), true);
      return;
    }
    if (isDuplicateRule(rule, rule.id)) {
      setStatus("Duplicate rule already exists.", true);
      return;
    }

    const index = rules.findIndex((item) => item.id === rule.id);
    if (index >= 0) rules[index] = rule;
    else rules.unshift(rule);
    await persist("Rule saved.");
    resetForm();
  });

  elements.resetForm.addEventListener("click", resetForm);
  elements.filterRules.addEventListener("input", render);
  elements.exportRules.addEventListener("click", exportRules);
  elements.importRules.addEventListener("change", importRules);
  elements.bulkAddRules.addEventListener("click", bulkAddRules);
  elements.clearBulk.addEventListener("click", () => {
    elements.bulkKeywords.value = "";
    elements.bulkKeywords.focus();
  });
  elements.lockToggle.addEventListener("click", toggleLock);
  elements.changePassword.addEventListener("click", openChangePasswordDialog);
  elements.removePassword.addEventListener("click", openRemovePasswordDialog);
  elements.cancelUnlock.addEventListener("click", () => elements.unlockDialog.close());
  elements.unlockForm.addEventListener("submit", unlockOrSetPassword);

  function readForm() {
    return {
      id: elements.ruleId.value || cryptoId(),
      enabled: elements.enabled.checked,
      label: "",
      primary: elements.primary.value,
      secondary: elements.secondary.value,
      surfaces: getSelectedSurfaces(),
      autoPluralize: elements.autoPluralize.checked,
      caseSensitive: false
    };
  }

  function fillForm(rule) {
    if (!requireUnlocked()) return;
    const clean = sanitizeRule(rule);
    elements.ruleId.value = clean.id;
    elements.primary.value = clean.primary;
    elements.secondary.value = clean.secondary;
    elements.surfaceTitle.checked = clean.surfaces.includes(SURFACES.TITLE);
    elements.surfaceInfobox.checked = clean.surfaces.includes(SURFACES.INFOBOX);
    elements.surfaceCaptions.checked = clean.surfaces.includes(SURFACES.CAPTIONS);
    elements.enabled.checked = clean.enabled;
    elements.autoPluralize.checked = clean.autoPluralize;
    elements.primary.focus();
  }

  function resetForm() {
    elements.ruleId.value = "";
    elements.primary.value = "";
    elements.secondary.value = "";
    elements.surfaceTitle.checked = true;
    elements.surfaceInfobox.checked = true;
    elements.surfaceCaptions.checked = true;
    elements.enabled.checked = true;
    elements.autoPluralize.checked = true;
  }

  async function persist(message) {
    await setRules(rules);
    render();
    setStatus(message, false);
  }

  function render() {
    const query = elements.filterRules.value.trim().toLowerCase();
    const visibleRules = rules.filter((rule) => {
      const text = [rule.primary, rule.secondary, (rule.surfaces || []).join(" ")].join(" ").toLowerCase();
      return !query || text.includes(query);
    });

    elements.rulesBody.replaceChildren();
    visibleRules.forEach((rule) => elements.rulesBody.append(createRow(sanitizeRule(rule))));
    elements.emptyState.classList.toggle("is-visible", visibleRules.length === 0);
    applyLockState();
  }

  function createRow(rule) {
    const row = document.createElement("tr");
    row.append(
      cell(rule.enabled ? "Yes" : "No"),
      cell(rule.primary),
      cell(rule.secondary || "-"),
      cell(rule.surfaces.join(", ")),
      cell(rule.autoPluralize ? "Yes" : "No"),
      actionCell(rule)
    );
    return row;
  }

  function cell(text) {
    const td = document.createElement("td");
    td.textContent = text;
    return td;
  }

  function actionCell(rule) {
    const td = document.createElement("td");
    td.className = "actions-cell";

    const edit = actionButton("Edit", () => fillForm(rule));
    const toggle = actionButton(rule.enabled ? "Disable" : "Enable", async () => {
      if (!requireUnlocked()) return;
      rules = rules.map((item) => item.id === rule.id ? { ...item, enabled: !rule.enabled } : item);
      await persist(rule.enabled ? "Rule disabled." : "Rule enabled.");
    });
    const remove = actionButton("Delete", async () => {
      if (!requireUnlocked()) return;
      rules = rules.filter((item) => item.id !== rule.id);
      await persist("Rule deleted.");
    });

    td.append(edit, " ", toggle, " ", remove);
    return td;
  }

  function actionButton(text, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text;
    button.dataset.requiresUnlock = "true";
    button.addEventListener("click", onClick);
    return button;
  }

  function exportRules() {
    const blob = new Blob([JSON.stringify({ rules }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "wikipedia-content-filter-rules.json";
    link.click();
    URL.revokeObjectURL(url);
    setStatus("Rules exported.", false);
  }

  async function importRules(event) {
    const [file] = event.target.files;
    event.target.value = "";
    if (!file) return;
    if (!requireUnlocked()) return;

    try {
      const parsed = JSON.parse(await file.text());
      const imported = Array.isArray(parsed) ? parsed : parsed.rules;
      if (!Array.isArray(imported)) throw new Error("Import must contain a rules array.");

      const cleaned = [];
      for (const rawRule of imported) {
        const result = validateRule(rawRule);
        if (result.errors.length) throw new Error(result.errors.join(" "));
        if (cleaned.some((rule) => ruleKey(rule) === ruleKey(result.rule))) {
          throw new Error(`Duplicate import rule: ${describeRule(result.rule)}`);
        }
        cleaned.push(result.rule);
      }

      rules = cleaned;
      await persist("Rules imported.");
      resetForm();
    } catch (error) {
      setStatus(`Import failed: ${error.message}`, true);
    }
  }

  async function bulkAddRules() {
    const lines = elements.bulkKeywords.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (!lines.length) {
      setStatus("Add at least one keyword line.", true);
      return;
    }

    const surfaces = getSelectedSurfaces();
    const newRules = [];
    for (const line of lines) {
      const [primary, ...secondaryParts] = line.split(",");
      const candidate = {
        id: cryptoId(),
        enabled: elements.enabled.checked,
        label: "",
        primary: primary.trim(),
        secondary: secondaryParts.join(",").trim(),
        surfaces,
        autoPluralize: elements.autoPluralize.checked,
        caseSensitive: false
      };
      const { rule, errors } = validateRule(candidate);
      if (errors.length) {
        setStatus(`Bulk add failed on "${line}": ${errors.join(" ")}`, true);
        return;
      }
      if (isDuplicateRule(rule) || newRules.some((item) => ruleKey(item) === ruleKey(rule))) {
        setStatus(`Duplicate rule skipped: ${describeRule(rule)}`, true);
        return;
      }
      newRules.push(rule);
    }

    rules = [...newRules, ...rules];
    elements.bulkKeywords.value = "";
    await persist(`${newRules.length} rule${newRules.length === 1 ? "" : "s"} added.`);
  }

  function getSelectedSurfaces() {
    const surfaces = [];
    if (elements.surfaceTitle.checked) surfaces.push(SURFACES.TITLE);
    if (elements.surfaceInfobox.checked) surfaces.push(SURFACES.INFOBOX);
    if (elements.surfaceCaptions.checked) surfaces.push(SURFACES.CAPTIONS);
    return surfaces;
  }

  function isDuplicateRule(rule, ignoreId = "") {
    const key = ruleKey(rule);
    return rules.some((item) => item.id !== ignoreId && ruleKey(item) === key);
  }

  function ruleKey(rule) {
    const clean = sanitizeRule(rule);
    return [
      normalizeText(clean.primary).toLowerCase(),
      normalizeText(clean.secondary).toLowerCase(),
      clean.surfaces.slice().sort().join("|")
    ].join("::");
  }

  function describeRule(rule) {
    const clean = sanitizeRule(rule);
    return clean.secondary ? `${clean.primary}, ${clean.secondary}` : clean.primary;
  }

  function requireUnlocked() {
    const hasPassword = Boolean(lock && lock.hash && lock.salt);
    if (!hasPassword || unlocked) return true;
    openUnlockDialog();
    setStatus("Unlock settings before making changes.", true);
    return false;
  }

  function applyLockState() {
    const hasPassword = Boolean(lock && lock.hash && lock.salt);
    const isActionLocked = hasPassword && !unlocked;
    elements.lockStatus.textContent = !hasPassword ? "No password set" : unlocked ? "Unlocked" : "Locked";
    elements.lockStatus.classList.toggle("is-unlocked", unlocked);
    elements.lockStatus.classList.toggle("is-unset", !hasPassword);
    elements.lockToggle.textContent = !hasPassword ? "SET" : unlocked ? "OPEN" : "LOCK";
    elements.lockToggle.title = !hasPassword ? "Set password" : unlocked ? "Lock settings" : "Unlock settings";
    elements.lockToggle.setAttribute("aria-label", elements.lockToggle.title);
    elements.changePassword.disabled = !hasPassword || !unlocked;
    elements.removePassword.disabled = !hasPassword || !unlocked;

    document.querySelectorAll("[data-requires-unlock]").forEach((control) => {
      control.disabled = isActionLocked;
      control.title = isActionLocked ? "Unlock settings to use this action." : "";
    });
    elements.importRules.disabled = isActionLocked;
    elements.importRules.closest(".import-button").classList.toggle("is-disabled", isActionLocked);
  }

  function toggleLock() {
    if (unlocked) {
      unlocked = false;
      applyLockState();
      setStatus("Settings locked.", false);
      return;
    }
    openUnlockDialog();
  }

  function openUnlockDialog() {
    const hasPassword = Boolean(lock && lock.hash && lock.salt);
    dialogMode = hasPassword ? "unlock" : "set";
    elements.unlockTitle.textContent = hasPassword ? "Unlock settings" : "Set options password";
    elements.unlockHelp.textContent = hasPassword
      ? "Enter the options password to make changes."
      : "Create a password required for changing rules.";
    elements.passwordLabel.textContent = hasPassword ? "Password" : "New password";
    elements.submitUnlock.textContent = hasPassword ? "Unlock" : "Set password";
    elements.passwordRow.hidden = false;
    elements.confirmPasswordRow.hidden = hasPassword;
    elements.unlockPassword.value = "";
    elements.confirmPassword.value = "";
    elements.unlockError.textContent = "";
    elements.unlockDialog.showModal();
    elements.unlockPassword.focus();
  }

  function openChangePasswordDialog() {
    if (!requireUnlocked()) return;
    dialogMode = "change";
    elements.unlockTitle.textContent = "Change password";
    elements.unlockHelp.textContent = "Enter a new options password.";
    elements.passwordLabel.textContent = "New password";
    elements.submitUnlock.textContent = "Change password";
    elements.passwordRow.hidden = false;
    elements.confirmPasswordRow.hidden = false;
    elements.unlockPassword.value = "";
    elements.confirmPassword.value = "";
    elements.unlockError.textContent = "";
    elements.unlockDialog.showModal();
    elements.unlockPassword.focus();
  }

  function openRemovePasswordDialog() {
    if (!requireUnlocked()) return;
    dialogMode = "remove";
    elements.unlockTitle.textContent = "Remove password";
    elements.unlockHelp.textContent = "Remove the options password and leave settings editable without unlocking.";
    elements.submitUnlock.textContent = "Remove password";
    elements.passwordRow.hidden = true;
    elements.confirmPasswordRow.hidden = true;
    elements.unlockPassword.value = "";
    elements.confirmPassword.value = "";
    elements.unlockError.textContent = "";
    elements.unlockDialog.showModal();
    elements.submitUnlock.focus();
  }

  async function unlockOrSetPassword(event) {
    event.preventDefault();
    if (dialogMode === "remove") {
      lock = null;
      unlocked = false;
      await setOptionsLock(null);
      elements.unlockDialog.close();
      applyLockState();
      setStatus("Password removed.", false);
      return;
    }

    const password = elements.unlockPassword.value;
    if (!password) {
      elements.unlockError.textContent = "Password is required.";
      return;
    }

    if (dialogMode === "set" || !lock || !lock.hash || !lock.salt) {
      if (password.length < 4) {
        elements.unlockError.textContent = "Use at least 4 characters.";
        return;
      }
      if (password !== elements.confirmPassword.value) {
        elements.unlockError.textContent = "Passwords do not match.";
        return;
      }
      lock = await makeLock(password);
      await setOptionsLock(lock);
      unlocked = true;
      elements.unlockDialog.close();
      applyLockState();
      setStatus("Password set. Settings unlocked.", false);
      return;
    }

    if (dialogMode === "change") {
      if (password.length < 4) {
        elements.unlockError.textContent = "Use at least 4 characters.";
        return;
      }
      if (password !== elements.confirmPassword.value) {
        elements.unlockError.textContent = "Passwords do not match.";
        return;
      }
      lock = await makeLock(password);
      await setOptionsLock(lock);
      unlocked = true;
      elements.unlockDialog.close();
      applyLockState();
      setStatus("Password changed. Settings unlocked.", false);
      return;
    }

    if (await verifyPassword(password, lock)) {
      unlocked = true;
      elements.unlockDialog.close();
      applyLockState();
      setStatus("Settings unlocked.", false);
      return;
    }

    elements.unlockError.textContent = "Incorrect password.";
  }

  async function makeLock(password) {
    const salt = cryptoId();
    return {
      salt,
      hash: await hashPassword(password, salt)
    };
  }

  async function verifyPassword(password, currentLock) {
    return await hashPassword(password, currentLock.salt) === currentLock.hash;
  }

  async function hashPassword(password, salt) {
    const data = new TextEncoder().encode(`${salt}:${password}`);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  function setStatus(message, isError) {
    elements.status.textContent = message;
    elements.status.style.color = isError ? "#b91c1c" : "#166534";
  }
})();
