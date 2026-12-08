export function emptyStudy() {
  return { version: 1, completed: {}, cards: {}, sessions: {}, results: {}, finalBest: {}, retention: {} };
}

const record = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));

export function isStudy(value) {
  return value?.version === 1 &&
    ['completed', 'cards', 'sessions', 'results', 'finalBest'].every(key => record(value[key])) &&
    (value.retention === undefined || record(value.retention));
}
