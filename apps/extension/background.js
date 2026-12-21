const DEFAULT_DOMAINS = [
  "instagram.com",
  "tiktok.com",
  "x.com",
  "twitter.com",
  "reddit.com",
  "youtube.com",
];

const ALARM_END = "fenced-session-end";
const MAX_RULES = 100;

/** Bare hostname, or "" when the text is not one: a bad rule rejects the whole set. */
function normalizeDomain(raw) {
  const host = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#:]/)[0];
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? host : "";
}

async function getState() {
  const stored = await chrome.storage.local.get({
    active: false,
    endsAt: 0,
    domains: DEFAULT_DOMAINS,
    shieldMessage: "",
  });
  if (stored.active && stored.endsAt > 0 && Date.now() >= stored.endsAt) {
    await stopSession();
    return { ...stored, active: false, endsAt: 0 };
  }
  return stored;
}

async function syncBlockingRules(active, domains) {
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existing.map((r) => r.id);

  const addRules = [];
  if (active) {
    const clean = [...new Set(domains.map(normalizeDomain).filter(Boolean))].slice(0, MAX_RULES);
    clean.forEach((domain, idx) => {
      addRules.push({
        id: idx + 1,
        priority: 1,
        action: {
          type: "redirect",
          redirect: { extensionPath: `/blocked.html?domain=${encodeURIComponent(domain)}` },
        },
        condition: {
          urlFilter: `||${domain}^`,
          resourceTypes: ["main_frame"],
        },
      });
    });
  }

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds,
    addRules,
  });
}

async function startSession(minutes) {
  const state = await getState();
  const durationMs = Math.max(1, Number(minutes) || 25) * 60_000;
  const endsAt = Date.now() + durationMs;
  await chrome.storage.local.set({ active: true, endsAt });
  await chrome.alarms.create(ALARM_END, { when: endsAt });
  await syncBlockingRules(true, state.domains);
  return { active: true, endsAt, domains: state.domains };
}

async function stopSession() {
  await chrome.alarms.clear(ALARM_END);
  await chrome.storage.local.set({ active: false, endsAt: 0 });
  await syncBlockingRules(false, []);
  return { active: false, endsAt: 0 };
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_END) {
    void stopSession();
  }
});

// Blocking rules outlive a browser restart but alarms may not, so an ended
// session is cleared and a running one gets its alarm back.
chrome.runtime.onStartup.addListener(() => {
  void getState().then((state) => {
    if (state.active) return chrome.alarms.create(ALARM_END, { when: state.endsAt });
  });
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    if (msg.type === "GET_STATE") {
      sendResponse(await getState());
    } else if (msg.type === "START") {
      sendResponse(await startSession(msg.minutes));
    } else if (msg.type === "STOP") {
      sendResponse(await stopSession());
    } else if (msg.type === "SET_DOMAINS") {
      const domains = [...new Set((msg.domains || []).map(normalizeDomain).filter(Boolean))];
      await chrome.storage.local.set({ domains });
      const state = await getState();
      await syncBlockingRules(state.active, domains);
      sendResponse({ ...state, domains });
    }
  })();
  return true;
});
