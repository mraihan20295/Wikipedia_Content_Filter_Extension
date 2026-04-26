(function initStorage(global) {
  "use strict";

  const RULES_KEY = "rules";
  const LOCK_KEY = "optionsLock";

  async function getRules() {
    const result = await chrome.storage.local.get({ [RULES_KEY]: [] });
    return Array.isArray(result[RULES_KEY]) ? result[RULES_KEY] : [];
  }

  async function setRules(rules) {
    await chrome.storage.local.set({ [RULES_KEY]: rules });
  }

  async function getOptionsLock() {
    const result = await chrome.storage.local.get({ [LOCK_KEY]: null });
    return result[LOCK_KEY];
  }

  async function setOptionsLock(lock) {
    await chrome.storage.local.set({ [LOCK_KEY]: lock });
  }

  global.WikiFilterStorage = {
    RULES_KEY,
    LOCK_KEY,
    getRules,
    setRules,
    getOptionsLock,
    setOptionsLock
  };
})(globalThis);
