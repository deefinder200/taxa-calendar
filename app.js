// ============================================
// OBSERVATION CALENDAR
// ============================================

const API = 'https://api.inaturalist.org/v2';
const PER_PAGE = 200; // The most iNaturalist returns per request
const STORAGE_KEY = 'taxa-calendar';
const DEFAULT_TAXA = { id: 48460, label: 'Life' }; // Every living thing

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// The smallest count for each color, used by the calendar, the ring and both legends.
// The colors are .level-0 to .level-5 in style.css.
const LEVELS = [
    { from: 0, label: '0' },
    { from: 1, label: '1-4' },
    { from: 5, label: '5-9' },
    { from: 10, label: '10-19' },
    { from: 20, label: '20-29' },
    { from: 30, label: '30+' }
];

const state = {
    settings: null, // { username, taxa: { id, label } } behind the calendar on screen
    taxa: null,     // The taxa picked in the form: { id, label }
    days: new Map(), // 'yyyy-mm-dd' -> { total, noTime, hours: [24 counts] }
    year: new Date().getFullYear(),
    firstYear: null,
    lastYear: null
};

const $ = id => document.getElementById(id);
const plural = count => `${count.toLocaleString('en-US')} observation${count === 1 ? '' : 's'}`;
const levelClass = count => `level-${LEVELS.findLastIndex(level => count >= level.from)}`;

function element(tag, className, text = '') {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
}

// ============================================
// SAVED SETTINGS
// ============================================

function readSettings() {
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
        return saved?.username && saved?.taxa?.id ? saved : null;
    } catch {
        return null;
    }
}

function saveSettings(settings) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
        // Storage can be turned off. The calendar still works, it just asks again next time.
    }
}

// ============================================
// INATURALIST
// ============================================

async function request(route, params, tries = 3) {
    const response = await fetch(`${API}${route}?${new URLSearchParams(params)}`);
    if ((response.status === 429 || response.status >= 500) && tries > 1) { // iNaturalist is busy
        await new Promise(resolve => setTimeout(resolve, 2000));
        return request(route, params, tries - 1);
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.errors?.[0]?.message || `Status ${response.status}`);
    return data.results;
}

async function fetchObservations({ username, taxa }, onProgress) {
    const params = {
        user_id: username,
        taxon_id: taxa.id,
        order: 'desc',
        order_by: 'id',
        per_page: PER_PAGE,
        fields: 'id,observed_on_details,time_observed_at'
    };
    const observations = [];
    let page;
    do {
        page = await request('/observations', params);
        observations.push(...page);
        onProgress(observations.length);
        params.id_below = page.at(-1)?.id; // Continue below the last one. Page numbers stop at 10,000.
    } while (page.length === PER_PAGE);
    return observations;
}

async function fetchTaxa(query) {
    const results = await request('/taxa/autocomplete', { q: query, locale: 'en', fields: 'id,name,preferred_common_name' });
    return results.map(toTaxa);
}

function toTaxa({ id, name, preferred_common_name: common }) {
    const hasCommonName = common && common.toLowerCase() !== name.toLowerCase();
    return { id, label: hasCommonName ? `${common} (${name})` : name };
}

// Find a taxa by its number or its name. An exact name wins, otherwise iNaturalist's best match.
async function findTaxa(text) {
    if (/^\d+$/.test(text)) {
        const results = await request(`/taxa/${text}`, { locale: 'en', fields: 'id,name,preferred_common_name' });
        return results.map(toTaxa)[0];
    }
    const results = await fetchTaxa(text);
    const names = ({ label }) => label.toLowerCase().split(/ \(|\)/);
    return results.find(taxa => names(taxa).includes(text.toLowerCase())) ?? results[0];
}

// Count the observations for each day and hour
function groupByDay(observations) {
    const days = new Map();
    observations.forEach(({ observed_on_details: observed, time_observed_at: time }) => {
        if (!observed) return;
        if (!days.has(observed.date)) days.set(observed.date, { total: 0, noTime: 0, hours: Array(24).fill(0) });
        const day = days.get(observed.date);
        day.total++;
        if (time) day.hours[observed.hour]++;
        else day.noTime++;
    });
    return days;
}

// ============================================
// LOADING A CALENDAR
// ============================================

// Show the calendar from the address (#username=...&taxa=...&year=...). The saved settings fill in what it leaves out.
async function openCalendar() {
    const link = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
    const saved = readSettings();
    const username = link.username?.trim() || saved?.username || '';

    state.taxa = saved?.taxa ?? DEFAULT_TAXA;
    if (link.taxa?.trim()) {
        try {
            state.taxa = await findTaxa(link.taxa.trim());
            if (!state.taxa) showMessage(`No taxa found for "${link.taxa}".`);
        } catch (error) {
            console.error(error);
            state.taxa = null;
            showMessage(`The taxa "${link.taxa}" didn't load. Please search for it instead.`);
        }
    }
    $('username').value = username;
    $('taxa').value = state.taxa?.label ?? link.taxa;

    if (!username) openWelcome();
    else if (state.taxa) load({ username, taxa: state.taxa }, { year: Number(link.year), isLink: Boolean(link.username || link.taxa) });
}

// The address of the calendar on screen
function createHash() {
    return `#${new URLSearchParams({ username: state.settings.username, taxa: state.settings.taxa.id, year: state.year })}`;
}

// If the page was opened with options in its address, keep them up to date
function updateAddress() {
    if (location.hash && state.settings) history.replaceState(null, '', createHash());
}

// Someone else's link (isLink) doesn't replace the saved settings
async function load(settings, { year, isLink = false } = {}) {
    showMessage('');
    const showProgress = count => $('loadingCount').textContent = count ? `${plural(count)} so far` : '';
    showProgress(0);
    $('loading').showModal();
    try {
        const days = groupByDay(await fetchObservations(settings, showProgress));
        if (!days.size) throw new Error('No observations');
        const years = [...days.keys()].map(date => Number(date.slice(0, 4)));
        Object.assign(state, { settings, days, firstYear: Math.min(...years), lastYear: Math.max(...years) });
        if (!isLink) saveSettings(settings);
        $('welcome').close();
        showYear(Math.min(Math.max(year || state.lastYear, state.firstYear), state.lastYear));
    } catch (error) {
        showMessage(explain(error, settings));
    } finally {
        $('loading').close();
    }
}

function explain(error, { username, taxa }) {
    if (error.message === 'No observations') return `${username} has no observations of ${taxa.label} yet.`;
    if (error.message.startsWith('Unknown user_id')) return `iNaturalist doesn't know the username "${username}".`;
    console.error(error);
    return "The observations didn't load. Please try again in a minute.";
}

// ============================================
// SETTINGS FORM
// ============================================

function setUpForm() {
    $('settings').addEventListener('submit', event => {
        event.preventDefault();
        submitForm();
    });
    $('username').addEventListener('change', () => {
        if (!$('welcome').open) submitForm();
    });
    setUpTaxaSearch();
}

function submitForm() {
    const username = $('username').value.trim();
    if (!username) return showMessage('Please enter an iNaturalist username.');
    if (!state.taxa) return showMessage('Please choose a taxa from the list.');
    const isShown = username === state.settings?.username && state.taxa.id === state.settings.taxa.id;
    if (isShown) return showMessage('');
    if (!$('loading').open) load({ username, taxa: state.taxa }).then(updateAddress);
}

function showMessage(text) {
    $('message').textContent = text;
}

// The first visit asks for the settings in a dialog, later visits have them in the header
function openWelcome() {
    $('welcome').append($('settings'));
    $('welcome').showModal();
}

function setUpTaxaSearch() {
    const input = $('taxa');
    const list = $('taxaOptions');
    let timer;
    let options = [];
    let active = -1;

    const close = () => {
        clearTimeout(timer);
        list.hidden = true;
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
    };

    const highlight = index => {
        active = index;
        [...list.children].forEach((item, i) => item.setAttribute('aria-selected', i === index));
        if (index < 0) return;
        list.children[index].scrollIntoView({ block: 'nearest' });
        input.setAttribute('aria-activedescendant', list.children[index].id);
    };

    const choose = taxa => {
        state.taxa = taxa;
        input.value = taxa.label;
        close();
        showMessage('');
        if (!$('welcome').open) submitForm();
    };

    const search = async () => {
        const query = input.value.trim();
        try {
            const found = query ? await fetchTaxa(query) : [];
            if (query !== input.value.trim() || document.activeElement !== input) return; // They typed on or left
            options = found;
        } catch (error) {
            console.error(error);
            return showMessage("The taxa search didn't work. Please try again.");
        }
        list.replaceChildren(...options.map((taxa, i) => {
            const item = element('li', '', taxa.label);
            item.id = `taxa-${i}`;
            item.setAttribute('role', 'option');
            item.addEventListener('mousedown', event => event.preventDefault()); // Keep the focus in the textbox
            item.addEventListener('click', () => choose(taxa));
            return item;
        }));
        highlight(-1);
        list.hidden = !options.length;
        input.setAttribute('aria-expanded', String(!list.hidden));
        showMessage(query && !options.length ? `No taxa found for "${query}".` : '');
    };

    input.addEventListener('focus', () => input.select());
    input.addEventListener('input', () => {
        close();
        state.taxa = null;
        timer = setTimeout(search, 500);
    });
    input.addEventListener('keydown', event => {
        if (list.hidden) return;
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (step) highlight((active + step + options.length) % options.length);
        else if (event.key === 'Enter') choose(options[Math.max(active, 0)]);
        else if (event.key === 'Escape') close();
        else return;
        event.preventDefault();
    });
    input.addEventListener('blur', () => {
        close();
        if (state.taxa || !state.settings) return;
        state.taxa = state.settings.taxa; // Nothing picked, so go back to the taxa on screen
        input.value = state.taxa.label;
    });
}

// ============================================
// CALENDAR VIEW
// ============================================

function showYear(year) {
    state.year = year;
    $('year').textContent = year;
    $('previousYear').textContent = `‹ ${year - 1}`;
    $('nextYear').textContent = `${year + 1} ›`;
    $('previousYear').hidden = !(year > state.firstYear) || !state.days.size;
    $('nextYear').hidden = !(year < state.lastYear) || !state.days.size;
    $('calendar').replaceChildren(...MONTHS.map((_, month) => createMonth(year, month)));
    $('linkText').hidden = !state.settings;
    if (!state.settings) return;
    $('link').href = createHash();
    $('link').textContent = createHash();
}

function changeYear(step) {
    showYear(state.year + step);
    updateAddress();
}

function createMonth(year, month) {
    const section = element('section', 'month');
    const grid = element('div', 'dates');
    const firstWeekday = new Date(year, month, 1).getDay();
    const lastDate = new Date(year, month + 1, 0).getDate();
    const cells = Math.ceil((firstWeekday + lastDate) / 7) * 7;

    grid.append(...WEEKDAYS.map(day => element('span', 'weekday', day)));
    for (let i = 0; i < cells; i++) {
        const date = i - firstWeekday + 1;
        const isInMonth = date >= 1 && date <= lastDate;
        grid.append(isInMonth
            ? createDate(year, month, date)
            : element('span', 'date other-month', new Date(year, month, date).getDate()));
    }
    section.append(element('h2', '', MONTHS[month]), grid);
    return section;
}

function createDate(year, month, date) {
    const key = [year, String(month + 1).padStart(2, '0'), String(date).padStart(2, '0')].join('-');
    const day = state.days.get(key);
    if (!day) return element('span', 'date level-0', date);

    const button = element('button', `date ${levelClass(day.total)}`, date);
    button.type = 'button';
    button.setAttribute('aria-label', `${MONTHS[month]} ${date}, ${plural(day.total)}`);
    const show = () => {
        const box = button.getBoundingClientRect();
        showTooltip(plural(day.total), box.right, box.bottom);
    };
    button.addEventListener('mouseenter', show);
    button.addEventListener('focus', () => button.matches(':focus-visible') && show());
    button.addEventListener('mouseleave', hideTooltip);
    button.addEventListener('blur', hideTooltip);
    button.addEventListener('click', () => openDay(new Date(year, month, date), day));
    return button;
}

// ============================================
// DAY VIEW
// ============================================

const RING = { x: 242, y: 176, inner: 64, outer: 128, pull: 34 };

const hourName = hour => `${hour % 12 || 12}${hour < 12 ? 'am' : 'pm'}`;

// A point on the ring. Midnight is at the bottom and the hours go clockwise, so 6am is on the left.
function ringPoint(hour, radius) {
    const angle = Math.PI / 2 + hour * Math.PI / 12;
    return [RING.x + radius * Math.cos(angle), RING.y + radius * Math.sin(angle)].map(n => Number(n.toFixed(2)));
}

function svg(tag, attributes, ...children) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
    node.append(...children);
    return node;
}

function openDay(date, day) {
    hideTooltip();
    $('dayTitle').textContent = date.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    $('noTime').textContent = day.noTime ? `${day.noTime} without a time of day, so not on the circle` : '';
    drawRing(day);
    $('dayView').showModal();
}

function drawRing({ total, hours }) {
    const { x, y, inner, outer } = RING;
    const slices = hours.map(createSlice);
    const counted = hours.flatMap((count, hour) => count ? `${hourName(hour)}: ${count}` : []);
    $('ring').setAttribute('aria-label', `${plural(total)}. ${counted.join(', ')}`);
    $('ring').replaceChildren(
        // Shading along both edges of the ring
        svg('defs', {}, svg('radialGradient', { id: 'shade', gradientUnits: 'userSpaceOnUse', cx: x, cy: y, r: outer },
            ...[[inner / outer, 0.26], [0.62, 0], [0.84, 0], [1, 0.26]].map(([offset, opacity]) => svg('stop', { offset, 'stop-opacity': opacity })))),
        ...[0, 6, 12, 18].map(createHourLabel),
        svg('g', { class: 'slices' }, ...slices.map(slice => slice.drawing)),
        svg('text', { class: 'total', x, y }, String(total)),
        ...slices.map(slice => slice.target)
    );
}

function createSlice(count, hour) {
    const { inner, outer, pull } = RING;
    const corners = [ringPoint(hour, inner), ringPoint(hour, outer), ringPoint(hour + 1, outer), ringPoint(hour + 1, inner)];
    const d = `M${corners[0]}L${corners[1]}A${outer} ${outer} 0 0 1 ${corners[2]}L${corners[3]}A${inner} ${inner} 0 0 0 ${corners[0]}Z`;
    const [textX, textY] = ringPoint(hour + 0.5, (inner + outer) / 2);
    const [pullX, pullY] = ringPoint(hour + 0.5, pull);

    const drawing = svg('g', { class: 'slice' }, svg('path', { d, class: levelClass(count) }), svg('path', { d, fill: 'url(#shade)' }));
    if (count) drawing.append(svg('text', { x: textX, y: textY }, String(count)));
    drawing.style.setProperty('--pull', `${pullX - RING.x}px, ${pullY - RING.y}px`);

    // The slice slides away from the mouse, so a still copy on top does the listening
    const target = svg('path', { d, class: 'target' });
    const show = event => {
        drawing.classList.add('is-pulled');
        showTooltip(`${hourName(hour)}: ${count}`, event.clientX, event.clientY);
    };
    target.addEventListener('pointermove', show);
    target.addEventListener('click', show); // For touch screens
    target.addEventListener('pointerleave', () => {
        drawing.classList.remove('is-pulled');
        hideTooltip();
    });
    return { drawing, target };
}

// An hour outside the ring with a bent line to it, always at the start of the hour's slice
function createHourLabel(hour) {
    const [startX, startY] = ringPoint(hour, RING.outer);
    const [bendX, bendY] = ringPoint(hour, RING.outer + 26);
    const side = hour === 12 || hour === 18 ? 1 : -1;
    const endX = bendX + side * 10;
    return svg('g', { class: 'hour-label' },
        svg('polyline', { points: `${startX},${startY} ${bendX},${bendY} ${endX},${bendY}` }),
        svg('text', { x: endX + side * 8, y: bendY, 'text-anchor': side > 0 ? 'start' : 'end' }, hourName(hour)));
}

function setUpDayView() {
    $('closeDay').addEventListener('click', () => $('dayView').close());
    $('dayView').addEventListener('click', event => {
        if (event.target === $('dayView')) $('dayView').close(); // Outside the content
    });
    $('dayView').addEventListener('close', hideTooltip);
}

// ============================================
// TOOLTIP AND LEGENDS
// ============================================

// Show the tooltip just below and to the right of a point, or on the other side near an edge
function showTooltip(text, x, y) {
    const tooltip = $('tooltip');
    tooltip.textContent = text;
    if (!tooltip.matches(':popover-open')) tooltip.showPopover();
    const { offsetWidth: width, offsetHeight: height } = tooltip;
    tooltip.style.left = `${x + 8 + width > innerWidth ? Math.max(4, x - width - 8) : x + 8}px`;
    tooltip.style.top = `${y + 8 + height > innerHeight ? y - height - 40 : y + 8}px`;
}

function hideTooltip() {
    if ($('tooltip').matches(':popover-open')) $('tooltip').hidePopover();
}

function createLegend() {
    return LEVELS.map(level => element('span', levelClass(level.from), level.label));
}

// ============================================
// INSTRUCTIONS TAB
// ============================================

function setUpInstructions() {
    const tab = $('instructions');
    document.addEventListener('click', event => {
        if (!tab.contains(event.target)) tab.open = false;
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') tab.open = false;
    });
}

// ============================================
// START
// ============================================

function start() {
    $('calendarLegend').append(...createLegend());
    $('ringLegend').append(...createLegend());
    $('previousYear').addEventListener('click', () => changeYear(-1));
    $('nextYear').addEventListener('click', () => changeYear(1));
    setUpForm();
    setUpDayView();
    setUpInstructions();
    window.addEventListener('hashchange', () => location.reload());
    $('loading').addEventListener('cancel', event => event.preventDefault());
    $('welcome').addEventListener('close', () => $('header').prepend($('settings')));

    showYear(state.year);
    openCalendar();
}

start();
