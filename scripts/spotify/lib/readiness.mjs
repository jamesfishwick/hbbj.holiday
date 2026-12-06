// Whether a year is safe to publish. Pure, with no filesystem or network, for the
// same reason lib/match.mjs is: this is the decision that turns a one-way door,
// and it has to be checkable without an account.

// Each blocker carries a kind, because readiness used to be a COUNT of them:
// `found.length === 0 || (replace && found.length === 1)`. That waived whichever
// single blocker happened to be present, so a year scored by an older rule
// printed READY on the line directly above the reason it was not ready, and a
// year with no sidecar printed READY and then threw inside publish(), after the
// browser round trip that grants write access to the account.
export function blockersFor({ sidecar, playlistId, scorerVersion }) {
  if (sidecar === null || sidecar === undefined) {
    return [{ kind: 'no-sidecar', why: 'no spotify.json, run the matcher first' }];
  }

  const found = [];
  const tracks = Array.isArray(sidecar.tracks) ? sidecar.tracks : [];

  if (sidecar.scorer !== scorerVersion) {
    found.push({
      kind: 'scorer',
      why: `matched by scorer ${sidecar.scorer ?? 'unknown'}, current is ${scorerVersion}`,
    });
  }
  const unreviewed = tracks.filter((t) => t.confidence === 'weak').length;
  if (unreviewed > 0) {
    found.push({
      kind: 'weak',
      why: `${unreviewed} weak match(es) not reviewed, see spotify:report`,
    });
  }
  if (playlistId !== null && playlistId !== undefined) {
    found.push({
      kind: 'has-id',
      why: 'already has a playlist id, --replace to overwrite its tracks',
    });
  }
  if (tracks.filter((t) => t.uri).length === 0) {
    found.push({ kind: 'empty', why: 'no matched tracks' });
  }
  return found;
}

// Kinds the publisher can report, so a reader sees the whole set in one place:
// no-sidecar, unreadable, scorer, weak, has-id, empty.
//
// --replace waives one kind of blocker and nothing else. It is about reusing an
// id that is already embedded and shared, which is why it cannot stand in for
// having reviewed the matches or having scored them with the current rule.
export function isReady(blockers, replace) {
  if (blockers.length === 0) return true;
  return replace === true && blockers.every((b) => b.kind === 'has-id');
}
