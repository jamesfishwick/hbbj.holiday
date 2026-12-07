import { describe, expect, test } from '@jest/globals';
import { blockersFor, isReady } from '../../scripts/spotify/lib/readiness.mjs';

// Readiness used to be a COUNT of blockers: `blockers.length === 0 || (replace &&
// blockers.length === 1)`. That waived whichever single blocker happened to be
// present, so a year at the wrong scorer printed READY directly above the reason
// it was not ready, and a year with no sidecar printed READY and then died inside
// publish() after the OAuth round trip. These assert the decision reads the kinds.
const row = (...kinds) => kinds.map((kind) => ({ kind, why: kind }));

describe('blockersFor', () => {
  const SCORER = 2;
  const ok = {
    scorer: SCORER,
    tracks: [{ index: 0, uri: 'spotify:track:a', confidence: 'exact' }],
  };

  test('a current, reviewed, unpublished year has no blockers', () => {
    expect(blockersFor({ sidecar: ok, playlistId: null, scorerVersion: SCORER })).toEqual([]);
  });

  test('an absent sidecar is its own single blocker and stops there', () => {
    const found = blockersFor({ sidecar: null, playlistId: null, scorerVersion: SCORER });
    expect(found.map((b) => b.kind)).toEqual(['no-sidecar']);
  });

  test('names the scorer it was written by', () => {
    const found = blockersFor({
      sidecar: { ...ok, scorer: undefined },
      playlistId: null,
      scorerVersion: SCORER,
    });
    expect(found.map((b) => b.kind)).toEqual(['scorer']);
    expect(found[0].why).toContain('unknown');
    expect(found[0].why).toContain('current is 2');
  });

  test('counts unreviewed weak rows', () => {
    const found = blockersFor({
      sidecar: {
        scorer: SCORER,
        tracks: [
          { index: 0, uri: 'spotify:track:a', confidence: 'exact' },
          { index: 1, uri: null, confidence: 'weak' },
          { index: 2, uri: null, confidence: 'weak' },
        ],
      },
      playlistId: null,
      scorerVersion: SCORER,
    });
    expect(found.map((b) => b.kind)).toEqual(['weak']);
    expect(found[0].why).toContain('2 weak');
  });

  test('a year with zero matched tracks is blocked as empty', () => {
    const found = blockersFor({
      sidecar: { scorer: SCORER, tracks: [{ index: 0, uri: null, confidence: 'missing' }] },
      playlistId: null,
      scorerVersion: SCORER,
    });
    expect(found.map((b) => b.kind)).toContain('empty');
  });

  test('reports every blocker at once instead of the first', () => {
    const found = blockersFor({
      sidecar: { scorer: 1, tracks: [{ index: 0, uri: null, confidence: 'weak' }] },
      playlistId: 'abc123',
      scorerVersion: SCORER,
    });
    // Gathered before anything is created, which is the point of the function.
    expect(found.map((b) => b.kind).sort()).toEqual(['empty', 'has-id', 'scorer', 'weak']);
  });

  test('a reviewed row does not block, in either verdict', () => {
    // The publish gate counts `weak`, which is what an UNREVIEWED ambiguous row
    // reads. A reviewer's decision has to clear it in both directions: without
    // the refusing half, a correctly rejected non-match blocked its year forever.
    for (const verdict of ['promoted', 'rejected']) {
      const found = blockersFor({
        sidecar: {
          scorer: SCORER,
          tracks: [
            { index: 0, uri: 'spotify:track:a', confidence: 'exact' },
            {
              index: 1,
              uri: verdict === 'promoted' ? 'spotify:track:b' : null,
              confidence: verdict,
            },
          ],
        },
        playlistId: null,
        scorerVersion: SCORER,
      });
      expect(found.map((b) => b.kind)).toEqual([]);
    }
  });

  test('an unreviewed weak row still blocks', () => {
    const found = blockersFor({
      sidecar: {
        scorer: SCORER,
        tracks: [
          { index: 0, uri: 'spotify:track:a', confidence: 'exact' },
          { index: 1, uri: null, confidence: 'weak' },
        ],
      },
      playlistId: null,
      scorerVersion: SCORER,
    });
    expect(found.map((b) => b.kind)).toEqual(['weak']);
  });

  test('a sidecar with no tracks array does not throw', () => {
    expect(() =>
      blockersFor({ sidecar: { scorer: SCORER }, playlistId: null, scorerVersion: SCORER })
    ).not.toThrow();
  });
});

describe('isReady', () => {
  test('a year with no blockers is ready either way', () => {
    expect(isReady(row(), false)).toBe(true);
    expect(isReady(row(), true)).toBe(true);
  });

  test('--replace waives an existing playlist id', () => {
    expect(isReady(row('has-id'), false)).toBe(false);
    expect(isReady(row('has-id'), true)).toBe(true);
  });

  test.each([
    ['scorer'],
    ['weak'],
    ['no-sidecar'],
    ['empty'],
  ])('--replace does not waive a lone %s blocker', (kind) => {
    expect(isReady(row(kind), false)).toBe(false);
    // The old count-based rule returned true for every one of these.
    expect(isReady(row(kind), true)).toBe(false);
  });

  test('--replace does not waive a blocker sitting beside an id', () => {
    expect(isReady(row('has-id', 'scorer'), true)).toBe(false);
    expect(isReady(row('scorer', 'weak'), true)).toBe(false);
  });

  test('an id is still waived when it is the only kind present twice over', () => {
    // every() over one kind, so a repeated has-id stays ready.
    expect(isReady(row('has-id', 'has-id'), true)).toBe(true);
  });
});
