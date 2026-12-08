import { confusionCodes, countryCodes, lessonByCountry } from './curriculum.js';
import { emptyStudy, isStudy } from './progress-state.js';

const storageKey = 'country-atlas-course-v1';
const intervals = [1, 2, 4, 7, 16, 30, 60];
export const modes = ['locate', 'name'];

export function loadGuestStudy() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey));
    if (isStudy(stored)) return { ...emptyStudy(), ...stored };
  } catch (error) {
    console.warn('Could not read study progress', error);
  }
  return emptyStudy();
}

export let study = loadGuestStudy();

export function replaceStudy(value) {
  study = isStudy(value) ? { ...emptyStudy(), ...value } : emptyStudy();
}

export function saveStudy() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(study));
    return true;
  } catch (error) {
    console.warn('Could not save study progress', error);
    return false;
  }
}

export function dateKey(daysFromNow = 0, date = new Date()) {
  date.setDate(date.getDate() + daysFromNow);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(part => String(part).padStart(2, '0')).join('-');
}

function shuffled(values) {
  const copy = [...values];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}

function question(code, mode) {
  return { code, mode, retry: false };
}

function paired(codes, order = modes) {
  return order.flatMap(mode => shuffled(codes).map(code => question(code, mode)));
}

function mixed(codes) {
  return shuffled(codes).map((code, index) => question(code, modes[index % 2]));
}

export function cardKey(code, mode) {
  return `${code}:${mode}`;
}

export function dueQuestions() {
  const today = dateKey();
  const waitingForCheck = new Set(retentionDue(today).map(({ code }) => code));
  return Object.entries(study.cards)
    .filter(([key, card]) => card.due <= today && !waitingForCheck.has(key.split(':')[0]))
    .sort((a, b) => a[1].due.localeCompare(b[1].due) || b[1].mistakes - a[1].mistakes)
    .map(([key]) => question(...key.split(':')));
}

export function practiced(code) {
  return modes.some(mode => Boolean(study.cards[cardKey(code, mode)]));
}

export function retained(code) {
  return Boolean(study.retention[code]?.passed);
}

export function retentionDue(today = dateKey()) {
  return countryCodes.flatMap(code => {
    if (retained(code)) return [];
    const history = study.retention[code];
    const cards = modes.map(mode => study.cards[cardKey(code, mode)]);
    const validDate = date => /^\d{4}-\d{2}-\d{2}$/.test(date);
    if (modes.some((mode, index) => !validDate(history?.[mode] ?? cards[index]?.lastCorrect))) return [];
    const legacyPractice = cards.map(card => card?.level === 0 && validDate(card.due)
      ? dateKey(-1, new Date(`${card.due}T12:00:00`)) : card?.lastCorrect);
    const lastPractice = [...legacyPractice, history?.lastPractice].filter(validDate).sort().at(-1);
    const due = dateKey(7, new Date(`${lastPractice}T12:00:00`));
    return due <= today ? [{ code, lastPractice, due }] : [];
  }).sort((a, b) => a.due.localeCompare(b.due));
}

function weakness(code) {
  const baselineMiss = study.results.baseline?.misses.some(entry => entry.code === code) ? 2 : 0;
  return modes.reduce((total, mode) => {
    const card = study.cards[cardKey(code, mode)];
    if (!card) return total + 3;
    return total + card.mistakes + (card.level === 0 ? 2 : 0);
  }, baselineMiss);
}

function prioritized(codes) {
  return shuffled(codes).sort((a, b) => weakness(b) - weakness(a));
}

function worldSample(perRegion, prioritize) {
  const regions = new Set(countryCodes.map(code => lessonByCountry[code].region));
  return [...regions].flatMap(region => {
    const codes = countryCodes.filter(code => lessonByCountry[code].region === region);
    return (prioritize ? prioritized(codes) : shuffled(codes)).slice(0, perRegion);
  });
}

function scheduledLesson(lesson) {
  if (lesson.kind === 'learn') return paired(lesson.codes);
  if (lesson.codes.length) return mixed(lesson.codes);
  if (lesson.day === 28) {
    const weakest = prioritized(countryCodes).slice(0, 10);
    return mixed([...new Set([...confusionCodes, ...weakest])]);
  }
  return mixed(worldSample(9, true));
}

export function makeSession(id, lesson) {
  const retention = id === 'retention' ? retentionDue().slice(0, 20) : null;
  const exam = id.startsWith('final-') || id === 'retention';
  let questions;
  if (retention) {
    questions = paired(retention.map(({ code }) => code), ['name', 'locate']);
  } else if (exam) {
    const mode = id.slice(6);
    questions = shuffled(countryCodes).map(code => question(code, mode));
  } else if (id === 'baseline') {
    questions = mixed(worldSample(5, false));
  } else if (id === 'review') {
    questions = dueQuestions().slice(0, 40);
  } else if (id === 'corrections') {
    const misses = modes.flatMap(mode => study.results[`final-${mode}`]?.misses ?? []);
    questions = shuffled(misses.map(({ code, mode }) => question(code, mode)));
  } else {
    questions = scheduledLesson(lesson);
  }

  if (!questions.length) return null;
  return { id, exam, questions, total: questions.length, index: 0, correct: 0, misses: [], feedback: null,
    ...(retention ? { retention } : {}) };
}

export function recordAnswer(session, correct, selection) {
  const entry = session.questions[session.index];
  if (session.feedback) return;
  if (!entry.retry) {
    if (correct) session.correct += 1;
    else session.misses.push({ code: entry.code, mode: entry.mode });
  }

  if (session.id !== 'retention' && session.id !== 'baseline') {
    updateCard(entry, correct);
  }
  if (session.id !== 'retention') markPractice(entry, correct);
  if (!correct && !entry.retry && !session.exam && session.id !== 'baseline') {
    const retryIndex = Math.min(session.index + 5, session.questions.length);
    session.questions.splice(retryIndex, 0, { ...entry, retry: true });
  }
  session.feedback = { correct, selection };
}

function markPractice({ code, mode }, correct) {
  const today = dateKey();
  study.retention[code] = {
    ...study.retention[code], lastPractice: today, passed: correct && retained(code),
    ...(correct ? { [mode]: today } : {}),
  };
}

function updateCard(entry, correct) {
  const key = cardKey(entry.code, entry.mode);
  const card = study.cards[key] ?? { level: 0, mistakes: 0, due: dateKey(), lastCorrect: '' };
  const today = dateKey();
  if (!correct) {
    card.level = 0;
    card.mistakes += 1;
    card.due = dateKey(1);
  } else if (card.lastCorrect !== today && card.due <= today) {
    card.due = dateKey(intervals[Math.min(card.level, intervals.length - 1)]);
    card.level += 1;
    card.lastCorrect = today;
  }
  study.cards[key] = card;
}

export function processedCount(session) {
  return session.questions.slice(0, session.index).filter(item => !item.retry).length;
}

export function finishSession(session) {
  const { id, correct, total, misses } = session;
  study.results[id] = { correct, total, misses, date: dateKey() };
  delete study.sessions[id];
  if (id === 'retention') {
    const eligible = new Map(retentionDue().map(entry => [entry.code, entry.lastPractice]));
    let passed = 0;
    for (const { code, lastPractice } of session.retention) {
      if (eligible.get(code) !== lastPractice) continue;
      const missedModes = new Set(misses.filter(entry => entry.code === code).map(entry => entry.mode));
      for (const mode of modes) updateCard(question(code, mode), !missedModes.has(mode));
      study.retention[code] = { ...study.retention[code], lastPractice: dateKey(), passed: missedModes.size === 0 };
      if (!missedModes.size) passed += 1;
    }
    study.results[id].passed = passed;
    study.results[id].countries = session.retention.length;
  }
  if (id.startsWith('day-')) study.completed[id.slice(4)] = dateKey();
  if (id.startsWith('final-')) {
    const mode = id.slice(6);
    study.finalBest[mode] = Math.max(correct, study.finalBest[mode] ?? 0);
    if (modes.every(key => study.finalBest[key] === countryCodes.length)) study.completed[30] = dateKey();
  }
}

export function normalizeName(name) {
  return name.trim().toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/&/g, ' and ')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9]/g, '');
}
