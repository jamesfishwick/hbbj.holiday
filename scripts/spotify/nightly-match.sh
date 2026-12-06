#!/bin/bash
# Run the Spotify matcher once, overnight, and stop scheduling itself when every
# year is done.
#
# Exists because a development-mode Spotify app caps the daily search quota well
# below a full pass, so matching 18 years takes more than one night. The matcher
# resumes on its own; this just gives it a nightly turn and gets out of the way.
#
# Installed as a LaunchAgent. Logs to scripts/spotify/nightly.log.

set -uo pipefail

REPO="/Users/jamesfishwick/Workspace/personal/hbbj.holiday-dual-players"
LABEL="holiday.spotify.nightly"
LOG="$REPO/scripts/spotify/nightly.log"
SCORER_VERSION=2

cd "$REPO" || exit 1

{
  echo
  echo "=== $(date '+%Y-%m-%d %H:%M:%S') ==="
} >>"$LOG"

if [ ! -f .env ]; then
  echo "no .env, nothing to do" >>"$LOG"
  exit 0
fi

# Volta and Homebrew are not on a LaunchAgent's PATH.
export PATH="/opt/homebrew/bin:$HOME/.volta/bin:/usr/bin:/bin:/usr/sbin:/sbin"

node --env-file=.env scripts/spotify/match-tracks.mjs >>"$LOG" 2>&1
echo "matcher exit: $?" >>"$LOG"

# Count the years that still need a turn: a mix directory with tracks but no
# sidecar at the current scorer version.
remaining=$(node -e '
const fs = require("node:fs");
const want = Number(process.argv[1]);
let n = 0;
for (const d of fs.readdirSync("content/mixes")) {
  if (d.startsWith(".")) continue;
  const hasTracks =
    fs.existsSync(`content/mixes/${d}/${d}.m3u8`) ||
    fs.readFileSync(`content/mixes/${d}/${d}.md`, "utf8").includes("tracklist:");
  if (!hasTracks) continue;
  const p = `content/mixes/${d}/spotify.json`;
  if (!fs.existsSync(p)) { n++; continue; }
  try {
    if (JSON.parse(fs.readFileSync(p, "utf8")).scorer !== want) n++;
  } catch { n++; }
}
console.log(n);
' "$SCORER_VERSION")

echo "years still to match: $remaining" >>"$LOG"

if [ "$remaining" = "0" ]; then
  echo "all years matched, unloading $LABEL" >>"$LOG"
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null
  rm -f "$HOME/Library/LaunchAgents/$LABEL.plist"
  echo "removed the LaunchAgent; review with: pnpm spotify:report" >>"$LOG"
fi
