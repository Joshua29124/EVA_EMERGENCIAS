(function () {
  let api = null;
  let initialized = false;
  let fallback = false;

  function findAPI(win) {
    let attempts = 0;
    while (win && attempts < 12) {
      try { if (win.API) return win.API; } catch (_) {}
      if (win.parent === win) break;
      win = win.parent;
      attempts++;
    }
    try {
      if (window.opener) return findAPI(window.opener);
    } catch (_) {}
    return null;
  }

  function init() {
    api = findAPI(window);
    if (!api) {
      fallback = true;
      return false;
    }
    initialized = api.LMSInitialize("") === "true";
    return initialized;
  }

  function get(name) {
    if (fallback) return localStorage.getItem(`scorm.${name}`) || "";
    if (!initialized) return "";
    return api.LMSGetValue(name) || "";
  }

  function set(name, value) {
    const text = String(value);
    if (fallback) {
      localStorage.setItem(`scorm.${name}`, text);
      return true;
    }
    if (!initialized) return false;
    return api.LMSSetValue(name, text) === "true";
  }

  function commit() {
    if (fallback) return true;
    return initialized && api.LMSCommit("") === "true";
  }

  function finish() {
    if (fallback || !initialized) return true;
    commit();
    const result = api.LMSFinish("") === "true";
    initialized = false;
    return result;
  }

  function recordInteraction(index, question, selected, correct) {
    const base = `cmi.interactions.${index}`;
    set(`${base}.id`, question.id);
    set(`${base}.type`, "choice");
    set(`${base}.student_response`, String(selected));
    set(`${base}.correct_responses.0.pattern`, String(question.answer));
    set(`${base}.result`, correct ? "correct" : "wrong");
    set(`${base}.weighting`, 1);
  }

  window.SCORM = { init, get, set, commit, finish, recordInteraction, isOffline: () => fallback };
})();
