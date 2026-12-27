/**
 * HEALTH DASHBOARD CARD
 * Suivi de la santé, de la forme, du sommeil et du poids pour Home Assistant.
 * https://github.com/xez7082/health-dashboard-card
 */

const VERSION = '7.0.0';

const CATEGORIES = {
  forme:     { label: 'Forme',     emoji: '⚡', color: '#22d3ee' },
  sommeil:   { label: 'Sommeil',   emoji: '🌙', color: '#a5b4fc' },
  sante:     { label: 'Santé',     emoji: '🩺', color: '#34d399' },
  nutrition: { label: 'Nutrition', emoji: '🥗', color: '#fbbf24' },
};
const DEFAULT_CATEGORY = 'forme';
const DEFAULT_ICON = 'mdi:heart';

/* ------------------------------------------------------------------ */
/*  Outils                                                             */
/* ------------------------------------------------------------------ */

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);

/** Nombre strict : « 82,5 » → 82.5, mais « 2026-05-02 », « unknown » ou '' → null. */
const toNumber = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string' || !v.trim()) return null;
  const n = Number(v.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

const categoryOf = (key) => CATEGORIES[key] || {
  label: key.charAt(0).toUpperCase() + key.slice(1), emoji: '📊', color: '#94a3b8',
};

const safeColor = (color, fallback) =>
  (typeof color === 'string' && color && CSS.supports('color', color) ? color : fallback);

const initial = (name) => ([...String(name || '?').trim()][0] || '?').toUpperCase();

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Copie la configuration et la ramène au format actuel. Accepte aussi :
 *  - person1 / person2 / current_view (versions 1 à 4) ;
 *  - people sous forme d'objet unique (versions 5 et 6) ;
 *  - « category » et « color » à la place de « cat » et « col ».
 */
function normalizeConfig(raw) {
  if (!isObject(raw)) throw new Error('Configuration invalide');
  const config = JSON.parse(JSON.stringify(raw));

  let people = Array.isArray(config.people) ? config.people
    : isObject(config.people) ? [config.people] : [];

  const legacyKeys = Object.keys(config)
    .filter((k) => /^person\d+$/.test(k))
    .sort((a, b) => a.slice(6) - b.slice(6));
  if (!people.length && legacyKeys.length) {
    people = legacyKeys.map((k) => config[k]);
    const view = legacyKeys.indexOf(config.current_view);
    if (config.current_person_idx === undefined && view > 0) config.current_person_idx = view;
  }
  legacyKeys.forEach((k) => delete config[k]);
  delete config.current_view;

  people = people.filter(isObject);
  if (!people.length) people = [{ name: 'Moi' }];

  config.people = people.map((person) => ({
    ...person,
    sensors: (Array.isArray(person.sensors) ? person.sensors : []).filter(isObject).map((s) => {
      const { category, color, ...sensor } = s;
      sensor.cat = String(sensor.cat || category || DEFAULT_CATEGORY);
      if (!sensor.col && color) sensor.col = color;
      return sensor;
    }),
  }));

  const idx = Math.trunc(Number(config.current_person_idx));
  config.current_person_idx = idx >= 0 && idx < config.people.length ? idx : 0;
  return config;
}

function formatNumber(hass, n, digits = {}) {
  const locale = hass?.locale || {};
  const language = locale.language || hass?.language || 'fr';
  const formats = {
    comma_decimal: ['en-US', 'en'],
    decimal_comma: ['de', 'es', 'it'],
    space_comma: ['fr', 'sv', 'cs'],
    quote_decimal: ['de-CH'],
    system: undefined,
  };
  const target = locale.number_format in formats ? formats[locale.number_format] : language;
  const options = { maximumFractionDigits: 2, ...digits };
  if (locale.number_format === 'none') options.useGrouping = false;
  try {
    return new Intl.NumberFormat(target, options).format(n);
  } catch (_) {
    return new Intl.NumberFormat('fr', options).format(n);
  }
}

/** Progression vers l'objectif, que l'on cherche à perdre ou à prendre du poids. */
function weightProgress(current, start, ideal) {
  if (start === null || ideal === null || start === ideal) return null;
  const ratio = (start - current) / (start - ideal);
  return { percent: Math.round(Math.min(1, Math.max(0, ratio)) * 100), reached: ratio >= 1 };
}

/* ------------------------------------------------------------------ */
/*  Carte                                                              */
/* ------------------------------------------------------------------ */

const CARD_STYLE = `
  :host { display: block; height: 100%; }
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  button { font: inherit; color: inherit; cursor: pointer; }
  button:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }

  ha-card {
    --accent: var(--hdc-accent, #22d3ee);
    --text: var(--hdc-text, #f8fafc);
    --muted: var(--hdc-muted, #cbd5e1);
    display: flex; flex-direction: column;
    min-height: 100%;
    overflow: hidden;
    container-type: inline-size;
    font-family: var(--ha-font-family-body, 'Roboto', 'Segoe UI', sans-serif);
    color: var(--text);
    background: var(--hdc-background, #0d1321);
    border: 1px solid #334155;
    border-radius: var(--ha-card-border-radius, 20px);
  }
  ha-card.sized { height: var(--hdc-height); min-height: 0; }
  ha-card.sized.free { height: auto; min-height: var(--hdc-height); }
  .stripe { flex: none; height: 3px; background: linear-gradient(90deg, #22d3ee, #818cf8, #34d399); }

  .hero {
    flex: none; display: flex; align-items: center; flex-wrap: wrap; gap: 10px 14px;
    padding: 10px 14px; background: #111827; border-bottom: 1px solid #334155;
  }
  .avatar {
    flex: none; width: 52px; height: 52px; border-radius: 50%; overflow: hidden;
    display: flex; align-items: center; justify-content: center;
    background: #1e293b; border: 2px solid var(--accent);
    font-size: 22px; font-weight: 800; color: var(--accent);
  }
  .avatar img { width: 100%; height: 100%; object-fit: cover; object-position: top; }
  .name { font-size: 20px; font-weight: 700; line-height: 1.2; overflow-wrap: anywhere; }
  .subtitle { font-size: 14px; color: var(--muted); }
  .ecg { flex: 1; min-width: 60px; height: 32px; overflow: hidden; position: relative; opacity: .6; }
  .ecg svg { position: absolute; inset: 0 auto 0 0; width: 200%; height: 100%; animation: ecg 3s linear infinite; }
  .ecg path { stroke: var(--accent); }
  @keyframes ecg { to { transform: translateX(-50%); } }
  .people { display: flex; flex-wrap: wrap; gap: 8px; margin-left: auto; }
  .people button {
    min-height: 48px; min-width: 48px; padding: 0 18px; border-radius: 24px;
    background: #1e293b; border: 2px solid #64748b; font-size: 16px; font-weight: 700;
  }
  .people button[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: #06121f; }

  .body { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 10px; padding: 10px; }
  .section {
    flex: 1 0 auto; display: flex; flex-direction: column;
    border: 1px solid var(--c); border-radius: 14px; background: rgba(255,255,255,.03);
  }
  .section h3 { padding: 8px 12px 0; font-size: 15px; font-weight: 700; color: var(--c); line-height: 1.3; }
  .grid {
    flex: 1; display: grid; gap: 8px; padding: 8px 10px 10px;
    grid-template-columns: repeat(auto-fit, minmax(116px, 1fr));
  }
  .tile {
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
    min-height: 88px; min-width: 0; padding: 8px 6px; text-align: center;
    background: #1b2436; border: 1px solid var(--c); border-radius: 12px;
  }
  .tile[disabled] { cursor: default; }
  .icon { color: var(--c); font-size: 22px; line-height: 1; --mdc-icon-size: 24px; }
  .label { font-size: 14px; line-height: 1.2; color: var(--muted); max-width: 100%; overflow-wrap: anywhere; }
  .value { font-size: 20px; line-height: 1.15; font-weight: 700; max-width: 100%; overflow-wrap: anywhere; }
  .value.long { font-size: 16px; }
  .value.off { font-size: 14px; font-weight: 500; color: var(--muted); }

  .weight {
    flex: none; display: block; width: 100%; text-align: left; padding: 12px 16px;
    background: #111827; border: 1px solid var(--accent); border-radius: 14px;
  }
  .row { display: flex; justify-content: space-between; align-items: flex-end; gap: 6px 14px; flex-wrap: wrap; }
  .current { font-size: 30px; font-weight: 800; line-height: 1.1; color: var(--accent); }
  .current.off { font-size: 18px; color: var(--muted); }
  .right { text-align: right; margin-left: auto; }
  .diff { font-size: 20px; font-weight: 700; }
  .good { color: #4ade80; }
  .bad { color: #fca5a5; }
  .track { height: 10px; margin: 10px 0 8px; border-radius: 5px; background: #334155; overflow: hidden; }
  .bar { height: 100%; width: 0; border-radius: 5px; background: linear-gradient(90deg, #22d3ee, #34d399); transition: width .8s ease; }
  .marks { font-size: 14px; color: var(--muted); }
  .empty { flex: 1; display: grid; place-items: center; min-height: 120px; padding: 16px; font-size: 16px; line-height: 1.5; color: var(--muted); text-align: center; }
  [hidden] { display: none !important; }

  /* Hauteur imposée : on resserre avant d'agrandir la carte, jamais sous 12 px. */
  .tight .hero { padding: 6px 12px; }
  .tight .body { gap: 6px; padding: 6px; }
  .tight .section h3 { padding: 4px 10px 0; font-size: 14px; }
  .tight .grid { gap: 6px; padding: 4px 6px 6px; }
  .tight .tile { min-height: 64px; padding: 4px; gap: 1px; }
  .tight .icon { font-size: 18px; --mdc-icon-size: 18px; }
  .tight .label { font-size: 13px; }
  .tight .value { font-size: 18px; }
  .tight .value.long { font-size: 14px; }
  .tight .weight { padding: 6px 12px; }
  .tight .current { font-size: 24px; }
  .tight .track { margin: 6px 0 4px; height: 8px; }
  .tighter .icon { display: none; }
  .tighter .tile { min-height: 48px; }
  .tighter .label { font-size: 12px; }
  .tighter .value { font-size: 16px; }

  @container (max-width: 560px) { .ecg { display: none; } .people { margin-left: 0; } }
  @media (prefers-reduced-motion: reduce) { .ecg svg { animation: none; } .bar { transition: none; } }
`;

class HealthDashboardCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._idx = 0;
    this._seen = null;
  }

  static getConfigElement() { return document.createElement('health-dashboard-card-editor'); }

  static getStubConfig(hass) {
    const weight = Object.values(hass?.states || {})
      .find((s) => s.entity_id.startsWith('sensor.') && s.attributes.device_class === 'weight');
    return {
      current_person_idx: 0,
      people: [{ name: 'Moi', weight_entity: weight?.entity_id || '', start: 80, ideal: 75, image: '', sensors: [] }],
    };
  }

  setConfig(config) {
    const next = normalizeConfig(config);
    const previousDefault = this._config?.current_person_idx;
    // La personne choisie à l'écran est gardée tant que le profil par défaut ne change pas.
    if (previousDefault !== next.current_person_idx || this._idx >= next.people.length) {
      this._idx = next.current_person_idx;
    }
    this._config = next;
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._update();
  }

  get hass() { return this._hass; }

  getCardSize() {
    const sections = this._config ? this._sections().length : 1;
    return 3 + sections * 3;
  }

  getGridOptions() { return { columns: 12, min_columns: 6, rows: 'auto' }; }

  connectedCallback() {
    this._observer ??= new ResizeObserver(() => this._fit());
    this._observer.observe(this);
  }

  disconnectedCallback() { this._observer?.disconnect(); }

  get _person() { return this._config.people[this._idx]; }

  _sections() {
    const groups = new Map(Object.keys(CATEGORIES).map((k) => [k, []]));
    this._person.sensors.forEach((sensor, i) => {
      if (!groups.has(sensor.cat)) groups.set(sensor.cat, []);
      groups.get(sensor.cat).push({ sensor, i });
    });
    return [...groups].filter(([, items]) => items.length);
  }

  _render() {
    const { people, height } = this._config;
    const person = this._person;
    const sections = this._sections();
    const name = person.name || `Profil ${this._idx + 1}`;

    const tile = ({ sensor, i }, cat) => {
      const icon = sensor.icon || '';
      const iconHtml = icon && !icon.includes(':')
        ? `<span class="icon" aria-hidden="true">${esc(icon)}</span>`
        : `<ha-icon class="icon" data-icon="${i}" icon="${esc(icon || DEFAULT_ICON)}"></ha-icon>`;
      return `
        <button class="tile" type="button" data-entity="${esc(sensor.entity)}" ${sensor.entity ? '' : 'disabled'}
          style="--c:${esc(safeColor(sensor.col, cat.color))}">
          ${iconHtml}
          <span class="label" data-label="${i}">${esc(sensor.name || sensor.entity || 'Capteur')}</span>
          <span class="value off" data-value="${i}">—</span>
        </button>`;
    };

    this.shadowRoot.innerHTML = `
      <style>${CARD_STYLE}</style>
      <ha-card>
        <div class="stripe"></div>
        <div class="hero">
          <div class="avatar">${person.image ? `<img src="${esc(person.image)}" alt="">` : esc(initial(name))}</div>
          <div>
            <div class="name">${esc(name)}</div>
            <div class="subtitle">${esc(this._config.title || 'Tableau de bord santé')}</div>
          </div>
          <div class="ecg" aria-hidden="true">
            <svg viewBox="0 0 200 30" fill="none" preserveAspectRatio="none">
              <path vector-effect="non-scaling-stroke" stroke-width="2" stroke-linejoin="round" d="M0,15 L25,15 L32,4 L39,26 L46,2 L53,28 L60,15 L125,15 L132,4 L139,26 L146,2 L153,28 L160,15 L200,15"/>
            </svg>
          </div>
          ${people.length > 1 ? `
            <div class="people" role="group" aria-label="Choix de la personne">
              ${people.map((p, i) => `<button type="button" data-person="${i}" aria-pressed="${i === this._idx}">${esc(p.name || `Profil ${i + 1}`)}</button>`).join('')}
            </div>` : ''}
        </div>
        <div class="body">
          ${sections.map(([key, items]) => {
            const cat = categoryOf(key);
            return `
              <section class="section" style="--c:${cat.color}">
                <h3>${cat.emoji} ${esc(cat.label)}</h3>
                <div class="grid">${items.map((item) => tile(item, cat)).join('')}</div>
              </section>`;
          }).join('')}
          ${!sections.length && !person.weight_entity
            ? '<div class="empty">Aucun capteur configuré.<br>Ajoutez-en avec l’éditeur de la carte.</div>' : ''}
          ${person.weight_entity ? `
            <button class="weight" type="button" data-entity="${esc(person.weight_entity)}">
              <div class="row">
                <div><div class="marks">⚖️ Poids actuel</div><div class="current off" id="current">—</div></div>
                <div class="right"><div class="diff" id="diff"></div><div class="marks" id="percent"></div></div>
              </div>
              <div id="goal" hidden>
                <div class="track"><div class="bar" id="bar"></div></div>
                <div class="row marks"><span id="start"></span><span id="left"></span><span id="ideal"></span></div>
              </div>
            </button>` : ''}
        </div>
      </ha-card>`;

    const card = this.shadowRoot.querySelector('ha-card');
    const size = typeof height === 'number' || /^\d+$/.test(height || '') ? `${height}px` : height;
    if (size && size !== 'auto' && CSS.supports('height', size)) {
      card.classList.add('sized');
      card.style.setProperty('--hdc-height', size);
    }

    const img = this.shadowRoot.querySelector('.avatar img');
    img?.addEventListener('error', () => { img.parentElement.textContent = initial(name); });

    this.shadowRoot.querySelectorAll('[data-person]').forEach((b) => b.addEventListener('click', () => {
      this._idx = Number(b.dataset.person);
      this._render();
      this.shadowRoot.querySelector(`[data-person="${this._idx}"]`)?.focus({ preventScroll: true });
    }));
    this.shadowRoot.querySelectorAll('[data-entity]').forEach((b) => b.addEventListener('click', () => {
      if (!b.dataset.entity) return;
      this.dispatchEvent(new CustomEvent('hass-more-info', {
        detail: { entityId: b.dataset.entity }, bubbles: true, composed: true,
      }));
    }));

    this._seen = null;
    this._update();
    this._fit();
  }

  /** Texte affiché pour un capteur ; ok = false si la valeur n'est pas exploitable. */
  _display(sensor) {
    if (!sensor.entity) return { text: 'À configurer', ok: false };
    const state = this._hass.states[sensor.entity];
    if (!state) return { text: 'Introuvable', ok: false };
    if (state.state === 'unavailable') return { text: 'Indisponible', ok: false };
    if (state.state === 'unknown' || state.state === '') return { text: 'Inconnu', ok: false };

    const unit = String(sensor.unit || '').trim();
    const n = toNumber(state.state);
    if (n === null) {
      const text = this._hass.formatEntityState?.(state) ?? state.state;
      return { text: unit ? `${text}\u00a0${unit}` : text, ok: true };
    }
    const decimals = toNumber(sensor.decimals);
    const digits = decimals === null ? {}
      : { minimumFractionDigits: Math.min(6, Math.max(0, Math.trunc(decimals))), maximumFractionDigits: Math.min(6, Math.max(0, Math.trunc(decimals))) };
    const shownUnit = unit || state.attributes.unit_of_measurement || '';
    return { text: formatNumber(this._hass, n, digits) + (shownUnit ? `\u00a0${shownUnit}` : ''), ok: true };
  }

  _update() {
    if (!this._hass || !this._config) return;
    const person = this._person;

    // Home Assistant appelle ce code à chaque changement d'état : on ignore ceux qui ne nous concernent pas.
    const seen = [this._hass.locale, person.weight_entity && this._hass.states[person.weight_entity],
      ...person.sensors.map((s) => this._hass.states[s.entity])];
    if (this._seen && seen.length === this._seen.length && seen.every((v, i) => v === this._seen[i])) return;
    this._seen = seen;

    const $ = (selector) => this.shadowRoot.querySelector(selector);
    person.sensors.forEach((sensor, i) => {
      const { text, ok } = this._display(sensor);
      const value = $(`[data-value="${i}"]`);
      value.textContent = text;
      value.classList.toggle('off', !ok);
      value.classList.toggle('long', ok && text.length > 12);
      const attributes = this._hass.states[sensor.entity]?.attributes;
      if (!sensor.name && attributes?.friendly_name) $(`[data-label="${i}"]`).textContent = attributes.friendly_name;
      if (!sensor.icon && attributes?.icon) $(`[data-icon="${i}"]`)?.setAttribute('icon', attributes.icon);
    });

    if (person.weight_entity) this._updateWeight(person, $);
    this._fit();
  }

  _updateWeight(person, $) {
    const state = this._hass.states[person.weight_entity];
    const current = toNumber(state?.state);
    const { text } = this._display({ entity: person.weight_entity });
    $('#current').textContent = text;
    $('#current').classList.toggle('off', current === null);

    const start = toNumber(person.start);
    const ideal = toNumber(person.ideal);
    const unit = state?.attributes.unit_of_measurement || 'kg';
    const fmt = (n) => `${formatNumber(this._hass, n)}\u00a0${unit}`;
    const progress = current === null ? null : weightProgress(current, start, ideal);

    const diffEl = $('#diff');
    diffEl.textContent = '';
    diffEl.className = 'diff';
    if (current !== null && start !== null) {
      const diff = Math.round((current - start) * 100) / 100;
      diffEl.textContent = `${diff > 0 ? '+' : ''}${fmt(diff)}`;
      if (diff && ideal !== null && ideal !== start) {
        diffEl.classList.add(Math.sign(diff) === Math.sign(ideal - start) ? 'good' : 'bad');
      }
    }

    $('#percent').textContent = progress ? `${progress.percent}\u00a0% atteint` : '';
    $('#goal').hidden = !progress;
    if (!progress) return;
    $('#bar').style.width = `${progress.percent}%`;
    $('#start').textContent = `🏁 Départ : ${fmt(start)}`;
    $('#ideal').textContent = `🎯 Objectif : ${fmt(ideal)}`;
    $('#left').textContent = progress.reached ? '🎉 Objectif atteint' : `Reste ${fmt(Math.abs(current - ideal))}`;
  }

  /** Avec une hauteur imposée, resserre le contenu ; s'il ne tient toujours pas, la carte s'agrandit. */
  _fit() {
    const card = this.shadowRoot.querySelector('ha-card.sized');
    if (!card || !card.clientWidth) return;
    const body = card.querySelector('.body');
    card.classList.remove('tight', 'tighter', 'free');
    for (const step of ['tight', 'tighter', 'free']) {
      if (body.scrollHeight <= body.clientHeight + 1) return;
      card.classList.add(step);
    }
  }
}

/* ------------------------------------------------------------------ */
/*  Éditeur visuel                                                     */
/* ------------------------------------------------------------------ */

const LABELS = {
  title: 'Sous-titre', height: 'Hauteur de la carte', current_person_idx: 'Profil affiché par défaut',
  name: 'Nom affiché', image: 'Photo', weight_entity: 'Capteur de poids',
  start: 'Poids de départ', ideal: 'Objectif', entity: 'Capteur', unit: 'Unité',
  decimals: 'Décimales', icon: 'Icône', col: 'Couleur', cat: 'Section',
};
const HELPERS = {
  height: 'Vide = automatique. Exemples : 500 ou calc(100vh - 56px)',
  image: 'Adresse de l’image, par exemple /local/photo.jpg',
  unit: 'Vide = unité du capteur',
  decimals: 'Vide = 2 au maximum',
};

const hexToRgb = (hex) => {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
  return m ? m.slice(1).map((h) => parseInt(h, 16)) : undefined;
};
const rgbToHex = (rgb) => `#${rgb.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`;

const EDITOR_STYLE = `
  * { box-sizing: border-box; }
  :host { display: block; color: var(--primary-text-color); font-size: 16px; }
  h3 { margin: 22px 0 10px; font-size: 18px; }
  .bar { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
  button {
    min-height: 48px; min-width: 48px; padding: 0 16px; border-radius: 12px; cursor: pointer;
    font: inherit; font-weight: 600; color: var(--primary-text-color);
    background: var(--secondary-background-color); border: 1px solid var(--divider-color);
  }
  button:focus-visible { outline: 3px solid var(--primary-color); outline-offset: 2px; }
  button:disabled { opacity: .4; cursor: default; }
  button[aria-pressed="true"] { background: var(--primary-color); color: var(--text-primary-color, #fff); border-color: var(--primary-color); }
  .danger { color: var(--error-color); border-color: var(--error-color); }
  .wide { width: 100%; }
  .sensor { border: 1px solid var(--divider-color); border-radius: 12px; margin-bottom: 10px; }
  .head { display: flex; gap: 6px; padding: 6px; }
  .toggle { flex: 1; min-width: 0; text-align: left; border-color: transparent; background: none; overflow-wrap: anywhere; }
  .toggle small { display: block; font-size: 14px; font-weight: 400; color: var(--secondary-text-color); }
  .head button:not(.toggle) { padding: 0; }
  .sensor ha-form { display: block; padding: 6px 12px 14px; }
  .none { color: var(--secondary-text-color); margin: 0 0 14px; }
`;

class HealthDashboardCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._idx = 0;
    this._open = -1;
    this._forms = [];
  }

  setConfig(config) {
    const next = normalizeConfig(config);
    // Retour de notre propre modification : ne rien reconstruire, sinon le champ en cours perd le focus.
    if (this._config && JSON.stringify(next) === JSON.stringify(this._config)) return;
    const first = !this._config;
    this._config = next;
    if (first || this._idx >= next.people.length) this._idx = next.current_person_idx;
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._forms.forEach((f) => { f.hass = hass; });
  }

  get _person() { return this._config.people[this._idx]; }

  _changed(rebuild = false) {
    this.dispatchEvent(new CustomEvent('config-changed', {
      detail: { config: JSON.parse(JSON.stringify(this._config)) }, bubbles: true, composed: true,
    }));
    if (rebuild) this._render();
  }

  _form(parent, schema, data, onChange) {
    const form = document.createElement('ha-form');
    form.hass = this._hass;
    form.schema = schema;
    form.data = data;
    form.computeLabel = (s) => LABELS[s.name] || s.name;
    form.computeHelper = (s) => HELPERS[s.name];
    form.addEventListener('value-changed', (e) => {
      e.stopPropagation();
      form.data = e.detail.value;
      onChange({ ...e.detail.value });
      this._changed();
    });
    parent.append(form);
    this._forms.push(form);
  }

  _button(parent, text, onClick, props = {}) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    const { label, pressed, expanded, ...rest } = props;
    if (label) { button.setAttribute('aria-label', label); button.title = label; }
    if (pressed !== undefined) button.setAttribute('aria-pressed', pressed);
    if (expanded !== undefined) button.setAttribute('aria-expanded', expanded);
    Object.assign(button, rest);
    button.addEventListener('click', onClick);
    parent.append(button);
    return button;
  }

  _add(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    this.shadowRoot.append(el);
    return el;
  }

  _render() {
    this._forms = [];
    this.shadowRoot.innerHTML = `<style>${EDITOR_STYLE}</style>`;
    const { people } = this._config;
    const person = this._person;
    const label = (p, i) => p.name || `Profil ${i + 1}`;

    this._add('h3', '', '👥 Profils');
    const bar = this._add('div', 'bar');
    const tabs = people.map((p, i) => this._button(bar, label(p, i), () => {
      this._idx = i; this._open = -1; this._render();
    }, { pressed: i === this._idx }));
    this._button(bar, '+ Ajouter', () => {
      people.push({ name: 'Nouveau', weight_entity: '', start: 80, ideal: 75, image: '', sensors: [] });
      this._idx = people.length - 1; this._open = -1;
      this._changed(true);
    });

    const root = this.shadowRoot;
    const number = { number: { mode: 'box', min: 0, max: 700, step: 0.1 } };
    const { sensors: _ignored, ...personData } = person;
    ['start', 'ideal'].forEach((k) => { personData[k] = toNumber(personData[k]) ?? undefined; });
    this._form(root, [
      { name: 'name', selector: { text: {} } },
      { name: 'image', selector: { text: {} } },
      { name: 'weight_entity', selector: { entity: { filter: { domain: ['sensor', 'input_number', 'number'] } } } },
      { name: '', type: 'grid', schema: [{ name: 'start', selector: number }, { name: 'ideal', selector: number }] },
    ], personData, (value) => {
      people[this._idx] = { ...value, sensors: this._person.sensors };
      tabs[this._idx].textContent = label(value, this._idx);
    });

    this._add('h3', '', `📊 Capteurs (${person.sensors.length})`);
    if (!person.sensors.length) this._add('p', 'none', 'Aucun capteur pour ce profil.');
    person.sensors.forEach((_, i) => this._renderSensor(i));
    this._button(root, '+ Ajouter un capteur', () => {
      this._person.sensors.push({ entity: '', name: '', cat: DEFAULT_CATEGORY });
      this._open = this._person.sensors.length - 1;
      this._changed(true);
    }, { className: 'wide' });

    this._add('h3', '', '⚙️ Carte');
    const { title, height, current_person_idx: current } = this._config;
    this._form(root, [
      ...(people.length > 1 ? [{
        name: 'current_person_idx',
        selector: { select: { mode: 'dropdown', options: people.map((p, i) => ({ value: String(i), label: label(p, i) })) } },
      }] : []),
      { name: 'title', selector: { text: {} } },
      { name: 'height', selector: { text: {} } },
    ], { title, height: height === undefined ? undefined : String(height), current_person_idx: String(current) }, (value) => {
      this._config.current_person_idx = Number(value.current_person_idx) || 0;
      ['title', 'height'].forEach((k) => {
        if (value[k]) this._config[k] = value[k]; else delete this._config[k];
      });
    });

    if (people.length > 1) {
      this._add('h3', '', '🗑️ Suppression');
      this._button(root, `Supprimer le profil « ${label(person, this._idx)} »`, () => {
        const removed = this._idx;
        people.splice(removed, 1);
        if (this._config.current_person_idx > removed) this._config.current_person_idx -= 1;
        this._config.current_person_idx = Math.min(this._config.current_person_idx, people.length - 1);
        this._idx = Math.min(removed, people.length - 1);
        this._open = -1;
        this._changed(true);
      }, { className: 'wide danger' });
    }
  }

  _renderSensor(i) {
    const { sensors } = this._person;
    const open = this._open === i;
    const box = this._add('div', 'sensor');
    const head = document.createElement('div');
    head.className = 'head';
    box.append(head);

    const toggle = this._button(head, '', () => {
      this._open = open ? -1 : i;
      this._render();
    }, { className: 'toggle', expanded: open });
    const describe = () => {
      const s = this._person.sensors[i];
      const small = document.createElement('small');
      small.textContent = `${categoryOf(s.cat).label} · ${s.entity || 'capteur à choisir'}`;
      toggle.replaceChildren(`${open ? '▾' : '▸'} ${s.name || s.entity || `Capteur ${i + 1}`}`, small);
    };
    describe();

    const move = (delta) => {
      sensors.splice(i + delta, 0, sensors.splice(i, 1)[0]);
      if (open) this._open = i + delta; else this._open = -1;
      this._changed(true);
    };
    this._button(head, '↑', () => move(-1), { label: 'Monter', disabled: i === 0 });
    this._button(head, '↓', () => move(1), { label: 'Descendre', disabled: i === sensors.length - 1 });
    this._button(head, '✕', () => {
      sensors.splice(i, 1);
      this._open = -1;
      this._changed(true);
    }, { label: 'Supprimer ce capteur', className: 'danger' });

    if (!open) return;
    const sensor = sensors[i];
    const options = [...new Set([...Object.keys(CATEGORIES), sensor.cat])]
      .map((k) => ({ value: k, label: categoryOf(k).label }));
    this._form(box, [
      { name: 'entity', selector: { entity: {} } },
      { name: 'name', selector: { text: {} } },
      { name: 'cat', selector: { select: { mode: 'dropdown', options } } },
      { name: '', type: 'grid', schema: [
        { name: 'unit', selector: { text: {} } },
        { name: 'decimals', selector: { number: { mode: 'box', min: 0, max: 6, step: 1 } } },
        { name: 'icon', selector: { icon: {} } },
        { name: 'col', selector: { color_rgb: {} } },
      ] },
    ], { ...sensor, col: hexToRgb(sensor.col) }, (value) => {
      const next = { ...value, cat: value.cat || DEFAULT_CATEGORY };
      if (Array.isArray(next.col)) next.col = rgbToHex(next.col);
      else if (sensor.col && !hexToRgb(sensor.col)) next.col = sensor.col; // couleur CSS nommée : conservée
      else delete next.col;
      this._person.sensors[i] = next;
      describe();
    });
  }
}

/* ------------------------------------------------------------------ */
/*  Enregistrement                                                     */
/* ------------------------------------------------------------------ */

if (!customElements.get('health-dashboard-card')) {
  customElements.define('health-dashboard-card', HealthDashboardCard);
  customElements.define('health-dashboard-card-editor', HealthDashboardCardEditor);

  window.customCards = window.customCards || [];
  window.customCards.push({
    type: 'health-dashboard-card',
    name: 'Health Dashboard Card',
    description: 'Santé, forme, sommeil et poids de plusieurs personnes',
    preview: true,
    documentationURL: 'https://github.com/xez7082/health-dashboard-card',
  });
  console.info(`%c HEALTH-DASHBOARD-CARD %c v${VERSION} `, 'background:#22d3ee;color:#06121f;font-weight:700', 'background:#0d1321;color:#fff');
}
