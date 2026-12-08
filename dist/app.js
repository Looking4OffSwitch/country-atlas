import { countryCodes, curriculum, geographicHints, lessonByCountry } from './curriculum.js';
import { decorativeMap, installAtlas, mountMap } from './maps.js';
import { requestAccount } from './account.js';
import {
  dateKey, dueQuestions, finishSession, makeSession, modes, normalizeName,
  loadGuestStudy, practiced, processedCount, recordAnswer, replaceStudy, retained, retentionDue, saveStudy, study,
} from './study.js';

const main = document.querySelector('#main');
const saveStatus = document.querySelector('#save-status');
const totalCountries = countryCodes.length;
const nameOf = code => atlas.countries[code].name;
const tabs = ['Americas', 'Europe', 'Africa', 'Asia', 'Oceania'];
let atlas;
let filter = 'All days';
let studySelection = '';
let mapMode;
const mapPreferenceKey = 'country-atlas-map-view';
let preferredMapMode;
try {
  const savedView = localStorage.getItem(mapPreferenceKey);
  if (savedView === 'world' || savedView === 'flat') preferredMapMode = savedView;
} catch {
  // The map switch still works when browser storage is unavailable.
}
let pick = '';
let savedLocally = true;
let account = null;
let accountsAvailable = true;
let accountNotice = '';
let accountBusy = false;
let accountDraft = { username: '', importGuest: false };
let pendingSave = null;
let attemptedSave = null;
let saving = null;
let saveError = null;

const drawings = {
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-13 4h2m4 0h2m-8 3h2"/>',
  globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15"/>',
  book: '<path d="M12 7v14M3 4c4-1 6 0 9 3 3-3 5-4 9-3v14c-4-1-6 0-9 3-3-3-5-4-9-3V4Z"/>',
  pin: '<path d="M19 10c0 5-7 11-7 11s-7-6-7-11a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  type: '<path d="M4 7V4h16v3M12 4v16M8 20h8"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  reset: '<path d="M4 11a8 8 0 1 1 2 7M4 5v6h6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  award: '<circle cx="12" cy="9" r="6"/><path d="m8 14-2 7 6-3 6 3-2-7"/>',
};

function icon(name, size = 20) {
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${drawings[name]}</svg>`;
}

function safe(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function button(label, href, style = 'primary', symbol) {
  return `<a class="button ${style}" href="#${href}">${symbol ? icon(symbol, 17) : ''}${label}</a>`;
}

function action(label, name, style = 'primary', symbol, extra = '') {
  return `<button class="button ${style}" type="button" data-action="${name}" ${extra}>${symbol ? icon(symbol, 17) : ''}${label}</button>`;
}

function meter(value, max, label) {
  return `<progress value="${value}" max="${max}" aria-label="${label}"></progress>`;
}

function currentLesson() {
  return curriculum.find(lesson => !study.completed[lesson.day]) ?? curriculum.at(-1);
}

function lessonLink(lesson) {
  if (lesson.kind === 'final') return 'final';
  const quiz = `day-${lesson.day}`;
  if (study.sessions[quiz]) return `quiz/${quiz}`;
  return lesson.kind === 'learn' ? `lesson/${lesson.day}` : `quiz/${quiz}`;
}

function stats() {
  const days = Object.keys(study.completed).length;
  const practicedCount = countryCodes.filter(practiced).length;
  const dueCount = dueQuestions().length;
  return { days, practicedCount, dueCount, checksDue: retentionDue().length };
}

function statCard({ symbol, tone, label, value, denominator, note, detail }) {
  return `<article class="stat card">
    <div class="stat-icon ${tone}">${icon(symbol)}</div>
    <div class="stat-text">
      <p class="stat-label">${label}</p>
      <div class="stat-number">${value}${denominator ? `<span> / ${denominator}</span>` : ''}</div>
      ${note ? `<span class="stat-note">${note}</span>` : ''}
      ${detail ?? ''}
    </div>
  </article>`;
}

function lessonRow(lesson) {
  const completed = Boolean(study.completed[lesson.day]);
  return `<a class="lesson-row" href="#${lessonLink(lesson)}">
    <span class="day-stamp ${completed ? 'complete' : ''}">${completed ? icon('check', 18) : `<small>DAY</small><b>${String(lesson.day).padStart(2, '0')}</b>`}</span>
    <span class="row-text"><strong>${lesson.title}</strong><span>${lesson.day === 30 ? 'Final assessment' : lesson.kind === 'review' ? 'Cumulative review' : `${lesson.codes.length} countries · ${lesson.region}`}</span></span>
  </a>`;
}

function lessonButton(lesson) {
  if (study.sessions[`day-${lesson.day}`]) return 'Resume lesson';
  if (lesson.day === 30) return 'Open final assessment';
  return lesson.kind === 'learn' ? 'Open lesson' : 'Start review';
}

function dashboard() {
  const lesson = currentLesson();
  const { days, practicedCount, dueCount, checksDue } = stats();
  const allComplete = days === curriculum.length;
  const upcoming = curriculum.slice(lesson.day, lesson.day + 3);
  return `<section class="hero">
    <div class="hero-visual">${decorativeMap(lesson, true)}</div>
    <div class="hero-copy">
      <div class="hero-badge"><span></span>${allComplete ? 'COURSE COMPLETE' : `DAY ${lesson.day} OF 30 · ${lesson.region.toUpperCase()}`}</div>
      <h1>Learn the world<br><em>in 30 days.</em></h1>
      <p>Quick map lessons, quizzes in both directions, and spaced review to help you remember all 195 countries.</p>
      <div class="hero-actions">
        ${button(allComplete ? 'View your progress' : study.sessions[`day-${lesson.day}`] ? `Resume Day ${lesson.day}` : `Start Day ${lesson.day}`, allComplete ? 'progress' : lessonLink(lesson), 'mint', 'map')}
        ${button('View curriculum', 'curriculum', 'hero-secondary')}
      </div>
    </div>
  </section>
  <section class="stats-grid" aria-label="Your progress at a glance">
    ${statCard({ symbol: 'calendar', tone: 'green', label: 'Days completed', value: days, denominator: 30, detail: meter(days, 30, 'Days completed') })}
    ${statCard({ symbol: 'globe', tone: 'blue', label: 'Countries practiced', value: practicedCount, denominator: totalCountries, detail: meter(practicedCount, totalCountries, 'Countries practiced') })}
    ${statCard({ symbol: 'clock', tone: 'amber', label: 'Review prompts due', value: dueCount, note: dueCount ? `<a class="text-link" href="#quiz/review">${study.sessions.review ? 'Resume review' : 'Start spaced review'}</a>` : study.sessions.review ? '<a class="text-link" href="#quiz/review">Resume review</a>' : 'You’re caught up for today' })}
  </section>
  ${checksDue || study.sessions.retention ? `<section class="baseline retention-banner card">
    <div class="stat-icon amber">${icon('award')}</div>
    <div><h3>One-week retention check</h3><p>${checksDue} ${checksDue === 1 ? 'country is' : 'countries are'} ready to check.</p></div>
    ${button(study.sessions.retention ? 'Resume retention check' : 'Start retention check', 'quiz/retention')}
  </section>` : ''}
  <div class="dashboard-grid">
    <section>
      <div class="section-heading"><h2>${allComplete ? 'Your final assessment' : 'Today’s lesson'}</h2><span>DAY ${String(lesson.day).padStart(2, '0')}</span></div>
      <article class="feature card">
        <div class="feature-copy">
          <span class="region-chip">${icon('pin', 14)}${lesson.region}</span>
          <h3>${lesson.title}</h3>
          <p>${lesson.description}</p>
          <div class="meta"><span>${icon('globe', 16)}${lesson.codes.length ? `${lesson.codes.length} countries` : lesson.day === 30 ? '195 countries' : 'Mixed review'}</span><span>${icon('clock', 16)}~${lesson.minutes} min</span></div>
          ${button(lessonButton(lesson), lessonLink(lesson), 'primary', 'book')}
        </div>
        <div class="feature-map">${decorativeMap(lesson)}</div>
      </article>
    </section>
    <section class="next-section">
      <div class="section-heading"><h2>${upcoming.length ? 'Up next' : 'Keep practicing'}</h2><a class="text-link" href="#curriculum">All 30 days</a></div>
      <div class="agenda card">${upcoming.length ? upcoming.map(lessonRow).join('') : `<p class="agenda-note">${allComplete ? 'Come back for a spaced review or retake either part of the world map test.' : 'Find and name every country to complete your atlas.'}</p>${button('See your progress', 'progress', 'secondary')}</div>`}</div>
    </section>
  </div>
  <section class="baseline card">
    <div class="stat-icon blue">${icon('target')}</div>
    <div><h3>Find your starting point</h3><p>${study.results.baseline ? `You scored ${study.results.baseline.correct}/${study.results.baseline.total} on the baseline quiz.` : 'Try an optional 25-question quiz to see which regions need more practice.'}</p></div>
    ${button(study.sessions.baseline ? 'Resume baseline' : study.results.baseline ? 'Retake baseline' : 'Take baseline quiz', 'quiz/baseline', 'secondary')}
  </section>`;
}

function curriculumView() {
  const { days } = stats();
  const groups = [
    ['Learn the map', 'Days 1–23', curriculum.slice(0, 23)],
    ['Put it together', 'Days 24–29', curriculum.slice(23, 29)],
    ['Final assessment', 'Day 30', curriculum.slice(29)],
  ];
  return `<div class="page-title"><span class="page-label">YOUR STUDY PLAN</span><h1>30-day curriculum</h1><p>Learn every country by Day 23, then use the final week for cumulative review and the world map test.</p></div>
  <div class="course-banner card"><div class="stat-icon green">${icon('calendar')}</div><div><strong>${days} of 30 days complete</strong>${meter(days, 30, 'Course completion')}</div>${button(lessonButton(currentLesson()), lessonLink(currentLesson()), 'primary')}</div>
  <div class="filters" role="group" aria-label="Filter days">${['All days', ...tabs, 'Review & test'].map(label =>
    `<button type="button" class="filter ${filter === label ? 'active' : ''}" data-action="filter" data-filter="${safe(label)}" aria-pressed="${filter === label}">${safe(label)}</button>`).join('')}</div>
  ${groups.map(([title, range, lessons]) => {
    const visible = lessons.filter(lesson => filter === 'All days' ||
      (filter === 'Review & test' ? lesson.kind !== 'learn' : lesson.kind === 'learn' && lesson.region === filter));
    if (!visible.length) return '';
    return `<section class="course-group"><div class="section-heading"><h2>${title}</h2><span>${range}</span></div><div class="course-grid">
      ${visible.map(lesson => `<article class="course-item card"><div class="course-kicker"><span>Day ${lesson.day} · ${lesson.region}</span>${study.completed[lesson.day] ? `<span class="done">${icon('check', 15)} Complete</span>` : ''}</div>
      <h3>${lesson.title}</h3><p>${lesson.description}</p><div class="course-bottom"><span>${icon('clock', 15)} ~${lesson.minutes} min</span>${button(lessonButton(lesson), lessonLink(lesson), 'secondary')}</div></article>`).join('')}
      </div></section>`;
  }).join('')}`;
}

function progressView() {
  const { days, practicedCount, dueCount, checksDue } = stats();
  const retainedCount = countryCodes.filter(retained).length;
  const upcoming = Object.entries(study.cards).sort((a, b) => a[1].due.localeCompare(b[1].due));
  const nextDue = upcoming.find(([, card]) => card.due > dateKey())?.[1].due;
  const dateLabel = nextDue ? new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric' }).format(new Date(`${nextDue}T12:00:00`)) : '';
  return `<div class="page-title"><span class="page-label">YOUR ATLAS</span><h1>Progress</h1><p>A country counts as retained when you can name it and find it on an unlabeled map on the first try, at least seven days after your last graded practice for that country.</p></div>
  <section class="stats-grid">
    ${statCard({ symbol: 'calendar', tone: 'green', label: 'Days completed', value: days, denominator: 30, detail: meter(days, 30, 'Days completed') })}
    ${statCard({ symbol: 'globe', tone: 'blue', label: 'Countries practiced', value: practicedCount, denominator: totalCountries, detail: meter(practicedCount, totalCountries, 'Countries practiced') })}
    ${statCard({ symbol: 'award', tone: 'amber', label: 'Countries retained', value: retainedCount, denominator: totalCountries, detail: meter(retainedCount, totalCountries, 'Countries retained') })}
  </section>
  <div class="progress-grid">
    <div class="progress-stack">
      <section class="progress-card card"><div class="stat-icon amber">${icon('award')}</div><h2>One-week retention check</h2>
      <p>${checksDue ? `${checksDue} ${checksDue === 1 ? 'country is' : 'countries are'} ready to check.` : 'Countries become eligible a week after you last practiced them, once you’ve answered correctly in both modes.'}</p>
      ${checksDue || study.sessions.retention ? button(study.sessions.retention ? 'Resume retention check' : 'Start retention check', 'quiz/retention', 'secondary') : ''}</section>
      <section class="progress-card card"><div class="stat-icon amber">${icon('clock')}</div><h2>Spaced review</h2>
      <p>${dueCount ? `${dueCount} ${dueCount === 1 ? 'prompt is' : 'prompts are'} ready to review.` : dateLabel ? `Your next review is due ${dateLabel}.` : 'Finish a lesson to start your review schedule.'}</p>
      ${dueCount || study.sessions.review ? button(study.sessions.review ? 'Resume review' : 'Start spaced review', 'quiz/review') : button('Open curriculum', 'curriculum', 'secondary')}</section>
      <section class="progress-card card"><div class="stat-icon blue">${icon('target')}</div><h2>Final assessment</h2>
      <div class="best-row"><span>Find countries</span><strong>${study.finalBest.locate ?? '—'} / 195</strong></div>
      <div class="best-row"><span>Name countries</span><strong>${study.finalBest.name ?? '—'} / 195</strong></div>
      ${button('Open assessment', 'final', 'secondary')}</section>
    </div>
    <section class="progress-card progress-regions card"><h2>By region</h2>${tabs.map(region => {
      const codes = countryCodes.filter(code => lessonByCountry[code].region === region);
      const count = codes.filter(practiced).length;
      return `<div class="region-progress"><div><strong>${region}</strong><span>${count} / ${codes.length} practiced</span></div>${meter(count, codes.length, `${region} countries practiced`)}</div>`;
    }).join('')}</section>
  </div>
  <p class="storage-note">${icon('info', 17)} ${account ? `Saving progress to ${safe(account.username)}.` : 'Guest progress is saved in this browser.'}
  <a class="text-link" href="#account">Manage progress</a></p>`;
}

function methodView() {
  return `<div class="page-title"><span class="page-label">STUDY METHOD</span><h1>How the course works</h1><p>The course follows the 193 UN member states and the two UN observer states, Palestine and the Holy See (Vatican City).</p></div>
  <article class="method card">
    <h2>Study and recall</h2><p>Study country names in place on the lesson map. Then find a named country on the unlabeled map or name a highlighted country. Practice feedback shows the correct name on the map, and missed prompts return after a few questions.</p>
    <h2>Review across days</h2><p>Each prompt has its own review schedule. Successful scheduled recalls spread out toward about 1, 3, 7, 14, and 30 days after learning. A miss brings the prompt back the next day. The course is self-paced, and this review schedule uses your actual local dates.</p>
    <h2>Check retention after a week</h2><p>After seven days without graded practice for a country, the retention check asks you to name it and find it on an unlabeled map. Both answers must be correct on the first try. The check waits until the end to show your results.</p>
    <h2>Test what you remember</h2><p>Day 30 has two untimed parts, one for finding countries and one for naming them. Each part contains all 195 and saves your place as you go. Complete the course by getting every answer right on the first attempt in each part.</p>
    <h2>Sources</h2>
    <ul>
      <li><a href="https://pubmed.ncbi.nlm.nih.gov/20053059/" target="_blank" rel="noopener">Rohrer et al. on practice tests and map learning</a></li>
      <li><a href="https://link.springer.com/article/10.1007/s10648-020-09572-8" target="_blank" rel="noopener">Latimier et al. on spaced retrieval practice</a></li>
      <li><a href="https://pubmed.ncbi.nlm.nih.gov/29733621/" target="_blank" rel="noopener">Pan and Rickard on transfer between quiz formats</a></li>
      <li><a href="https://www.un.org/en/model-united-nations/un-glance" target="_blank" rel="noopener">United Nations country scope</a></li>
      <li><a href="https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/" target="_blank" rel="noopener">Natural Earth political map data</a></li>
    </ul>
  </article>`;
}

function mapPanel({ studyMap = false, selectable = true } = {}) {
  const label = studyMap ? 'Lesson map' : 'Quiz map';
  return `<div class="map-stage ${studyMap ? 'study-map' : ''}">
    <div class="map-toolbar">
      <div class="map-views" role="group" aria-label="Map view">
        <button type="button" data-map-view="world" aria-pressed="false">Globe</button>
        <button type="button" data-map-view="flat" aria-pressed="false">Flat</button>
        <button type="button" data-map-view="pacific" aria-pressed="false">Pacific</button>
      </div>
      <div class="map-tools" role="group" aria-label="Map controls">
        <button type="button" data-map="plus" title="Zoom in" aria-label="Zoom in">${icon('plus', 18)}</button>
        <button type="button" data-map="minus" title="Zoom out" aria-label="Zoom out">${icon('minus', 18)}</button>
        <button type="button" data-map="reset" title="Reset map view" aria-label="Reset map view">${icon('reset', 17)}</button>
      </div>
      <button type="button" class="map-pan-toggle" data-map="pan" aria-pressed="false">Pan map</button>
    </div>
    <div class="map-canvas">
      <svg class="interactive-map" tabindex="0" role="img" aria-label="${label}" aria-describedby="map-instructions keyboard-map-help"></svg>
      <span class="map-crosshair" aria-hidden="true"></span>
      <span class="map-credit">Natural Earth</span>
    </div>
    <span id="keyboard-map-help" class="visually-hidden">Use arrow keys to pan and plus or minus to zoom.${selectable ? ' Press Enter to select the country at the crosshair.' : ''}</span>
  </div>`;
}

function mapInstructions(task) {
  return `<p id="map-instructions" class="map-instructions">${icon('info', 16)}
    <span>${task ? task + ' ' : ''}<span class="map-drag-help">Drag to pan.</span><span class="map-touch-help">Use Pan map to switch between dragging and page scrolling.</span> Use + or − to zoom.</span></p>`;
}

function lessonView(lesson) {
  if (!lesson || lesson.kind !== 'learn') return missingView();
  const code = studySelection || lesson.codes[0];
  const hint = geographicHints[code];
  return `<div class="page-title lesson-title">
    <a class="text-link" href="#curriculum">Curriculum</a>
    <span class="page-label">DAY ${lesson.day} OF 30 · ${lesson.region.toUpperCase()}</span>
    <h1>${lesson.title}</h1><p>${lesson.description}</p>
  </div>
  <div class="study-grid">
    <section class="study-panel card"><div class="study-map-heading"><h2>Study the map</h2><span>${lesson.codes.length} countries</span></div>
      ${mapPanel({ studyMap: true })}
      ${mapInstructions()}
    </section>
    <aside class="study-sidebar card"><h2>Countries in this lesson</h2><p>Select a country to see where it is.</p>
      <div class="country-buttons">${lesson.codes.map(item =>
      `<button type="button" class="country-button ${item === code ? 'selected' : ''}" data-action="study-country" data-code="${item}" aria-pressed="${item === code}">${icon('pin', 15)}<span>${safe(nameOf(item))}</span></button>`).join('')}</div>
      <div class="geo-hint"><strong>${safe(nameOf(code))}</strong>${hint ? `<p>${hint}</p>` : ''}</div>
      ${button(study.sessions[`day-${lesson.day}`] ? 'Resume quiz' : 'Quiz me', `quiz/day-${lesson.day}`, 'primary', 'target')}
    </aside>
  </div>`;
}

function finalView() {
  const latestMisses = modes.reduce((sum, mode) => sum + (study.results[`final-${mode}`]?.misses.length ?? 0), 0);
  return `<div class="page-title"><span class="page-label">DAY 30 · FINAL ASSESSMENT</span><h1>The world map test</h1><p>Get 195 out of 195 in each part. Your place is saved as you go, so you can pause between questions.</p></div>
  ${study.completed[30] ? `<div class="success-banner">${icon('award')} You’ve passed both parts of the world map test.</div>` : ''}
  <div class="final-grid">
    ${modes.map(mode => {
      const id = `final-${mode}`;
      const session = study.sessions[id];
      const best = study.finalBest[mode];
      return `<section class="progress-card card"><div class="stat-icon ${mode === 'locate' ? 'green' : 'blue'}">${icon(mode === 'locate' ? 'pin' : 'type')}</div>
        <h2>${mode === 'locate' ? 'Find all 195 countries' : 'Name all 195 countries'}</h2><p>${mode === 'locate' ? 'Read each name and select the country on the unlabeled world map.' : 'Type the name of each highlighted country.'}</p>
        <div class="best-row"><span>${session ? 'Questions answered' : 'Best score'}</span><strong>${session ? processedCount(session) : (best ?? '—')} / 195</strong></div>
        ${button(session ? 'Resume this part' : best !== undefined ? 'Retake this part' : 'Start this part', `quiz/${id}`, 'primary')}
        </section>`;
    }).join('')}
  </div>
  ${latestMisses || study.sessions.corrections ? `<section class="baseline card"><div class="stat-icon amber">${icon('reset')}</div><div><h3>Review missed countries</h3><p>${latestMisses} missed prompts from your latest attempts.</p></div>
    ${button(study.sessions.corrections ? 'Resume corrections' : 'Practice missed prompts', 'quiz/corrections', 'secondary')}</section>` : ''}`;
}

function sessionInfo(id) {
  const day = id.match(/^day-(\d+)$/)?.[1];
  const lesson = day ? curriculum[Number(day) - 1] : null;
  if (lesson?.day === 30 || (day && !lesson)) return null;
  if (lesson) return {
    lesson, title: lesson.title, label: `DAY ${day} · ${lesson.region.toUpperCase()}`, back: lesson.kind === 'learn' ? `lesson/${day}` : 'curriculum',
  };
  return {
    baseline: { title: 'Baseline quiz', label: '25 WORLD MAP QUESTIONS', back: 'today' },
    review: { title: 'Spaced review', label: 'YOUR DUE PROMPTS', back: 'today' },
    retention: { title: 'One-week retention check', label: 'DELAYED RECALL', back: 'progress' },
    corrections: { title: 'Review missed countries', label: 'FINAL ASSESSMENT PRACTICE', back: 'final' },
    'final-locate': { title: 'Find all 195 countries', label: 'DAY 30 · FINAL ASSESSMENT', back: 'final' },
    'final-name': { title: 'Name all 195 countries', label: 'DAY 30 · FINAL ASSESSMENT', back: 'final' },
  }[id];
}

function quizView(id, session, info) {
  const emptyMessage = {
    review: 'No review prompts are due right now.',
    retention: 'No countries are ready for a retention check yet.',
  }[id] ?? 'There are no missed prompts to review.';
  if (!session) return `<div class="page-title"><h1>${info.title}</h1><p>${emptyMessage}</p>${button('Back to your atlas', info.back)}</div>`;
  const entry = session.questions[session.index];
  const feedback = session.feedback;
  const locating = entry.mode === 'locate';
  const locationName = safe(nameOf(entry.code));
  const count = processedCount(session);
  return `<div class="quiz-header">
    <div><span class="page-label">${info.label}</span><h1>${info.title}</h1></div>
    ${button('Save & exit', info.back, 'secondary', 'close')}
  </div>
  <div class="quiz-meter"><span>${entry.retry ? 'Retry' : `Question ${count + 1} of ${session.total}`}</span>${meter(count, session.total, 'Questions answered')}</div>
  <div class="quiz-grid">
    <section class="question-prompt card">
      <p class="question-label">${locating ? 'Find on the map' : 'Name the country'}</p>
      <h2 id="quiz-prompt" tabindex="-1">${locating ? locationName : 'Which country is highlighted?'}</h2>
    </section>
    <section class="quiz-map card" aria-label="Map and controls">
      ${mapPanel({ selectable: locating && !feedback })}
      ${mapInstructions(locating ? 'Select a country, then check your answer.' : 'Look for the highlighted country or marker.')}
    </section>
    <section class="question-card card" aria-label="${feedback ? 'Answer feedback' : 'Your answer'}">
      ${feedback ? `<div class="feedback" tabindex="-1" data-tone="${session.exam ? 'recorded' : feedback.correct ? 'right' : 'wrong'}">
        <strong>${session.exam ? 'Answer recorded' : feedback.correct ? `Correct · ${locationName}` : `Answer: ${locationName}`}</strong>
        ${!session.exam && !feedback.correct && feedback.selection ? `<p>You selected ${safe(nameOf(feedback.selection))}.</p>` : ''}
        ${!session.exam && id !== 'baseline' && geographicHints[entry.code] ? `<p>${geographicHints[entry.code]}</p>` : ''}
        </div>${action(session.index + 1 === session.questions.length ? 'See results' : 'Next question', 'next')}`
        : `<form id="answer-form">
          ${locating ? '<p class="selection-status" id="selection-status" role="status">Tap a country to select it.</p>' : '<label for="country-answer">Country name</label><input id="country-answer" name="answer" type="text" maxlength="100" autocomplete="off" autocapitalize="words" spellcheck="false" placeholder="Type your answer" required>'}
          <button type="submit" id="check-answer" class="button primary" ${locating && !pick ? 'disabled' : ''}>${session.exam ? 'Submit answer' : 'Check answer'}</button>
          ${action('I don’t know', 'skip', 'quiet')}
        </form>`}
    </section>
  </div>`;
}

function resultsView(id) {
  const result = study.results[id];
  const info = sessionInfo(id);
  if (!result || !info) return missingView();
  if (id === 'retention') return `<div class="page-title"><h1>Retention check results</h1></div>
    <section class="result-card card"><div class="stat-icon green">${icon('award')}</div>
    <div class="result-score">${result.passed}<span> / ${result.countries}</span></div>
    <h2>Countries retained</h2><p>You found and named these countries on the first try after a week without graded practice.</p>
    <div class="result-actions">${button('Back to progress', 'progress')}</div></section>
    ${result.misses.length ? `<section class="progress-card card missed-card"><h2>Countries to review</h2><ul>${result.misses.map(entry =>
      `<li><strong>${safe(nameOf(entry.code))}</strong><span>${entry.mode === 'locate' ? 'Find on map' : 'Name the country'}</span></li>`).join('')}</ul></section>` : ''}`;
  const isFinal = id.startsWith('final-');
  const perfect = result.correct === result.total;
  const lesson = info.lesson;
  const dayAfter = lesson && curriculum[lesson.day];
  const due = dueQuestions().length;
  return `<div class="page-title"><span class="page-label">${info.label}</span><h1>${isFinal ? 'Assessment results' : lesson ? 'Lesson complete' : 'Quiz complete'}</h1><p>${info.title}</p></div>
    <section class="result-card card"><div class="stat-icon ${perfect ? 'green' : 'blue'}">${icon(perfect ? 'award' : 'target')}</div>
    <div class="result-score">${result.correct}<span> / ${result.total}</span></div><h2>Correct on the first try</h2>
    <p>${isFinal ? perfect ? 'You passed this part of the final assessment.' : 'Practice the missed prompts, then retake this part when you’re ready.' : result.misses.length ? `${result.misses.length} ${result.misses.length === 1 ? 'prompt needs' : 'prompts need'} more practice.` : 'You recalled every answer on the first try.'}</p>
    <div class="result-actions">${isFinal ? button('Back to assessment', 'final') : button('Back to Today', 'today')}
    ${isFinal && !perfect ? button('Practice missed prompts', 'quiz/corrections', 'secondary') : ''}
    ${!isFinal && due ? button('Start due review', 'quiz/review', 'secondary') : ''}
    ${dayAfter ? button(`Open Day ${dayAfter.day}`, lessonLink(dayAfter), 'secondary') : ''}
    </div></section>
    ${result.misses.length ? `<section class="progress-card card missed-card"><h2>Countries to revisit</h2><ul>${result.misses.map(entry =>
      `<li><strong>${safe(nameOf(entry.code))}</strong><span>${entry.mode === 'locate' ? 'Find on map' : 'Name the country'}</span></li>`).join('')}</ul></section>` : ''}`;
}

function missingView() {
  return `<div class="page-title"><h1>That page isn’t in your atlas</h1>${button('Back to Today', 'today')}</div>`;
}

function activeRoute() {
  return (location.hash.slice(1) || 'today').split('/');
}

function accountView(section) {
  const creating = section === 'new';
  const resetting = section === 'reset';
  const hasGuestProgress = Object.values(study).some(value =>
    value && typeof value === 'object' && Object.keys(value).length > 0);
  const notice = accountNotice ? `<p id="account-notice" tabindex="-1">${safe(accountNotice)}</p>` : '';
  if (resetting) return `<div class="page-title"><h1>Reset progress</h1></div>
    <section class="account-card progress-card card">${notice}
    <p>This clears ${account ? `progress for <strong>${safe(account.username)}</strong> on every device` : 'guest progress in this browser'}, including quiz results, saved sessions, and retention checks. This can’t be undone.</p>
    <div class="account-actions">${action('Reset my progress', 'reset-progress', 'danger')}${button('Cancel', 'account', 'secondary')}</div></section>`;
  if (account) return `<div class="page-title"><h1>Account</h1><p>Signed in as <strong>${safe(account.username)}</strong>.</p></div>
    <section class="account-card progress-card card">${notice}<p>Your progress is available on any device you sign in to.</p>
    <div class="account-actions">${action('Sign out', 'sign-out', 'secondary')}${button('Reset progress', 'account/reset', 'quiet')}</div></section>`;
  if (!accountsAvailable) return `<div class="page-title"><h1>Guest progress</h1></div>
    <section class="account-card progress-card card">${notice}<p>You can study as a guest while the account server is unavailable.</p>
    ${button('Reset guest progress', 'account/reset', 'secondary')}</section>`;
  return `<div class="page-title"><h1>${creating ? 'Create an account' : 'Sign in'}</h1><p>Keep your progress across devices.</p></div>
    <section class="account-card progress-card card">${notice}
    <form id="account-form" data-mode="${creating ? 'register' : 'login'}">
      <label for="username">Username</label>
      <input id="username" name="username" value="${safe(accountDraft.username)}" required minlength="3" maxlength="32" pattern="[a-zA-Z0-9][a-zA-Z0-9_\\-]{2,31}" autocapitalize="none" autocomplete="username" ${creating ? 'aria-describedby="username-rules"' : ''}>
      ${creating ? '<small id="username-rules">3–32 letters, numbers, hyphens, or underscores. Begin with a letter or number.</small>' : ''}
      <label for="passphrase">Passphrase</label>
      <input id="passphrase" name="password" type="password" required maxlength="128" ${creating ? 'minlength="15" autocomplete="new-password" aria-describedby="passphrase-rules"' : 'autocomplete="current-password"'}>
      ${creating ? '<small id="passphrase-rules">Use at least 15 characters.</small>' : ''}
      ${creating && hasGuestProgress ? `<label class="account-checkbox"><input name="import" type="checkbox" ${accountDraft.importGuest ? 'checked' : ''}> Copy guest progress from this browser</label>` : ''}
      <div class="account-actions"><button type="submit" class="button primary">${creating ? 'Create account' : 'Sign in'}</button>
      ${button(creating ? 'Sign in' : 'Create an account', creating ? 'account' : 'account/new', 'secondary')}</div>
    </form></section>`;
}

function showSaveError() {
  saveStatus.hidden = !saveError;
  if (!saveError) return;
  const reload = saveError.status === 409 || saveError.status === 401;
  saveStatus.innerHTML = `<p class="storage-warning">${reload
    ? 'The signed-in account or saved progress changed. Load saved progress to discard this tab’s unsaved changes.'
    : 'Your latest progress hasn’t synced. Keep this tab open and try again.'}
    ${action(reload ? 'Load saved progress' : 'Retry saving', reload ? 'reload-progress' : 'retry-save', 'secondary')}</p>`;
}

function flushProgress() {
  if (saving) return saving;
  if (!pendingSave) return Promise.resolve(true);
  if (saveError?.status === 409 || saveError?.status === 401) return Promise.resolve(false);
  saving = (async () => {
    while (pendingSave) {
      attemptedSave ??= pendingSave;
      const progress = attemptedSave;
      try {
        const { revision } = await requestAccount('progress', 'PUT', {
          username: account.username, revision: account.revision, progress,
        });
        account.revision = revision;
        if (pendingSave === progress) pendingSave = null;
        attemptedSave = null;
        saveError = null;
      } catch (error) {
        saveError = error;
        return false;
      }
    }
    return true;
  })().finally(() => {
    saving = null;
    showSaveError();
  });
  return saving;
}

function persist() {
  if (!account) {
    savedLocally = saveStudy();
    return;
  }
  pendingSave = structuredClone(study);
  void flushProgress();
}

function useAccount(data) {
  account = data.username ? { username: data.username, revision: data.revision } : null;
  replaceStudy(account ? data.progress : loadGuestStudy());
  pendingSave = null;
  attemptedSave = null;
  saveError = null;
  savedLocally = true;
  accountDraft = { username: '', importGuest: false };
  pick = '';
  studySelection = '';
  showSaveError();
}

async function accountAction(callback) {
  if (accountBusy) return;
  accountBusy = true;
  main.inert = true;
  main.setAttribute('aria-busy', 'true');
  accountNotice = '';
  try {
    await callback();
  } catch (error) {
    accountNotice = error.message || 'The account server is unavailable. Try again.';
  } finally {
    accountBusy = false;
    main.inert = false;
    main.removeAttribute('aria-busy');
    render({ focus: true });
  }
}

function render({ focus = false } = {}) {
  const [page, id] = activeRoute();
  let markup;
  let attachMap;
  let markPick;
  if (page === 'today') markup = dashboard();
  else if (page === 'curriculum') markup = curriculumView();
  else if (page === 'progress') markup = progressView();
  else if (page === 'account') markup = accountView(id);
  else if (page === 'method') markup = methodView();
  else if (page === 'final') markup = finalView();
  else if (page === 'results') markup = resultsView(id);
  else if (page === 'lesson') {
    const lesson = curriculum[Number(id) - 1];
    markup = lessonView(lesson);
    if (lesson?.kind === 'learn') attachMap = {
      day: lesson.day, highlight: studySelection || lesson.codes[0], targets: lesson.codes,
      labelCodes: lesson.codes, focusCountry: studySelection,
      onPick: code => {
        if (lesson.codes.includes(code)) {
          studySelection = code;
          render();
          main.querySelector('.interactive-map')?.focus({ preventScroll: true });
        }
      },
    };
  } else if (page === 'quiz') {
    const info = sessionInfo(id ?? '');
    if (!info) markup = missingView();
    else {
      let session = study.sessions[id];
      if (!session) {
        session = makeSession(id, info.lesson);
        if (session) {
          study.sessions[id] = session;
          persist();
        }
      }
      markup = quizView(id, session, info);
      if (session) {
        const entry = session.questions[session.index];
        const showAnswer = session.feedback && !session.exam;
        attachMap = {
          day: info.lesson?.kind === 'learn' ? info.lesson.day : undefined,
          highlight: entry.mode === 'name' || showAnswer ? entry.code : '',
          reveal: showAnswer ? entry.code : '',
          labelCodes: showAnswer ? [entry.code] : [],
          miss: showAnswer && !session.feedback.correct ? session.feedback.selection : '',
          onPick: entry.mode === 'locate' && !session.feedback ? code => {
            pick = code;
            markPick(code);
            document.querySelector('#check-answer').disabled = false;
            document.querySelector('#selection-status').textContent = 'Country selected.';
          } : undefined,
        };
      }
    }
  } else markup = missingView();

  main.innerHTML = `${!savedLocally ? '<p class="storage-warning" role="alert">Your browser couldn’t save progress. Keep this tab open to continue the current session.</p>' : ''}${markup}`;
  const navPage = ['quiz', 'results'].includes(page)
    ? ['review', 'retention'].includes(id) ? 'progress' : id === 'baseline' ? 'today' : 'curriculum'
    : ['final', 'lesson'].includes(page) ? 'curriculum' : page;
  for (const link of document.querySelectorAll('[data-nav]')) {
    if (link.dataset.nav === navPage) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (attachMap) {
    markPick = mountMap(main.querySelector('.interactive-map'), {
      ...attachMap,
      mode: mapMode ?? preferredMapMode,
      onModeChange: mode => {
        mapMode = mode;
        if (mode === 'pacific') return;
        preferredMapMode = mode;
        try {
          localStorage.setItem(mapPreferenceKey, mode);
        } catch {
          // The preference stays active until the page is closed.
        }
      },
    });
    if (pick && attachMap.onPick) attachMap.onPick(pick);
  }
  const title = main.querySelector('h1');
  if (title) {
    document.title = page === 'today' ? 'Country Atlas · Your 30-day geography course' : title.textContent + ' · Country Atlas';
    title.tabIndex = -1;
  }
  if (focus) {
    const notice = main.querySelector('#account-notice');
    (notice ?? title ?? main).focus({ preventScroll: !notice });
  }
}

function answer(skip, typedName = '') {
  const [, id] = activeRoute();
  const session = study.sessions[id];
  if (!session || session.feedback) return;
  const entry = session.questions[session.index];
  const answer = atlas.countries[entry.code];
  const locating = entry.mode === 'locate';
  const correct = !skip && (locating ? pick === entry.code :
    [answer.name, ...answer.aliases].some(alias => normalizeName(alias) === normalizeName(typedName)));
  recordAnswer(session, correct, locating ? pick : '');
  persist();
  pick = '';
  render();
  main.querySelector('.feedback')?.focus();
}

document.querySelector('.skip-link').addEventListener('click', event => {
  event.preventDefault();
  main.focus();
  main.scrollIntoView();
});

saveStatus.addEventListener('click', event => {
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (action === 'retry-save') void flushProgress();
  if (action === 'reload-progress') {
    void accountAction(async () => {
      useAccount(await requestAccount('session'));
      location.hash = 'account';
    });
  }
});

window.addEventListener('beforeunload', event => {
  if (pendingSave) event.preventDefault();
});

main.addEventListener('submit', event => {
  if (event.target.id === 'account-form') {
    event.preventDefault();
    const form = event.target;
    const values = new FormData(form);
    accountDraft = { username: values.get('username'), importGuest: values.has('import') };
    void accountAction(async () => {
      const body = { username: values.get('username'), password: values.get('password') };
      if (form.dataset.mode === 'register' && values.has('import')) body.progress = study;
      useAccount(await requestAccount(form.dataset.mode, 'POST', body));
      location.hash = 'account';
    });
    return;
  }
  if (event.target.id !== 'answer-form') return;
  event.preventDefault();
  const selected = new FormData(event.target).get('answer')?.trim() ?? '';
  if (pick || selected) answer(false, selected);
});

main.addEventListener('click', event => {
  const control = event.target.closest('[data-action]');
  if (!control) return;
  const { action, code } = control.dataset;
  if (action === 'sign-out') {
    void accountAction(async () => {
      if (!await flushProgress()) return;
      useAccount(await requestAccount('logout', 'POST', { username: account.username }));
    });
  } else if (action === 'reset-progress') {
    void accountAction(async () => {
      if (account) {
        if (!await flushProgress()) return;
        const { username, revision } = account;
        useAccount({ username, ...await requestAccount('progress/reset', 'POST', { username, revision }) });
      } else {
        replaceStudy();
        if (!saveStudy()) {
          replaceStudy(loadGuestStudy());
          throw new Error('Your browser couldn’t reset guest progress.');
        }
      }
      accountNotice = 'Progress reset.';
      location.hash = 'account';
    });
  } else if (action === 'filter') {
    filter = control.dataset.filter;
    render();
    Array.from(main.querySelectorAll('[data-filter]')).find(el => el.dataset.filter === filter)?.focus();
  } else if (action === 'study-country') {
    studySelection = code;
    render();
    if (event.detail > 0 && matchMedia('(max-width: 760px)').matches) {
      main.querySelector('.interactive-map')?.focus();
    } else {
      main.querySelector('.country-button.selected')?.focus();
    }
  } else if (action === 'skip') answer(true);
  else if (action === 'next') {
    const [, id] = activeRoute();
    const session = study.sessions[id];
    if (!session?.feedback) return;
    session.index += 1;
    session.feedback = null;
    if (session.index === session.questions.length) {
      finishSession(session);
      persist();
      location.hash = `results/${id}`;
    } else {
      persist();
      render();
      main.querySelector('#quiz-prompt')?.focus();
    }
  }
});

try {
  const [response, savedAccount] = await Promise.all([
    fetch('assets/atlas.json'),
    requestAccount('session').catch(() => {
      accountsAvailable = false;
      return null;
    }),
  ]);
  if (!response.ok) throw new Error(`Map download failed (${response.status})`);
  atlas = await response.json();
  installAtlas(atlas);
  if (savedAccount?.username) useAccount(savedAccount);
  render();
  window.addEventListener('hashchange', () => {
    studySelection = '';
    pick = '';
    mapMode = undefined;
    render({ focus: true });
    window.scrollTo(0, 0);
  });
} catch (error) {
  console.error(error);
  main.innerHTML = '<div class="page-title"><h1>The map couldn’t load</h1><p>Reload this page to try again.</p><button class="button primary" id="reload">Reload map</button></div>';
  main.querySelector('#reload').onclick = () => location.reload();
}
