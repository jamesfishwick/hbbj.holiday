#!/bin/bash
# Run the Spotify matcher once, overnight, and stop scheduling itself when every
# year is done.
#
# Exists because a development-mode Spotify app caps searches per rolling 24-hour
# window well below a full pass, so matching every year takes more than one night.
# The matcher resumes on its own; this just gives it a nightly turn.
#
# Installed as a LaunchAgent. Logs to scripts/spotify/nightly.log.
#
# Nobody reads this log as it happens, so every failure path has to exit non-zero
# and say why. An exit 0 on a broken night is indistinguishable from a good one,
# and launchctl records only the status.

set -uo pipefail

# Derived from this script's own location, never hardcoded. It used to name the
# throwaway git worktree the branch was developed in, so the agent would have kept
# firing nightly against a path that stopped existing the moment that worktree was
# removed, failing before anything was logged and with nothing able to unload it.
# Set before anything shells out. Volta and Homebrew are not on a LaunchAgent's
# PATH, and this used to sit 33 lines below the first external command.
# ${HOME:-} rather than $HOME, because set -u is on and this is now the first
# expansion in the file: an environment without HOME would abort here, before
# $LOG exists, so the script could not log its own death.
export PATH="/opt/homebrew/bin:${HOME:-}/.volta/bin:/usr/bin:/bin:/usr/sbin:/sbin"

LABEL="holiday.spotify.nightly"
PLIST="${HOME:-}/Library/LaunchAgents/$LABEL.plist"

# Outside the repo, and set before anything that can fail. This used to be
# $REPO/scripts/spotify/nightly.log, which put the log inside the very checkout
# whose disappearance is the most likely failure, so the script could not record
# its own death. ~/Library/Logs is also where macOS expects an agent's log.
LOG="${HOME:-/tmp}/Library/Logs/holiday-spotify-nightly.log"
mkdir -p "$(dirname "$LOG")" 2>/dev/null

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(git -C "$SCRIPT_DIR" rev-parse --show-toplevel 2>/dev/null)"

if [ -z "$REPO" ] || [ ! -d "$REPO" ]; then
  {
    echo
    echo "=== $(date '+%Y-%m-%d %H:%M:%S') ==="
    echo "nightly-match: $SCRIPT_DIR is not inside a git worktree, refusing to run"
    echo "If this checkout was removed, re-point $PLIST at the merged repo or unload the agent:"
    echo "  launchctl bootout gui/\$(id -u)/$LABEL && rm -f $PLIST"
  } >>"$LOG"
  echo "nightly-match: $SCRIPT_DIR is not inside a git worktree, refusing to run" >&2
  exit 1
fi

cd "$REPO" || exit 1

# The single source for the scorer version is the matcher. It was retyped here and
# in create-playlists.mjs, so three copies could drift apart silently.
# POSIX BRE: \+ is a GNU extension, and BSD sed silently matches nothing with
# it, which made this return empty on every unattended run while working by hand
# in a shell that has gnu-sed ahead of /usr/bin.
SCORER_VERSION="$(sed -n 's/^const SCORER_VERSION = \([0-9][0-9]*\);.*/\1/p' scripts/spotify/match-tracks.mjs)"
if [ -z "$SCORER_VERSION" ]; then
  echo "nightly-match: could not read SCORER_VERSION from match-tracks.mjs" >>"$LOG"
  echo "nightly-match: could not read SCORER_VERSION from match-tracks.mjs" >&2
  exit 1
fi

{
  echo
  echo "=== $(date '+%Y-%m-%d %H:%M:%S') ==="
  echo "repo: $REPO  scorer: $SCORER_VERSION"
} >>"$LOG"

# Two nights must not overlap. A matcher that takes longer than a day, or one
# wedged on a retry, would otherwise have a second process writing the same
# spotify.json files.
LOCK="$REPO/scripts/spotify/.nightly.lock"
if [ -e "$LOCK" ] && kill -0 "$(cat "$LOCK" 2>/dev/null)" 2>/dev/null; then
  echo "another run is live (pid $(cat "$LOCK")), exiting" >>"$LOG"
  exit 1
fi
echo $$ >"$LOCK"
trap 'rm -f "$LOCK"' EXIT

# Missing credentials is the one thing here worth alerting on, so it is a failure
# and not "nothing to do".
if [ ! -f .env ]; then
  echo "no .env, so the matcher cannot run" >>"$LOG"
  echo "nightly-match: no .env in $REPO" >&2
  exit 1
fi

node --env-file=.env scripts/spotify/match-tracks.mjs >>"$LOG" 2>&1
matcher_status=$?
echo "matcher exit: $matcher_status" >>"$LOG"

# Count the years that still need a turn: a mix directory with tracks but no
# sidecar at the current scorer version. stderr is redirected too, because
# >>"$LOG" alone captured stdout and a throw here left `remaining` empty, which
# `[ "" = "0" ]` reads as "not finished" while the script still exited 0.
remaining=$(node -e '
const fs = require("node:fs");
const want = Number(process.argv[1]);
let n = 0;
for (const d of fs.readdirSync("content/mixes")) {
  if (d.startsWith(".")) continue;
  const md = `content/mixes/${d}/${d}.md`;
  const hasTracks =
    fs.existsSync(`content/mixes/${d}/${d}.m3u8`) ||
    (fs.existsSync(md) && fs.readFileSync(md, "utf8").includes("tracklist:"));
  if (!hasTracks) continue;
  const p = `content/mixes/${d}/spotify.json`;
  if (!fs.existsSync(p)) { n++; continue; }
  try {
    if (JSON.parse(fs.readFileSync(p, "utf8")).scorer !== want) n++;
  } catch { n++; }
}
console.log(n);
' "$SCORER_VERSION" 2>>"$LOG")

if ! [ "$remaining" -ge 0 ] 2>/dev/null; then
  echo "could not count the remaining years, got: '$remaining'" >>"$LOG"
  echo "nightly-match: the remaining-years count failed" >&2
  exit 1
fi
echo "years still to match: $remaining" >>"$LOG"

if [ "$remaining" != "0" ]; then
  # Still work to do, so report the matcher's own verdict for this night.
  exit "$matcher_status"
fi

# Every year carries a sidecar at the current scorer. That says nothing about
# whether those sidecars found anything, so check before claiming completion:
# a sidecar at the right version with zero matched rows used to satisfy this.
unmatched_years=$(node -e '
const fs = require("node:fs");
const empty = [];
for (const d of fs.readdirSync("content/mixes")) {
  if (d.startsWith(".")) continue;
  const p = `content/mixes/${d}/spotify.json`;
  if (!fs.existsSync(p)) continue;
  try {
    const s = JSON.parse(fs.readFileSync(p, "utf8"));
    if ((s.tracks || []).filter((t) => t.uri).length === 0) empty.push(d);
  } catch { empty.push(d); }
}
console.log(empty.join(","));
' 2>>"$LOG")

if [ -n "$unmatched_years" ]; then
  echo "every year is current but these matched nothing: $unmatched_years" >>"$LOG"
  echo "keeping $LABEL loaded so they get another turn" >>"$LOG"
  exit 1
fi

echo "all years matched, removing $LABEL" >>"$LOG"

# The plist goes FIRST, then the bootout, because bootout kills this process:
# it is the job launchd is being told to tear down. Measured 2026-12-06, when
# the previous order ran bootout, died inside it, and never reached the rm, so
# the agent unloaded but its plist survived to be re-bootstrapped at next login
# and run nightly forever. That is the outcome this whole exit condition exists
# to prevent.
#
# Checking bootout's status is therefore impossible from here, which is why the
# removal is ordered to be safe without it: if bootout fails, the plist is
# already gone and nothing re-registers the agent at next login.
if rm -f "$PLIST"; then
  echo "removed $PLIST" >>"$LOG"
else
  echo "could not remove $PLIST, leaving the agent loaded" >>"$LOG"
  echo "nightly-match: could not remove $PLIST" >&2
  exit 1
fi

echo "review with: node scripts/spotify/match-tracks.mjs --report" >>"$LOG"
echo "booting out $LABEL now, so this is the last line this run writes" >>"$LOG"
# Nothing may follow this. It terminates the caller.
exec launchctl bootout "gui/$(id -u)/$LABEL"
