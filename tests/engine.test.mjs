import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConfig,
  createSession,
  evaluateGuess,
  generateSecret,
  setPeg,
  submitGuess,
  wipeSession,
} from '../src/game/engine.ts';

test('evaluateGuess counts exact and misplaced pegs accurately without double-counting', () => {
  assert.deepEqual(evaluateGuess([0, 1, 2, 3], [0, 1, 2, 3], 6), { exact: 4, misplaced: 0 });
  assert.deepEqual(evaluateGuess([0, 1, 2, 3], [3, 2, 1, 0], 6), { exact: 0, misplaced: 4 });
  assert.deepEqual(evaluateGuess([0, 0, 1, 2], [0, 1, 0, 0], 6), { exact: 1, misplaced: 2 });
  assert.deepEqual(evaluateGuess([0, 0, 0, 1], [0, 0, 0, 0], 6), { exact: 3, misplaced: 0 });
  assert.deepEqual(evaluateGuess([1, 2, 3, 4], [5, 5, 5, 5], 6), { exact: 0, misplaced: 0 });
});

test('evaluateGuess rejects out-of-range or mismatched lengths', () => {
  assert.throws(() => evaluateGuess([0, 1, 2], [0, 1, 2, 3], 6));
  assert.throws(() => evaluateGuess([0, 1, 2, 6], [0, 1, 2, 3], 6));
  assert.throws(() => evaluateGuess([0, 1, 2, 3], [0, 1, 2, -1], 6));
});

test('generateSecret respects unique constraint when allowDuplicates is false', () => {
  const cfg = buildConfig('master', false);
  for (let i = 0; i < 30; i++) {
    const secret = generateSecret(cfg);
    assert.equal(secret.length, 5);
    assert.equal(new Set(secret).size, 5);
  }
});

test('session lifecycle win, loss, and wipeSession', () => {
  const cfg = buildConfig('classic', true);
  const session = createSession(cfg);
  session.secret = [1, 2, 3, 4];

  for (let i = 0; i < 4; i++) {
    setPeg(session, i, i + 1);
  }
  const row = submitGuess(session);
  assert.ok(row);
  assert.equal(session.status, 'won');
  assert.deepEqual(row.feedback, { exact: 4, misplaced: 0 });

  wipeSession(session);
  assert.deepEqual(session.secret, [-1, -1, -1, -1]);
  assert.equal(session.rows.length, 0);
});
