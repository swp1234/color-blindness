// Color Blindness Test - Game Logic
;(function() {
'use strict';

const _t = (k, fb) => (window.i18n && window.i18n.t(k) !== k ? window.i18n.t(k) : fb);

// === Game Config ===
const LEVELS = [
    { grid: 2, diff: 40 },  // Level 1: 2x2, big diff
    { grid: 2, diff: 30 },  // Level 2
    { grid: 3, diff: 28 },  // Level 3: 3x3
    { grid: 3, diff: 24 },  // Level 4
    { grid: 3, diff: 20 },  // Level 5
    { grid: 4, diff: 18 },  // Level 6: 4x4
    { grid: 4, diff: 16 },  // Level 7
    { grid: 4, diff: 14 },  // Level 8
    { grid: 5, diff: 12 },  // Level 9: 5x5
    { grid: 5, diff: 10 },  // Level 10
    { grid: 5, diff: 9 },   // Level 11
    { grid: 6, diff: 8 },   // Level 12: 6x6
    { grid: 6, diff: 7 },   // Level 13
    { grid: 6, diff: 6 },   // Level 14
    { grid: 6, diff: 5 },   // Level 15
    { grid: 7, diff: 5 },   // Level 16: 7x7
    { grid: 7, diff: 4 },   // Level 17
    { grid: 7, diff: 4 },   // Level 18
    { grid: 8, diff: 3 },   // Level 19: 8x8
    { grid: 8, diff: 3 },   // Level 20
    { grid: 8, diff: 2 },   // Level 21
    { grid: 9, diff: 2 },   // Level 22: 9x9
    { grid: 9, diff: 2 },   // Level 23
    { grid: 10, diff: 2 },  // Level 24: 10x10
    { grid: 10, diff: 1 },  // Level 25: final boss
];

const MAX_LIVES = 3;
const TIMER_DURATION = 10000; // 10 seconds
const BASE_SCORE = 100;

// === Game State ===
let state = {
    level: 0,
    score: 0,
    lives: MAX_LIVES,
    correctCount: 0,
    timerStart: 0,
    timerInterval: null,
    isPlaying: false,
    differentIndex: -1,
};

// === Friend duel: a link carries only the sender's score and the number that sets the boards. ===
const DUEL = (() => {
    const m = /^(\d{1,3})-([0-9a-z]{1,7})$/.exec(new URLSearchParams(window.location.search).get('duel') || '');
    return m && Number(m[1]) <= 100 ? { score: Number(m[1]), seed: parseInt(m[2], 36) >>> 0 } : null;
})();
let boardSeed = 0;
let roundsPlayed = 0;
let random = Math.random;
// mulberry32: the same seed gives the same boards on every device.
function seededRandom(seed) {
    return () => {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
function track(name, params) {
    if (typeof gtag === 'function') gtag('event', name, params || {});
}

// === DOM References ===
const $ = id => document.getElementById(id);
const startScreen = $('start-screen');
const gameScreen = $('game-screen');
const resultScreen = $('result-screen');
const gridContainer = $('grid-container');
const levelDisplay = $('level-display');
const scoreDisplay = $('score-display');
const livesDisplay = $('lives-display');
const timerFill = $('timer-fill');
const gameInstruction = $('game-instruction');
const levelIndicator = $('level-indicator');

// === Utility: Generate random HSL color ===
function randomHSL() {
    const h = Math.floor(random() * 360);
    const s = 50 + Math.floor(random() * 30); // 50-80%
    const l = 40 + Math.floor(random() * 20); // 40-60%
    return { h, s, l };
}

// === Utility: Create different color ===
function getDifferentColor(base, diff) {
    // Shift hue by diff, randomly + or -
    const direction = random() > 0.5 ? 1 : -1;
    let newH = (base.h + diff * direction + 360) % 360;
    // Also slightly shift lightness for extra subtlety at high levels
    let newL = base.l + (random() > 0.5 ? 2 : -2);
    newL = Math.max(25, Math.min(75, newL));
    return { h: newH, s: base.s, l: newL };
}

function hslStr(c) {
    return `hsl(${c.h}, ${c.s}%, ${c.l}%)`;
}

// === Show Screen ===
function showScreen(screen) {
    [startScreen, gameScreen, resultScreen].forEach(s => s.classList.remove('active'));
    screen.classList.add('active');
}

// === Update HUD ===
function updateHUD() {
    levelDisplay.textContent = state.level + 1;
    scoreDisplay.textContent = state.score;
    const hearts = [];
    for (let i = 0; i < MAX_LIVES; i++) {
        hearts.push(i < state.lives ? '\u2764' : '\u{1F5A4}');
    }
    livesDisplay.innerHTML = hearts.join(' ');
}

// === Timer ===
function startTimer() {
    state.timerStart = Date.now();
    timerFill.style.width = '100%';
    timerFill.classList.remove('warning', 'danger');

    if (state.timerInterval) clearInterval(state.timerInterval);

    state.timerInterval = setInterval(() => {
        const elapsed = Date.now() - state.timerStart;
        const remaining = Math.max(0, TIMER_DURATION - elapsed);
        const pct = (remaining / TIMER_DURATION) * 100;
        timerFill.style.width = pct + '%';

        if (pct < 30) {
            timerFill.classList.add('danger');
            timerFill.classList.remove('warning');
        } else if (pct < 50) {
            timerFill.classList.add('warning');
            timerFill.classList.remove('danger');
        }

        if (remaining <= 0) {
            clearInterval(state.timerInterval);
            handleTimeout();
        }
    }, 50);
}

function stopTimer() {
    if (state.timerInterval) {
        clearInterval(state.timerInterval);
        state.timerInterval = null;
    }
}

// === Generate Level ===
function generateLevel() {
    const config = LEVELS[Math.min(state.level, LEVELS.length - 1)];
    const gridSize = config.grid;
    const diff = config.diff;
    const totalTiles = gridSize * gridSize;

    // Set grid template
    gridContainer.style.gridTemplateColumns = `repeat(${gridSize}, 1fr)`;
    gridContainer.innerHTML = '';

    // Generate base color
    const baseColor = randomHSL();
    const diffColor = getDifferentColor(baseColor, diff);

    // Pick random different tile
    state.differentIndex = Math.floor(random() * totalTiles);

    // Create tiles
    for (let i = 0; i < totalTiles; i++) {
        const tile = document.createElement('div');
        tile.className = 'color-tile';
        tile.style.background = i === state.differentIndex ? hslStr(diffColor) : hslStr(baseColor);
        tile.dataset.index = i;
        tile.addEventListener('click', () => handleTileTap(i, tile));
        gridContainer.appendChild(tile);
    }

    // Update instruction
    gameInstruction.textContent = _t('game.instruction', 'Tap the different color!');

    updateHUD();
    startTimer();
}

// === Show Level Indicator ===
function showLevelIndicator() {
    const lvlText = _t('game.levelUp', 'Level') + ' ' + (state.level + 1);
    levelIndicator.textContent = lvlText;
    levelIndicator.classList.remove('show');
    void levelIndicator.offsetWidth; // force reflow
    levelIndicator.classList.add('show');
}

// === Handle Tile Tap ===
function handleTileTap(index, tile) {
    if (!state.isPlaying) return;
    state.isPlaying = false;
    stopTimer();

    if (index === state.differentIndex) {
        // Correct!
        tile.classList.add('correct');
        state.correctCount++;

        // Calculate score: base + speed bonus
        const elapsed = Date.now() - state.timerStart;
        const timeBonus = Math.max(0, Math.floor((TIMER_DURATION - elapsed) / TIMER_DURATION * 50));
        const levelBonus = (state.level + 1) * 5;
        const roundScore = BASE_SCORE + timeBonus + levelBonus;
        state.score += roundScore;

        // Show feedback
        gameInstruction.textContent = _t('game.correct', 'Correct!') + ' +' + roundScore;
        gameInstruction.style.color = 'var(--success)';

        // Advance level
        setTimeout(() => {
            gameInstruction.style.color = '';
            state.level++;
            if (state.level >= LEVELS.length) {
                // Won the game!
                endGame();
            } else {
                showLevelIndicator();
                setTimeout(() => {
                    state.isPlaying = true;
                    generateLevel();
                }, 600);
            }
        }, 500);
    } else {
        // Wrong!
        tile.classList.add('wrong');
        // Highlight the correct tile
        const correctTile = gridContainer.children[state.differentIndex];
        if (correctTile) correctTile.classList.add('correct');

        state.lives--;
        updateHUD();

        gameInstruction.textContent = _t('game.wrong', 'Wrong!');
        gameInstruction.style.color = 'var(--danger)';

        if (state.lives <= 0) {
            setTimeout(() => endGame(), 800);
        } else {
            setTimeout(() => {
                gameInstruction.style.color = '';
                state.isPlaying = true;
                generateLevel();
            }, 800);
        }
    }
}

// === Handle Timeout ===
function handleTimeout() {
    if (!state.isPlaying) return;
    state.isPlaying = false;

    // Highlight the correct tile
    const correctTile = gridContainer.children[state.differentIndex];
    if (correctTile) correctTile.classList.add('correct');

    state.lives--;
    updateHUD();

    gameInstruction.textContent = _t('game.timeUp', "Time's up!");
    gameInstruction.style.color = 'var(--warning)';

    if (state.lives <= 0) {
        setTimeout(() => endGame(), 800);
    } else {
        setTimeout(() => {
            gameInstruction.style.color = '';
            state.isPlaying = true;
            generateLevel();
        }, 800);
    }
}

// Every wrong tap or timeout costs one life, so tries = correct taps + lives lost.
function getAccuracy() {
    return state.correctCount / Math.max(1, state.correctCount + MAX_LIVES - state.lives);
}

// === Calculate Sensitivity Score ===
function calculateSensitivity() {
    // Score 0-100 based on level reached and correct answers
    const maxLevel = LEVELS.length;
    const levelPct = Math.min(state.level / maxLevel, 1);
    const correctPct = getAccuracy();

    // Weighted: 70% level progress, 30% accuracy
    let sensitivity = Math.round(levelPct * 70 + correctPct * 30);
    sensitivity = Math.max(0, Math.min(100, sensitivity));
    return sensitivity;
}

// === Get Grade Data ===
function getGradeData(score) {
    if (score >= 90) return {
        emoji: '\u{1F451}',
        titleKey: 'result.grade.legendary.title',
        titleFb: "Almost to the end!",
        descKey: 'result.grade.legendary.desc',
        descFb: "You spotted very small color differences."
    };
    if (score >= 75) return {
        emoji: '\u{1F31F}',
        titleKey: 'result.grade.excellent.title',
        titleFb: "Sharp eye!",
        descKey: 'result.grade.excellent.desc',
        descFb: "You kept finding the odd tile after the differences got small."
    };
    if (score >= 60) return {
        emoji: '\u{1F60E}',
        titleKey: 'result.grade.great.title',
        titleFb: "Well played!",
        descKey: 'result.grade.great.desc',
        descFb: "You reached the hard boards."
    };
    if (score >= 40) return {
        emoji: '\u{1F440}',
        titleKey: 'result.grade.good.title',
        titleFb: "Good start",
        descKey: 'result.grade.good.desc',
        descFb: "You got to where the differences begin to shrink."
    };
    if (score >= 20) return {
        emoji: '\u{1F9D0}',
        titleKey: 'result.grade.average.title',
        titleFb: "Nearly there",
        descKey: 'result.grade.average.desc',
        descFb: "One more round and you will get the hang of it."
    };
    return {
        emoji: '\u{1F50D}',
        titleKey: 'result.grade.developing.title',
        titleFb: "Try again?",
        descKey: 'result.grade.developing.desc',
        descFb: "Turn up your screen brightness and take your time."
    };
}

// === End Game - Show Results ===
function endGame() {
    stopTimer();
    showScreen(resultScreen);

    const sensitivity = calculateSensitivity();
    const grade = getGradeData(sensitivity);

    // Animate score ring
    const scoreCircle = $('score-circle');
    const circumference = 2 * Math.PI * 52;
    const offset = circumference - (sensitivity / 100) * circumference;
    setTimeout(() => {
        scoreCircle.style.strokeDashoffset = offset;
    }, 100);

    // Animate score number
    animateNumber($('score-number'), 0, sensitivity, 1500);

    // Set result text
    $('result-title').textContent = grade.emoji + ' ' + _t(grade.titleKey, grade.titleFb);
    $('result-desc').textContent = _t(grade.descKey, grade.descFb);

    // Stats
    $('stat-level').textContent = state.level;
    $('stat-correct').textContent = state.correctCount;
    $('stat-total-score').textContent = state.score;

    // Grade detail
    const gradeEl = $('result-grade');
    const gradeLines = [];
    if (sensitivity >= 75) {
        gradeLines.push(_t('result.gradeDetail.top', 'That is a high score!'));
    }
    gradeLines.push(
        _t('result.gradeDetail.level', 'You reached level') + ' ' + state.level + ' ' +
        _t('result.gradeDetail.outOf', 'out of') + ' ' + LEVELS.length
    );
    gradeLines.push(
        _t('result.gradeDetail.accuracy', 'Accuracy') + ': ' +
        Math.round(getAccuracy() * 100) + '%'
    );
    gradeEl.innerHTML = gradeLines.join('<br>');

    showDuelMatch(sensitivity);

    // Next Step Funnel Bridge
    const nextStepCard = document.getElementById('next-step-card');
    if (nextStepCard) {
        const isHigh = sensitivity >= 60 || state.level >= 12;
        const nextTitle = document.getElementById('next-step-title');
        const nextDesc = document.getElementById('next-step-desc');
        const nextCta = document.getElementById('next-step-cta');
        if (isHigh) {
            if (nextTitle) nextTitle.textContent = _t('nextStep.highTitle', 'Explore Sensory & Environmental Sensitivity');
            if (nextDesc) nextDesc.textContent = _t('nextStep.highDesc', 'See where you fall on the HSP sensory sensitivity scale.');
            if (nextCta) {
                nextCta.textContent = _t('nextStep.highCta', 'Take HSP Test →');
                nextCta.href = '/hsp-test/';
                nextCta.setAttribute('data-related-route', '/hsp-test/');
            }
        } else {
            if (nextTitle) nextTitle.textContent = _t('nextStep.lowTitle', 'Strengthen Pattern & Logic Reasoning');
            if (nextDesc) nextDesc.textContent = _t('nextStep.lowDesc', 'Challenge your visual logic and rule deduction across 10 language-neutral symbol and sequence puzzles.');
            if (nextCta) {
                nextCta.textContent = _t('nextStep.lowCta', 'Start IQ Puzzle →');
                nextCta.href = '/iq-test/';
                nextCta.setAttribute('data-related-route', '/iq-test/');
            }
        }
    }

    // GA4 event (privacy-safe technical metadata only)
    if (typeof gtag === 'function') {
        gtag('event', 'color_test_complete', {
            level_reached: state.level,
            rounds_cleared: state.correctCount
        });
    }

    preserveLanguageLinks();
    initCtaTracking();
}

// === Animate Number ===
function animateNumber(el, start, end, duration) {
    const startTime = Date.now();
    function update() {
        const elapsed = Date.now() - startTime;
        const progress = Math.min(elapsed / duration, 1);
        // Ease out
        const eased = 1 - Math.pow(1 - progress, 3);
        el.textContent = Math.round(start + (end - start) * eased);
        if (progress < 1) requestAnimationFrame(update);
    }
    requestAnimationFrame(update);
}

// === Friend Duel ===
function getDuelUrl() {
    const url = new URL('https://dopabrain.com/color-blindness/');
    const lang = window.i18n && typeof i18n.getCurrentLanguage === 'function' ? i18n.getCurrentLanguage() : 'en';
    if (lang !== 'en') url.searchParams.set('lang', lang);
    url.searchParams.set('duel', calculateSensitivity() + '-' + boardSeed.toString(36));
    url.searchParams.set('utm_source', 'share');
    url.searchParams.set('utm_medium', 'friend');
    url.searchParams.set('utm_campaign', 'color_duel');
    return url.href;
}

function showDuelInvite() {
    if (!DUEL) return;
    $('duel-invite-score').textContent = DUEL.score;
    $('duel-invite').hidden = false;
    track('color_duel_open');
}

function showDuelMatch(score) {
    if (!DUEL) return;
    const outcome = score > DUEL.score ? 'win' : score === DUEL.score ? 'tie' : 'lose';
    $('duel-you').textContent = score;
    $('duel-friend').textContent = DUEL.score;
    const text = $('duel-text');
    text.dataset.i18n = 'duel.' + outcome;
    text.textContent = _t('duel.' + outcome, '');
    $('duel-match').hidden = false;
    if (roundsPlayed === 1) track('color_duel_complete');
}

async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
    } catch (_) {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
    }
}

async function sendDuel() {
    const url = getDuelUrl();
    const text = _t('share.text', 'My color sensitivity score is') + ' ' + calculateSensitivity() + '/100. ' + _t('share.challenge', 'Can you beat me?');
    if (navigator.share) {
        try {
            await navigator.share({ text, url });
            track('share', { method: 'duel_native', content_type: 'color_blindness' });
            return;
        } catch (e) {
            if (e && e.name === 'AbortError') return;
        }
    }
    await copyText(text + '\n' + url);
    const btn = $('btn-duel');
    btn.textContent = _t('share.copied', 'Copied!');
    setTimeout(() => { btn.textContent = _t('duel.sendBtn', 'Send the challenge'); }, 2000);
    track('share', { method: 'duel_copy', content_type: 'color_blindness' });
}

// === Share Functions ===
function getShareUrl() {
    const currentLang = window.i18n && typeof i18n.getCurrentLanguage === 'function' ? i18n.getCurrentLanguage() : 'en';
    if (currentLang === 'en') return 'https://dopabrain.com/color-blindness/';
    return 'https://dopabrain.com/color-blindness/?lang=' + encodeURIComponent(currentLang);
}

function getShareText() {
    const sensitivity = calculateSensitivity();
    const url = getShareUrl();
    return _t('share.text', 'My color sensitivity score is') + ' ' + sensitivity + '/100! ' +
           _t('share.challenge', 'Can you beat me?') + '\n' + url;
}

function shareTwitter() {
    const text = encodeURIComponent(getShareText());
    window.open(`https://twitter.com/intent/tweet?text=${text}`, '_blank');
    if (typeof gtag === 'function') {
        gtag('event', 'share', { method: 'twitter', content_type: 'color_blindness' });
    }
}

async function copyURL() {
    const text = getShareText();
    const url = getShareUrl();
    const btn = $('btn-copy');

    if (navigator.share) {
        try {
            await navigator.share({
                title: document.title,
                text: text
            });
            if (typeof gtag === 'function') {
                gtag('event', 'share', { method: 'web_share', content_type: 'color_blindness' });
            }
            return;
        } catch (e) {
            if (e && e.name === 'AbortError') return;
        }
    }

    if (btn) {
        const original = btn.textContent;
        const setCopied = () => {
            btn.textContent = _t('share.copied', 'Copied!');
            setTimeout(() => { btn.textContent = original; }, 2000);
        };
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(text);
                setCopied();
            } else {
                throw new Error('Clipboard fallback');
            }
        } catch (_) {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
            setCopied();
        }
        if (typeof gtag === 'function') {
            gtag('event', 'share', { method: 'clipboard', content_type: 'color_blindness' });
        }
    }
}

// === Start Game ===
function startGame() {
    // The first round of a duel repeats the friend's boards; every later round is new.
    boardSeed = DUEL && roundsPlayed === 0 ? DUEL.seed : Math.floor(Math.random() * 0x7fffffff);
    random = seededRandom(boardSeed);
    roundsPlayed++;
    state = {
        level: 0,
        score: 0,
        lives: MAX_LIVES,
        correctCount: 0,
        timerStart: 0,
        timerInterval: null,
        isPlaying: true,
        differentIndex: -1,
    };

    showScreen(gameScreen);
    showLevelIndicator();
    setTimeout(() => {
        generateLevel();
    }, 600);
}

// === Theme Toggle ===
function initTheme() {
    const saved = localStorage.getItem('theme');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = saved || (prefersDark ? 'dark' : 'dark'); // default dark
    document.documentElement.setAttribute('data-theme', theme);
    updateThemeIcon(theme);
}

function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('theme', next);
    updateThemeIcon(next);
}

function updateThemeIcon(theme) {
    const btn = $('theme-toggle');
    btn.textContent = theme === 'dark' ? '\u2600\uFE0F' : '\u{1F319}';
}

// === Language Setup ===
function initLanguage() {
    const langToggle = $('lang-toggle');
    const langMenu = $('lang-menu');

    langToggle.addEventListener('click', () => {
        langMenu.classList.toggle('hidden');
    });

    document.querySelectorAll('.lang-option').forEach(btn => {
        btn.addEventListener('click', async () => {
            const lang = btn.dataset.lang;
            if (window.i18n) {
                await window.i18n.setLanguage(lang);
                updateActiveLang(lang);
                preserveLanguageLinks();
                // Re-update game instruction if playing
                if (state.isPlaying) {
                    gameInstruction.textContent = _t('game.instruction', 'Tap the different color!');
                }
            }
            langMenu.classList.add('hidden');
        });
    });

    // Close menu on outside click
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.language-selector')) {
            langMenu.classList.add('hidden');
        }
    });

    // Set initial active
    if (window.i18n) {
        updateActiveLang(window.i18n.getCurrentLanguage());
    }
}

function updateActiveLang(lang) {
    document.querySelectorAll('.lang-option').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.lang === lang);
    });
}

function updateCuratedResources(lang) {
    const asins = { secretLivesColor: '0143131141', interactionOfColor: '0300179359' };
    const koQueries = {
        secretLivesColor: '컬러의 비밀 카시아 세인트 클레어',
        interactionOfColor: '색채의 상호작용 요제프 알버스'
    };
    const amazonDomains = {
        en: { domain: 'amazon.com', tag: 'dopabrain-20' },
        de: { domain: 'amazon.de', tag: '' },
        fr: { domain: 'amazon.fr', tag: '' },
        es: { domain: 'amazon.es', tag: '' },
        pt: { domain: 'amazon.com', tag: 'dopabrain-20' },
        ja: { domain: 'amazon.co.jp', tag: '' }
    };
    const resolvedLang = lang || (window.i18n && window.i18n.currentLang) || 'en';
    document.querySelectorAll('#curated-resources-card .curated-item').forEach(item => {
        const key = item.dataset.curatedKey;
        const asin = asins[key];
        if (!asin) return;
        if (resolvedLang === 'ko') {
            item.href = 'https://search.kyobobook.co.kr/search?keyword=' + encodeURIComponent(koQueries[key] || key);
        } else {
            const market = amazonDomains[resolvedLang] || amazonDomains.en;
            item.href = 'https://www.' + market.domain + '/dp/' + asin + (market.tag ? ('?tag=' + market.tag) : '');
        }
        if (!item.dataset.curatedTracked) {
            item.dataset.curatedTracked = 'true';
            item.addEventListener('click', () => {
                if (typeof gtag === 'function') {
                    gtag('event', 'curated_resource_click', {
                        app_name: 'color-blindness',
                        resource_key: key,
                        content_locale: (window.i18n && window.i18n.currentLang) || resolvedLang,
                        cta_surface: 'curated_resources'
                    });
                    gtag('event', 'content_cta_click', {
                        cta_type: 'curated_book',
                        destination: item.href,
                        source: 'color_blindness'
                    });
                }
            });
        }
    });
}

function preserveLanguageLinks() {
    const lang = (window.i18n && window.i18n.currentLang) || 'en';
    updateCuratedResources(lang);
    document.querySelectorAll('a[href]').forEach(link => {
        if (link.closest('#curated-resources-card')) return;
        const href = link.getAttribute('href');
        if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('javascript:')) return;
        try {
            const url = new URL(href, window.location.origin);
            if (url.origin === window.location.origin || url.hostname === 'dopabrain.com' || url.hostname.endsWith('.dopabrain.com')) {
                if (lang) {
                    url.searchParams.set('lang', lang);
                }
                if (link.closest('.related-grid') || link.classList.contains('related-card')) {
                    url.searchParams.set('source', 'color_blindness_rec');
                }
                link.href = url.pathname + url.search;
            }
        } catch (e) {}
    });
}

function initCtaTracking() {
    document.querySelectorAll('.related-card, .back-link, .next-step-cta').forEach(link => {
        if (link.dataset.hasCtaListener) return;
        link.dataset.hasCtaListener = 'true';
        link.addEventListener('click', function() {
            if (typeof gtag === 'function') {
                gtag('event', 'content_cta_click', {
                    cta_type: this.classList.contains('next-step-cta') ? 'next_step_card' : (this.classList.contains('related-card') ? 'companion_card' : 'back_link'),
                    destination: this.getAttribute('href') || '',
                    source: 'color_blindness'
                });
            }
        });
    });
}

// === Init ===
async function init() {
    initTheme();

    // Load i18n
    if (window.i18n) {
        await window.i18n.loadTranslations(window.i18n.currentLang);
        window.i18n.updateUI();
    }

    initLanguage();
    preserveLanguageLinks();
    initCtaTracking();

    // Event listeners
    $('btn-start').addEventListener('click', startGame);
    $('btn-retry').addEventListener('click', startGame);
    $('btn-twitter').addEventListener('click', shareTwitter);
    $('btn-copy').addEventListener('click', copyURL);
    $('btn-duel').addEventListener('click', sendDuel);
    showDuelInvite();
    $('theme-toggle').addEventListener('click', toggleTheme);

    // Hide loader
    const loader = $('app-loader');
    if (loader) {
        loader.classList.add('hidden');
    }
}

// Wait for DOM + i18n
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(init, 100));
} else {
    setTimeout(init, 100);
}

})();
