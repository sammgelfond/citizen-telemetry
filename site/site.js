// The page works without this file: the buttons then open the releases page, and the voices stay silent.

const REPOSITORY = "sammgelfond/citizen-telemetry";
const DOWNLOADS = `https://github.com/${REPOSITORY}/releases/download/`;

/** Point the download buttons at the latest version's own files. */
async function showLatest() {
  const response = await fetch(`https://api.github.com/repos/${REPOSITORY}/releases/latest`);
  if (!response.ok) return;
  const release = await response.json();
  const file = (end) => release.assets.find((asset) => asset.name.endsWith(end) && asset.browser_download_url.startsWith(DOWNLOADS));
  const files = { setup: file("-setup.exe"), zip: file("-windows.zip") };
  for (const link of document.querySelectorAll("[data-download]")) {
    const found = files[link.dataset.download];
    if (found) link.href = found.browser_download_url;
  }
  if (files.setup) {
    const megabytes = Math.max(1, Math.round(files.setup.size / 1e6));
    document.getElementById("version").textContent = `Version ${release.tag_name.replace(/^v/, "")}, ${megabytes} MB`;
  }
}

showLatest().catch(() => {});

/** One voice at a time; a second press starts it again. */
const player = new Audio();
let playing = null;

function stopped() {
  playing?.classList.remove("playing");
  playing = null;
}

player.addEventListener("ended", stopped);

for (const button of document.querySelectorAll("[data-voice]")) {
  button.addEventListener("click", () => {
    stopped();
    playing = button;
    button.classList.add("playing");
    player.src = `voices/${button.dataset.voice}.mp3`;
    player.play().catch((problem) => {
      // Another press took over: that one is playing now.
      if (problem.name !== "AbortError") stopped();
    });
  });
}
