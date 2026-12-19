# Security

Citizen Telemetry runs a small web server on your PC, can let a paired phone in on your Wi-Fi,
presses keys in Star Citizen when you press a button, and updates itself from this GitHub page.
If you find a way to misuse any of that, please tell us privately first.

## Report a problem privately

Use **Security → Report a vulnerability** on this repository. Please do not open a public issue
for it. Include the app version (⚙ SETTINGS → UPDATES), what an attacker could do, and the steps.

You will get an answer within a few days. Fixes ship as a new version, which installed copies
offer through their usual update strip.

## What is in scope

- The local server: requests from other websites or other devices getting through, reading or
  changing settings, pressing keys.
- Phone access: pairing, the pairing code, a phone doing what only the PC may do.
- Updates: a download that is not the published one being installed, or files written outside
  the app's folder.
- Files the app reads or writes: game files changed (they must stay read only), panel, template
  or sound files that do harm when imported.

## Supported versions

Only the newest version gets fixes. The app checks for it on its own unless you turned that off.
