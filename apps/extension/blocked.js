// Extension pages cannot run inline scripts, so this lives in its own file.
const domain = new URLSearchParams(location.search).get("domain");
if (domain) {
  document.getElementById("msg").textContent =
    `${domain} is paused during your focus session. One quiet block at a time.`;
}
document.getElementById("back").addEventListener("click", () => {
  if (history.length > 1) history.back();
  else window.close();
});
