let selectedMinutes = 25;
let currentDomains = [];

const statusEl = document.getElementById("status");
const startBtn = document.getElementById("startBtn");
const domainInput = document.getElementById("domainInput");
const addBtn = document.getElementById("addBtn");
const domainList = document.getElementById("domainList");

function render(state) {
  currentDomains = state.domains || [];
  if (state.active && state.endsAt > Date.now()) {
    const mins = Math.max(1, Math.ceil((state.endsAt - Date.now()) / 60_000));
    statusEl.textContent = `Shield active · ${mins}m remaining`;
    startBtn.textContent = "End session";
    startBtn.className = "danger";
    startBtn.dataset.mode = "stop";
  } else {
    statusEl.textContent = "Ready to focus";
    startBtn.textContent = `Focus ${selectedMinutes}m`;
    startBtn.className = "primary";
    startBtn.dataset.mode = "start";
  }

  domainList.innerHTML = "";
  for (const domain of currentDomains) {
    const li = document.createElement("li");
    const span = document.createElement("span");
    span.textContent = domain;
    const del = document.createElement("button");
    del.textContent = "×";
    del.className = "secondary";
    del.style.padding = "2px 7px";
    del.onclick = () => {
      const next = currentDomains.filter((d) => d !== domain);
      chrome.runtime.sendMessage({ type: "SET_DOMAINS", domains: next }, render);
    };
    li.append(span, del);
    domainList.append(li);
  }
}

document.querySelectorAll("button[data-min]").forEach((btn) => {
  btn.addEventListener("click", () => {
    selectedMinutes = Number(btn.dataset.min);
    if (startBtn.dataset.mode !== "stop") {
      startBtn.textContent = `Focus ${selectedMinutes}m`;
    }
  });
});

startBtn.addEventListener("click", () => {
  if (startBtn.dataset.mode === "stop") {
    chrome.runtime.sendMessage({ type: "STOP" }, render);
  } else {
    chrome.runtime.sendMessage({ type: "START", minutes: selectedMinutes }, render);
  }
});

addBtn.addEventListener("click", () => {
  const val = domainInput.value.trim();
  if (!val) return;
  domainInput.value = "";
  chrome.runtime.sendMessage(
    { type: "SET_DOMAINS", domains: [...currentDomains, val] },
    render,
  );
});

chrome.runtime.sendMessage({ type: "GET_STATE" }, render);
