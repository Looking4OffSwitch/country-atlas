import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

globalThis.localStorage = { getItem: () => null };
const atlas = await import('../dist/study.js');
const { replaceStudy, dateKey, retained, retentionDue, dueQuestions,
  makeSession, recordAnswer, finishSession } = atlas;

function makeReady(code, daysAgo = 7) {
  for (const mode of ['name', 'locate']) {
    atlas.study.cards[code + ':' + mode] = {
      level: 2, mistakes: 0, lastCorrect: dateKey(-daysAgo), due: dateKey(),
    };
  }
}

function complete(session, correctFor) {
  while (session.index < session.questions.length) {
    const question = session.questions[session.index];
    recordAnswer(session, correctFor(question));
    assert.equal(retained(question.code), false);
    session.index += 1;
    session.feedback = null;
  }
  finishSession(session);
}

beforeEach(() => replaceStudy());

test('legacy cards need seven days and a fresh check in each direction', () => {
  makeReady('COL', 6);
  assert.equal(retained('COL'), false);
  assert.equal(makeSession('retention'), null);
  makeReady('COL');
  assert.deepEqual(retentionDue().map(({ code }) => code), ['COL']);
  assert.equal(dueQuestions().length, 0);
  const session = makeSession('retention');
  assert.equal(session.exam, true);
  assert.deepEqual(session.questions.map(q => q.mode), ['name', 'locate']);
  complete(session, () => true);
  assert.equal(retained('COL'), true);
  assert.equal(atlas.study.results.retention.passed, 1);
});

test('one correct answer does not pass, and missed prompts return to spaced review', () => {
  makeReady('COL');
  complete(makeSession('retention'), ({ mode }) => mode === 'locate');
  assert.equal(retained('COL'), false);
  assert.equal(atlas.study.results.retention.passed, 0);
  assert.equal(atlas.study.cards['COL:name'].due, dateKey(1));
  assert.equal(retentionDue().length, 0);
});

test('new practice postpones the check and invalidates a previously opened check', () => {
  makeReady('COL');
  const check = makeSession('retention');
  const practice = { id: 'baseline', exam: false, questions: [{ code: 'COL', mode: 'locate' }],
    index: 0, correct: 0, misses: [], feedback: null };
  recordAnswer(practice, true);
  complete(check, () => true);
  assert.equal(retained('COL'), false);
  assert.equal(atlas.study.results.retention.passed, 0);
  assert.equal(retentionDue().length, 0);
});

test('a later miss clears retention and preserves per-country independence', () => {
  for (const code of ['COL', 'BRA']) makeReady(code);
  complete(makeSession('retention'), () => true);
  recordAnswer({ id: 'baseline', exam: false, questions: [{ code: 'COL', mode: 'name' }],
    index: 0, correct: 0, misses: [], feedback: null }, false);
  assert.equal(retained('COL'), false);
  assert.equal(retained('BRA'), true);
});
