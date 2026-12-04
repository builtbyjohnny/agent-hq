import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Agent, FeedItem, HeroKey, HQ, Status } from '../types'

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const PANE = 'agent-hq'
const LEAD_ID = 'lead'
const XP_PER_QUEST = 100
const XP_PER_LEVEL = 500
const DONE_STAYS_MS = 30 * 60 * 1000
const MAX_DONE_ON_FLOOR = 8

const EMPTY: HQ = {
  agents: [],
  feed: [],
  xp: 0,
  completed: 0,
  selected: null,
  lead: { status: 'idle', tools: 0, actions: [] },
}

// Bump the shape tag whenever HQ's fields change: older values are declined.
const hq = atom({ plugin: 'agent-hq', key: 'hq' } as const, EMPTY, {
  shape: 'hq-1',
})

const STATUS: Record<Status, { label: string; color: string }> = {
  working: { label: 'WORKING', color: '#a3e635' },
  needs: { label: 'NEEDS YOU', color: '#fbbf24' },
  done: { label: 'DONE', color: '#60a5fa' },
  idle: { label: 'IDLE', color: '#9ca3af' },
}

// ---------------------------------------------------------------------------
// Heroes
// ---------------------------------------------------------------------------

type HeroSpec = {
  name: string
  role: string
  suit: string
  suitDark: string
  cape: string
  trim: string
  mask: string
  emBg: string
  emFg: string
  emblem: 'hex' | 'eye' | 'feather' | 'bars' | 'gear'
  crown: 'antenna' | 'owl' | 'fox' | 'fin' | 'bolts'
}

const HEROES: Record<HeroKey, HeroSpec> = {
  lead: { name: 'The Conductor', role: 'Team lead', suit: '#d97757', suitDark: '#a9543b', cape: '#3b2a4a', trim: '#ffd2a8', mask: '#2a1f2e', emBg: '#2a1f2e', emFg: '#ffd2a8', emblem: 'hex', crown: 'antenna' },
  lens: { name: 'Lens', role: 'Researcher', suit: '#3f6f8f', suitDark: '#2c5068', cape: '#e0a43a', trim: '#e8d6b8', mask: '#1d2a36', emBg: '#e8d6b8', emFg: '#2c5068', emblem: 'eye', crown: 'owl' },
  ink: { name: 'Inkblade', role: 'Writer', suit: '#2f3552', suitDark: '#20243a', cape: '#e8743b', trim: '#fbf3e8', mask: '#e8743b', emBg: '#e8743b', emFg: '#fbf3e8', emblem: 'feather', crown: 'fox' },
  sigma: { name: 'Sigma', role: 'Analyst', suit: '#6c7fe0', suitDark: '#4b5bb8', cape: '#1f2a5a', trim: '#8be3d6', mask: '#1f2a5a', emBg: '#1f2a5a', emFg: '#8be3d6', emblem: 'bars', crown: 'fin' },
  gear: { name: 'Gearhead', role: 'Builder', suit: '#b7c0d4', suitDark: '#8890a6', cape: '#f472b6', trim: '#3a3f5c', mask: '#1d2032', emBg: '#3a3f5c', emFg: '#f472b6', emblem: 'gear', crown: 'bolts' },
}

const WORKERS: HeroKey[] = ['lens', 'ink', 'sigma', 'gear']

// What each hero does, for the "Meet the team" table.
const ABOUT: Record<HeroKey, { does: string; picks: string; look: string }> = {
  lead: {
    does: 'Your main Claude session and the team lead. Takes your requests, splits big jobs into quests, hands them to the team and pulls the results together for you.',
    picks: 'Always on duty: every conversation starts with The Conductor.',
    look: 'Clay-red suit, plum cape, hexagon emblem, small antenna.',
  },
  lens: {
    does: 'The researcher. Looks things up, explores a codebase or the web, reads sources and gathers facts so the others work from good information.',
    picks: 'Tasks about researching, exploring, searching, finding, investigating or looking something up.',
    look: 'Teal suit, gold cape, eye emblem, owl-like helmet points.',
  },
  ink: {
    does: 'The writer. Drafts and polishes words: documents, summaries, letters and emails, copy, READMEs, stories and translations.',
    picks: 'Tasks about writing, drafting, summarising, documenting, emailing or translating.',
    look: 'Navy suit, orange cape, feather emblem, fox-ear points.',
  },
  sigma: {
    does: 'The analyst. Works with numbers and data: statistics, comparisons, metrics, charts, benchmarks and calculations.',
    picks: 'Tasks about analysing, data, stats, metrics, comparing, measuring or calculating.',
    look: 'Violet suit, navy cape, mint crest, bar-chart emblem.',
  },
  gear: {
    does: 'The builder. Writes and fixes code: builds features, debugs, tests, refactors, writes scripts and plans technical work.',
    picks: 'Tasks about building, coding, implementing, fixing, testing, debugging or planning. A task that fits no one goes to the hero with the fewest desks, and Gearhead wins ties.',
    look: 'Silver suit, pink cape, gear emblem, helmet bolts.',
  },
}

function pickHero(type: string, description: string, prompt: string, onFloor: Agent[]): HeroKey {
  return heroFor(`${type} ${description}`) ?? heroFor(prompt) ?? leastSeated(onFloor)
}

function leastSeated(onFloor: Agent[]): HeroKey {
  const seats = (h: HeroKey) => onFloor.filter(a => a.hero === h).length
  return WORKERS.reduce<HeroKey>((best, h) => (seats(h) < seats(best) ? h : best), 'gear')
}

function heroFor(text: string): HeroKey | null {
  const t = text.toLowerCase()
  if (/\b(explore|research|search|find|look ?up|investigat|discover|survey|fetch|browse|scout|locate)/.test(t)) return 'lens'
  if (/\b(write|writ|draft|doc|copy|blog|essay|summar|poem|story|letter|email|readme|haiku|translat|edit text)/.test(t)) return 'ink'
  if (/\b(analy|data|stat|metric|chart|csv|number|count|compar|measure|calculat|math|benchmark|evaluat)/.test(t)) return 'sigma'
  if (/\b(build|code|implement|fix|test|refactor|script|debug|plan|compile|deploy|install|program|function)/.test(t)) return 'gear'
  return null
}

function heroMarkup(key: HeroKey): string {
  const h = HEROES[key]
  const emblem = {
    hex: `<path d="M60 65 L66 68.5 V75.5 L60 79 L54 75.5 V68.5 Z" fill="${h.emFg}"/>`,
    eye: `<ellipse cx="60" cy="72" rx="7" ry="4.5" fill="${h.emFg}"/><circle cx="60" cy="72" r="2.5" fill="${h.emBg}"/>`,
    feather: `<path d="M65 64 Q53 68 55 80 Q67 76 65 64 Z" fill="${h.emFg}"/><path d="M55 80 L63 67" stroke="${h.emBg}" stroke-width="1.2"/>`,
    bars: `<rect x="54" y="73" width="3" height="4" fill="${h.emFg}"/><rect x="58.5" y="70" width="3" height="7" fill="${h.emFg}"/><rect x="63" y="67" width="3" height="10" fill="${h.emFg}"/>`,
    gear: `<circle cx="60" cy="72" r="6.5" fill="none" stroke="${h.emFg}" stroke-width="3" stroke-dasharray="2.6 1.8"/><circle cx="60" cy="72" r="2.2" fill="${h.emFg}"/>`,
  }[h.emblem]
  const crown = {
    antenna: `<line x1="60" y1="14" x2="60" y2="6" stroke="${h.trim}" stroke-width="3" stroke-linecap="round"/><circle cx="60" cy="5" r="4" fill="${h.trim}"/>`,
    owl: `<path d="M42 22 L39 6 L53 16 Z" fill="${h.suit}"/><path d="M78 22 L81 6 L67 16 Z" fill="${h.suit}"/>`,
    fox: `<path d="M40 26 L37 4 L55 16 Z" fill="${h.suit}"/><path d="M42 20 L41 10 L50 16 Z" fill="${h.cape}"/><path d="M80 26 L83 4 L65 16 Z" fill="${h.suit}"/><path d="M78 20 L79 10 L70 16 Z" fill="${h.cape}"/>`,
    fin: `<path d="M53 16 Q60 0 67 16 Z" fill="${h.trim}"/>`,
    bolts: '',
  }[h.crown]
  const bolts = h.crown === 'bolts'
    ? `<circle cx="38" cy="36" r="4" fill="${h.trim}"/><circle cx="82" cy="36" r="4" fill="${h.trim}"/>`
    : ''
  return `
    <path d="M36 54 Q28 92 20 110 L100 110 Q92 92 84 54 Z" fill="${h.cape}"/>
    <rect x="46" y="92" width="11" height="14" rx="4" fill="${h.suitDark}"/>
    <rect x="63" y="92" width="11" height="14" rx="4" fill="${h.suitDark}"/>
    <rect x="43" y="102" width="15" height="8" rx="4" fill="${h.trim}"/>
    <rect x="62" y="102" width="15" height="8" rx="4" fill="${h.trim}"/>
    <rect x="26" y="60" width="13" height="28" rx="6.5" fill="${h.suit}"/>
    <rect x="81" y="60" width="13" height="28" rx="6.5" fill="${h.suit}"/>
    <circle cx="32.5" cy="88" r="6.5" fill="${h.trim}"/>
    <circle cx="87.5" cy="88" r="6.5" fill="${h.trim}"/>
    <rect x="37" y="56" width="46" height="42" rx="15" fill="${h.suit}"/>
    <rect x="37" y="86" width="46" height="5" fill="${h.trim}"/>
    <ellipse cx="46" cy="64" rx="6" ry="3" fill="#ffffff" opacity="0.15"/>
    <circle cx="60" cy="72" r="10" fill="${h.emBg}"/>
    ${emblem}
    ${crown}
    <circle cx="60" cy="34" r="22" fill="${h.suit}"/>
    <ellipse cx="51" cy="22" rx="8" ry="4" fill="#ffffff" opacity="0.22"/>
    ${bolts}
    <rect x="40" y="28" width="40" height="13" rx="6.5" fill="${h.mask}"/>
    <ellipse cx="51" cy="34.5" rx="4.5" ry="3.5" fill="#ffffff"/>
    <ellipse cx="69" cy="34.5" rx="4.5" ry="3.5" fill="#ffffff"/>
    <path d="M54 47 Q60 51 66 47" stroke="${h.mask}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`
}

// ---------------------------------------------------------------------------
// SVG drawing
// ---------------------------------------------------------------------------

const HEAD = `'Fredoka','Baloo 2','Nunito','Varela Round',ui-rounded,system-ui,sans-serif`
const BODY = `'Inter',system-ui,-apple-system,'Segoe UI',sans-serif`

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

// Animations restart whenever the picture is redrawn, so every loop is given a
// negative delay that puts it where it would be had it never stopped.
function styles(now: number, startedAt: number): string {
  const phase = (period: number) => -((now % (period * 1000)) / 1000)
  const walked = Math.min(10, (now - startedAt) / 1000)
  return `<style>
    @keyframes bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
    @keyframes walk{0%{transform:translateX(-170px)}100%{transform:translateX(0)}}
    @keyframes step{0%,100%{transform:translateY(0) rotate(0)}25%{transform:translateY(-4px) rotate(-4deg)}75%{transform:translateY(-4px) rotate(4deg)}}
    @keyframes pulse{0%,100%{opacity:1}50%{opacity:.45}}
    @keyframes ring{0%{opacity:.7;transform:scale(1)}100%{opacity:0;transform:scale(1.35)}}
    .bob{animation:bob 2.2s ease-in-out infinite;animation-delay:${phase(2.2)}s}
    .walk{animation:walk 1.8s cubic-bezier(.3,.7,.4,1) both;animation-delay:-${walked}s}
    .step{transform-box:fill-box;transform-origin:50% 100%;animation:step .45s ease-in-out 4;animation-delay:-${walked}s}
    .pulse{animation:pulse 1.6s ease-in-out infinite;animation-delay:${phase(1.6)}s}
    .ring{transform-box:fill-box;transform-origin:center;animation:ring 1.6s ease-out infinite;animation-delay:${phase(1.6)}s}
  </style>`
}

function pill(cx: number, y: number, status: Status): string {
  const s = STATUS[status]
  const w = s.label.length * 7 + 20
  const x = cx - w / 2
  const needs = status === 'needs'
  return `<g>
    ${needs ? `<rect class="ring" x="${x}" y="${y}" width="${w}" height="20" rx="10" fill="none" stroke="${s.color}" stroke-width="2"/>` : ''}
    <g class="${needs ? 'pulse' : ''}">
      <rect x="${x}" y="${y}" width="${w}" height="20" rx="10" fill="${s.color}"/>
      <text x="${cx}" y="${y + 14}" text-anchor="middle" font-family="${BODY}" font-size="11" font-weight="700" letter-spacing=".5" fill="#11131d">${s.label}</text>
    </g>
  </g>`
}

function doneCount(s: HQ): number {
  return Math.max(s.completed, Math.round(s.xp / XP_PER_QUEST))
}

function progressOf(a: Pick<Agent, 'status' | 'tools'>): number {
  if (a.status === 'done') return 100
  // An agent never says how far along it is: approach 95% as tool calls add up.
  return Math.round(95 * (1 - Math.exp(-a.tools / 10)))
}

function deskSvg(a: Agent, now: number, isSelected: boolean): string {
  const s = STATUS[a.status]
  const screen = a.status === 'idle' ? '#3a3f5c' : s.color
  const pct = progressOf(a)
  const isFresh = now - a.startedAt < 10000
  const heroAnim = a.status === 'working' ? 'bob' : ''
  const border = isSelected ? s.color : '#272b3e'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="204" viewBox="0 0 180 204">
  ${styles(now, a.startedAt)}
  <defs><filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter></defs>
  <rect x="1" y="1" width="178" height="202" rx="16" fill="#141724" stroke="${border}" stroke-width="2"/>
  ${pill(90, 10, a.status)}
  <ellipse cx="90" cy="134" rx="62" ry="8" fill="#000" opacity=".25"/>
  <g class="${isFresh ? 'walk' : ''}"><g class="${isFresh ? 'step' : ''}">
    <g class="${heroAnim}"><g transform="translate(43 24) scale(.8)">${heroMarkup(a.hero)}</g></g>
  </g></g>
  <rect x="18" y="108" width="50" height="7" rx="2" fill="${screen}" opacity=".55" filter="url(#glow)"/>
  <rect x="14" y="80" width="48" height="32" rx="5" fill="#232738"/>
  <rect x="18" y="84" width="40" height="24" rx="3" fill="${screen}"/>
  <rect x="18" y="84" width="40" height="24" rx="3" fill="${screen}" opacity=".6" filter="url(#glow)"/>
  <rect x="34" y="112" width="8" height="5" fill="#232738"/>
  <rect x="10" y="114" width="160" height="26" rx="5" fill="#4a3a30"/>
  <rect x="10" y="114" width="160" height="5" rx="2.5" fill="#6b5444"/>
  ${a.num > 1 ? `<circle cx="150" cy="44" r="11" fill="#eceef6" stroke="#141724" stroke-width="2"/><text x="150" y="48.5" text-anchor="middle" font-family="${HEAD}" font-size="13" font-weight="700" fill="#11131d">${a.num}</text>` : ''}
  <text x="90" y="160" text-anchor="middle" font-family="${HEAD}" font-size="17" font-weight="600" fill="#eceef6">${esc(clip(a.name, 18))}</text>
  <text x="90" y="176" text-anchor="middle" font-family="${BODY}" font-size="11" fill="#a9acc2">${esc(clip(a.role, 28))}</text>
  ${a.id === LEAD_ID ? '' : `<rect x="14" y="186" width="152" height="6" rx="3" fill="#272b3e"/>
  <rect x="14" y="186" width="${(152 * pct) / 100}" height="6" rx="3" fill="${s.color}"/>`}
</svg>`
}

function hireSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="204" viewBox="0 0 180 204">
  <rect x="2" y="2" width="176" height="200" rx="16" fill="none" stroke="#3a3f5c" stroke-width="2" stroke-dasharray="8 6"/>
  <path d="M90 74 v34 M73 91 h34" stroke="#9a9eb6" stroke-width="3.5" stroke-linecap="round"/>
  <text x="90" y="138" text-anchor="middle" font-family="${HEAD}" font-size="16" font-weight="600" fill="#9a9eb6">Hire an agent</text>
  <text x="90" y="156" text-anchor="middle" font-family="${BODY}" font-size="11" fill="#6f7390">Ask Claude to delegate</text>
</svg>`
}

function headerSvg(s: HQ): string {
  const count = (st: Status) =>
    s.agents.filter(a => a.status === st).length + (s.lead.status === st ? 1 : 0)
  const level = Math.floor(s.xp / XP_PER_LEVEL) + 1
  const into = s.xp % XP_PER_LEVEL
  const chip = (x: number, color: string, text: string, cls = '') =>
    `<rect x="${x}" y="54" width="112" height="28" rx="14" fill="#1e2233"/>
     <circle class="${cls}" cx="${x + 16}" cy="68" r="5" fill="${color}"/>
     <text x="${x + 28}" y="72.5" font-family="${BODY}" font-size="12.5" font-weight="600" fill="#eceef6">${text}</text>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="372" height="92" viewBox="0 0 372 92">
  ${styles(0, 0)}
  <rect x="0" y="0" width="372" height="92" rx="16" fill="#171a27"/>
  <g transform="translate(14 12)">
    <path d="M15 2 L26 8.5 V21.5 L15 28 L4 21.5 V8.5 Z" fill="none" stroke="#a3e635" stroke-width="2.5" stroke-linejoin="round"/>
    <circle cx="15" cy="15" r="4.5" fill="#a3e635"/>
  </g>
  <text x="52" y="35" font-family="${HEAD}" font-size="22" font-weight="700" fill="#eceef6">Agent HQ</text>
  <text x="358" y="24" text-anchor="end" font-family="${BODY}" font-size="11.5" font-weight="600" fill="#c3c6d8">HQ level ${level} · ${s.xp.toLocaleString('en-US')} XP</text>
  <rect x="218" y="31" width="140" height="8" rx="4" fill="#272b3e"/>
  <rect x="218" y="31" width="${(140 * into) / XP_PER_LEVEL}" height="8" rx="4" fill="#a3e635"/>
  ${chip(10, STATUS.working.color, `${count('working')} working`)}
  ${chip(130, STATUS.needs.color, `${count('needs')} needs you`, count('needs') ? 'pulse' : '')}
  ${chip(250, STATUS.done.color, `${doneCount(s)} done`)}
</svg>`
}

function portraitSvg(a: Agent, now: number): string {
  const s = STATUS[a.status]
  return `<svg xmlns="http://www.w3.org/2000/svg" width="340" height="120" viewBox="0 0 340 120">
  ${styles(now, now - 60000)}
  <rect x="2" y="2" width="112" height="112" rx="20" fill="#1e2233" stroke="${s.color}" stroke-width="2"/>
  <g class="${a.status === 'working' ? 'bob' : ''}"><g transform="translate(10 6) scale(.8)">${heroMarkup(a.hero)}</g></g>
  ${a.num > 1 ? `<circle cx="100" cy="18" r="11" fill="#eceef6"/><text x="100" y="22.5" text-anchor="middle" font-family="${HEAD}" font-size="13" font-weight="700" fill="#11131d">${a.num}</text>` : ''}
  <text x="132" y="44" font-family="${HEAD}" font-size="24" font-weight="700" fill="#eceef6">${esc(clip(a.name, 16))}</text>
  <text x="132" y="66" font-family="${BODY}" font-size="12.5" fill="#a9acc2">${esc(clip(a.role, 34))}</text>
  ${pill(132 + (STATUS[a.status].label.length * 7 + 20) / 2, 80, a.status)}
</svg>`
}


// ---------------------------------------------------------------------------
// The break room: agents that are not working (DONE, IDLE, and the Conductor
// while it waits for a request) hang out here instead of sitting at a desk.
// ---------------------------------------------------------------------------

type Activity = 'pingL' | 'pingR' | 'coffee' | 'walk' | 'couch' | 'walk2' | 'stretch' | 'walk3'

function activitiesFor(n: number): Activity[] {
  if (n === 1) return ['walk']
  const rest: Activity[] = ['coffee', 'walk', 'couch', 'walk2', 'stretch', 'walk3']
  return (['pingL', 'pingR'] as Activity[]).concat(rest).slice(0, n)
}

function isOnBreak(a: Agent): boolean {
  return a.status === 'done' || a.status === 'idle'
}

const BENCH = 'bench-'

const isBench = (a: Agent) => a.id.startsWith(BENCH)

// The whole team is always in the office: a hero with no agent at a desk or on
// a break of its own waits in the break room, on standby.
function benchAgents(s: HQ, now: number): Agent[] {
  return WORKERS.filter(h => !s.agents.some(a => a.hero === h)).map(h => {
    const spec = HEROES[h]
    return {
      id: `${BENCH}${h}`,
      hero: h,
      num: 1,
      name: spec.name,
      role: `${spec.role} · on standby`,
      type: 'standby',
      task: 'Off duty: waiting for a quest',
      status: 'idle' as Status,
      tools: 0,
      actions: [],
      startedAt: now - 60000,
    }
  })
}

function breakList(s: HQ, lead: Agent, bench: Agent[]): Agent[] {
  const list = s.agents.filter(isOnBreak).sort((x, y) => (x.endedAt ?? 0) - (y.endedAt ?? 0))
  return [...(isOnBreak(lead) ? [lead] : []), ...list, ...bench].slice(0, 8)
}

function breakRoomSvg(list: Agent[], now: number): string {
  const phase = (period: number, offset = 0) => -(((now + offset) % (period * 1000)) / 1000)
  const hero = (a: Agent, x: number, y: number, extra = '') =>
    `<g transform="translate(${x} ${y}) scale(.5)">${heroMarkup(a.hero)}</g>${extra}`
  const tag = (a: Agent, cx: number, y: number) => {
    const c = STATUS[a.status].color
    const name = esc(clip(a.name, 14))
    return `<g><rect x="${cx - name.length * 3.3 - 12}" y="${y}" width="${name.length * 6.6 + 24}" height="16" rx="8" fill="#11131d" opacity=".85"/>
      <circle cx="${cx - name.length * 3.3 - 4}" cy="${y + 8}" r="3" fill="${c}"/>
      <text x="${cx + 4}" y="${y + 11.5}" text-anchor="middle" font-family="${BODY}" font-size="10" font-weight="600" fill="#eceef6">${name}</text></g>`
  }
  const acts = activitiesFor(list.length)
  let behind = ''
  let front = ''
  list.forEach((a, i) => {
    const act = acts[i]
    const d = (p: number) => phase(p, i * 1700)
    if (act === 'pingL' || act === 'pingR') {
      const left = act === 'pingL'
      const x = left ? 196 : 384
      behind += `<g class="sway" style="animation-delay:${phase(1.4, left ? 0 : 700)}s">${hero(a, x, 76)}
        <circle cx="${left ? x + 54 : x + 6}" cy="112" r="7" fill="${left ? '#e8743b' : '#f472b6'}" stroke="#11131d" stroke-width="1.5"/></g>${tag(a, x + 30, 146)}`
    } else if (act === 'coffee') {
      behind += `<g class="sip" style="animation-delay:${d(3)}s">${hero(a, 96, 70)}</g>
        <rect x="138" y="104" width="9" height="10" rx="2" fill="#eceef6"/>
        <path class="steam" style="animation-delay:${d(2.4)}s" d="M141 100 q-3 -5 0 -10 q3 -5 0 -10" stroke="#c3c6d8" stroke-width="1.5" fill="none" stroke-linecap="round"/>
        ${tag(a, 126, 140)}`
    } else if (act === 'couch') {
      behind += `<g class="breathe" style="animation-delay:${d(4)}s">${hero(a, 525, 66)}</g>
        <text class="zzz" style="animation-delay:${d(3)}s" x="572" y="64" font-family="${HEAD}" font-size="13" font-weight="700" fill="#9a9eb6">z z z</text>`
      front += tag(a, 555, 150)
    } else if (act === 'stretch') {
      behind += `<g class="hop" style="animation-delay:${d(1.6)}s">${hero(a, 8, 84)}</g>${tag(a, 38, 146)}`
    } else {
      const lane = act === 'walk' ? { y: 150, span: 460, dur: 16, x0: 40 } : act === 'walk2' ? { y: 160, span: 320, dur: 12, x0: 150 } : { y: 140, span: 220, dur: 10, x0: 240 }
      front += `<g class="pace" style="--span:${lane.span}px;animation-duration:${lane.dur}s;animation-delay:${d(lane.dur * 2)}s">
        <g transform="translate(${lane.x0} ${lane.y})">
          <g class="face" style="animation-duration:${lane.dur * 2}s;animation-delay:${d(lane.dur * 2)}s"><g class="step2">${hero(a, 0, 0)}</g></g>
          ${tag(a, 30, 62)}
        </g></g>`
    }
  })
  const more = list.length >= 8 ? '' : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="240" viewBox="0 0 640 240">
  <style>
    @keyframes sway{0%,100%{transform:translateX(0) rotate(0)}50%{transform:translateX(4px) rotate(2deg)}}
    @keyframes ball{0%{transform:translate(0,0)}25%{transform:translate(62px,-32px)}50%{transform:translate(124px,0)}75%{transform:translate(62px,-32px)}100%{transform:translate(0,0)}}
    @keyframes sip{0%,70%,100%{transform:translateY(0)}80%,90%{transform:translateY(-3px)}}
    @keyframes steam{0%{opacity:0;transform:translateY(4px)}40%{opacity:.8}100%{opacity:0;transform:translateY(-8px)}}
    @keyframes breathe{0%,100%{transform:translateY(0)}50%{transform:translateY(2px)}}
    @keyframes zzz{0%{opacity:0;transform:translate(0,4px)}30%{opacity:1}100%{opacity:0;transform:translate(10px,-14px)}}
    @keyframes hop{0%,100%{transform:translateY(0)}40%{transform:translateY(-10px)}60%{transform:translateY(-10px)}}
    @keyframes pace{0%{transform:translateX(0)}100%{transform:translateX(var(--span))}}
    @keyframes face{0%,49.99%{transform:scaleX(1)}50%,100%{transform:scaleX(-1)}}
    @keyframes step2{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
    .sway{transform-box:fill-box;transform-origin:50% 100%;animation:sway 1.4s ease-in-out infinite}
    .ball{animation:ball 1.4s linear infinite;animation-delay:${phase(1.4)}s}
    .sip{animation:sip 3s ease-in-out infinite}
    .steam{animation:steam 2.4s ease-out infinite}
    .breathe{animation:breathe 4s ease-in-out infinite}
    .zzz{animation:zzz 3s ease-out infinite}
    .hop{animation:hop 1.6s ease-in-out infinite}
    .pace{animation-name:pace;animation-timing-function:ease-in-out;animation-iteration-count:infinite;animation-direction:alternate}
    .face{transform-box:fill-box;transform-origin:center;animation-name:face;animation-timing-function:linear;animation-iteration-count:infinite}
    .step2{animation:step2 .5s ease-in-out infinite}
  </style>
  <rect x="0" y="0" width="640" height="240" rx="16" fill="#1b1e2c"/>
  <path d="M0 16 a16 16 0 0 1 16 -16 h608 a16 16 0 0 1 16 16 v74 h-640 z" fill="#1f2335"/>
  <rect x="0" y="88" width="640" height="4" fill="#2a2f45"/>
  <g opacity=".5">${Array.from({ length: 11 }, (_, k) => `<line x1="${k * 70}" y1="92" x2="${k * 70 - 36}" y2="240" stroke="#262a3d" stroke-width="1"/>`).join('')}</g>
  <rect x="24" y="14" width="84" height="52" rx="8" fill="#141a33" stroke="#2f3552" stroke-width="3"/>
  <line x1="66" y1="14" x2="66" y2="66" stroke="#2f3552" stroke-width="3"/>
  <circle cx="46" cy="32" r="7" fill="#f3ead9" opacity=".85"/><circle cx="50" cy="30" r="6" fill="#141a33"/>
  <circle cx="84" cy="26" r="1.3" fill="#fff"/><circle cx="96" cy="44" r="1" fill="#fff"/><circle cx="76" cy="52" r="1" fill="#fff"/>
  <rect x="250" y="18" width="70" height="44" rx="6" fill="#2a2f45"/><text x="285" y="38" text-anchor="middle" font-family="${HEAD}" font-size="11" font-weight="600" fill="#a3e635">BREAK</text><text x="285" y="52" text-anchor="middle" font-family="${HEAD}" font-size="11" font-weight="600" fill="#a3e635">ROOM</text>
  <circle cx="400" cy="40" r="17" fill="#eceef6"/><circle cx="400" cy="40" r="14" fill="none" stroke="#2f3552" stroke-width="1.5"/><path d="M400 40 V30 M400 40 L407 44" stroke="#11131d" stroke-width="2" stroke-linecap="round"/>
  <rect x="152" y="58" width="34" height="62" rx="6" fill="#3a3f5c"/><rect x="157" y="64" width="24" height="16" rx="3" fill="#60a5fa" opacity=".8"/><rect x="162" y="92" width="14" height="12" rx="2" fill="#11131d"/>
  <rect x="508" y="98" width="110" height="18" rx="8" fill="#3b2a4a"/>
  
  ${behind}
  <rect x="500" y="112" width="126" height="26" rx="10" fill="#4a3a5e"/><rect x="494" y="102" width="16" height="40" rx="7" fill="#3b2a4a"/><rect x="616" y="102" width="14" height="40" rx="7" fill="#3b2a4a"/>
  ${list.length >= 2 ? `<circle class="ball" cx="258" cy="110" r="3.5" fill="#ffe7c2"/>` : ''}
  <rect x="250" y="118" width="130" height="8" rx="2" fill="#2f7a5b"/><line x1="315" y1="118" x2="315" y2="126" stroke="#eceef6" stroke-width="1.5"/>
  <rect x="313" y="108" width="4" height="10" fill="#eceef6" opacity=".8"/>
  <rect x="258" y="126" width="5" height="24" fill="#20503c"/><rect x="368" y="126" width="5" height="24" fill="#20503c"/>
  ${front}
  ${list.length === 0 ? `<text x="320" y="200" text-anchor="middle" font-family="${BODY}" font-size="12" fill="#9a9eb6">Nobody on break. Everyone is at their desk.</text>` : ''}
  ${more}
</svg>`
}

// ---------------------------------------------------------------------------
// Bookkeeping
// ---------------------------------------------------------------------------

function describeCall(e: Record<string, unknown>): string {
  const tool = String(e.tool ?? 'tool')
  const str = (k: string) => (typeof e[k] === 'string' ? (e[k] as string) : '')
  const base = (p: string) => p.split('/').filter(Boolean).pop() ?? p
  switch (tool) {
    case 'Bash': return `Ran ${clip(str('description') || str('command'), 60)}`
    case 'Read': return `Read ${base(str('file_path'))}`
    case 'Write': return `Wrote ${base(str('file_path'))}`
    case 'Edit': return `Edited ${base(str('file_path'))}`
    case 'Grep': return `Searched for “${clip(str('pattern'), 40)}”`
    case 'Glob': return `Looked for ${clip(str('pattern'), 40)}`
    case 'WebSearch': return `Searched the web: ${clip(str('query'), 50)}`
    case 'WebFetch': return `Opened ${clip(str('url').replace(/^https?:\/\//, ''), 50)}`
    case 'Agent': return `Delegated: ${clip(str('description'), 50)}`
    default: return `Used ${tool.replace(/^mcp__/, '').replace(/__/g, ' › ')}`
  }
}

function seatNumber(hero: HeroKey, agents: Agent[]): number {
  const taken = new Set(agents.filter(a => a.hero === hero).map(a => a.num))
  let n = 1
  while (taken.has(n)) n++
  return n
}

function makeAgent(id: string, type: string, description: string, prompt: string, now: number, onFloor: Agent[]): Agent {
  const hero = pickHero(type, description, prompt.slice(0, 400), onFloor)
  const num = seatNumber(hero, onFloor)
  const spec = HEROES[hero]
  return {
    id,
    hero,
    num,
    name: num > 1 ? `${spec.name} ${num}` : spec.name,
    role: `${spec.role} · ${type}`,
    type,
    task: description || clip(prompt, 80) || 'A quest with no name',
    status: 'working',
    tools: 0,
    actions: [],
    startedAt: now,
  }
}

function pushFeed(s: HQ, item: FeedItem): HQ {
  return { ...s, feed: [item, ...s.feed].slice(0, 40) }
}

function withAgent(s: HQ, id: string, fn: (a: Agent) => Agent): HQ {
  return { ...s, agents: s.agents.map(a => (a.id === id ? fn(a) : a)) }
}

function prune(s: HQ, now: number): HQ {
  const done = s.agents
    .filter(a => a.status === 'done' || a.status === 'idle')
    .sort((x, y) => (y.endedAt ?? 0) - (x.endedAt ?? 0))
  const keep = new Set(
    done.filter((a, i) => i < MAX_DONE_ON_FLOOR && now - (a.endedAt ?? now) < DONE_STAYS_MS).map(a => a.id),
  )
  const agents = s.agents.filter(
    a => a.status === 'working' || a.status === 'needs' || keep.has(a.id) || a.id === s.selected,
  )
  return agents.length === s.agents.length ? s : { ...s, agents }
}

function hhmm(ms: number): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}`
}

function leadAgent(s: HQ, now: number): Agent {
  const spec = HEROES.lead
  const running = s.agents.filter(a => a.status === 'working' || a.status === 'needs').length
  const task =
    s.lead.status === 'needs'
      ? `Waiting on you${s.lead.waitingOn ? ` (${s.lead.waitingOn})` : ''}`
      : running
        ? `Coordinating ${running} agent${running > 1 ? 's' : ''} on the floor`
        : s.lead.status === 'working'
          ? 'Working on your request'
          : 'Waiting for your next request'
  return {
    id: LEAD_ID,
    hero: 'lead',
    num: 1,
    name: spec.name,
    role: 'Team lead · main session',
    type: 'main',
    task,
    status: s.lead.status,
    tools: s.lead.tools,
    actions: s.lead.actions,
    startedAt: now - 60000,
  }
}


// ---------------------------------------------------------------------------
// Snapshot page: the same office as a standalone web page, written to disk so
// it can be published and opened anywhere (a tablet with no panel, say).
// ---------------------------------------------------------------------------

const SNAPSHOT_PATH = '/home/user/agent-hq-page/index.html'
const RESTORE_PATH = '/home/user/agent-hq-page/restore.json'


function heroBadgeSvg(key: HeroKey): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="84" height="84" viewBox="0 0 120 120" role="img" aria-label="${esc(HEROES[key].name)}">
  <rect x="2" y="2" width="116" height="116" rx="26" fill="#1e2233" stroke="#2f3552" stroke-width="2"/>
  <g transform="translate(9 8) scale(.85)">${heroMarkup(key)}</g></svg>`
}

function rightNow(key: HeroKey, s: HQ, lead: Agent): { text: string; color: string } {
  if (key === 'lead') {
    if (lead.status === 'needs') return { text: 'Waiting on you', color: STATUS.needs.color }
    if (lead.status === 'working') return { text: 'At its desk, working', color: STATUS.working.color }
    return { text: 'In the break room between requests', color: STATUS.idle.color }
  }
  const mine = s.agents.filter(a => a.hero === key)
  const busy = mine.filter(a => a.status === 'working' || a.status === 'needs').length
  const needs = mine.filter(a => a.status === 'needs').length
  if (needs) return { text: `Needs you (${needs})`, color: STATUS.needs.color }
  if (busy) return { text: busy > 1 ? `At ${busy} desks, working` : 'At a desk, working', color: STATUS.working.color }
  if (mine.length) return { text: 'Quest done, on a break', color: STATUS.done.color }
  return { text: 'On standby in the break room', color: STATUS.idle.color }
}

function teamTable(s: HQ, lead: Agent): string {
  const keys: HeroKey[] = ['lead', ...WORKERS]
  const rows = keys.map(k => {
    const h = HEROES[k]
    const a = ABOUT[k]
    const now = rightNow(k, s, lead)
    return `<tr>
      <td class="who"><div class="who-in">${heroBadgeSvg(k)}<div><b>${esc(h.name)}</b><span>${esc(h.role)}</span></div></div></td>
      <td data-l="WHAT THEY DO">${esc(a.does)}</td>
      <td data-l="GETS TASKS LIKE">${esc(a.picks)}</td>
      <td data-l="HOW TO SPOT THEM">${esc(a.look)}</td>
      <td class="now" data-l="RIGHT NOW"><i style="background:${now.color}"></i>${esc(now.text)}</td>
    </tr>`
  }).join('')
  return `<section class="team"><h2>Meet the team</h2>
  <table class="stack"><thead><tr><th>Hero</th><th>What they do</th><th>Gets tasks like</th><th>How to spot them</th><th>Right now</th></tr></thead>
  <tbody>${rows}</tbody></table></section>`
}

function pageHtml(s: HQ, now: number): string {
  const lead = leadAgent(s, now)
  const bench = benchAgents(s, now)
  const everyone = [lead, ...s.agents, ...bench]
  const onBreak = breakList(s, lead, bench)
  const floor = everyone.filter(a => !isOnBreak(a))
  const count = (st: Status) => s.agents.filter(a => a.status === st).length + (s.lead.status === st ? 1 : 0)
  const level = Math.floor(s.xp / XP_PER_LEVEL) + 1
  const into = Math.round((100 * (s.xp % XP_PER_LEVEL)) / XP_PER_LEVEL)
  const stamp = new Date(now).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
  const data = everyone.map(a => ({
    id: a.id, name: a.name, role: a.role, task: a.task, status: a.status,
    label: STATUS[a.status].label, color: STATUS[a.status].color,
    pct: a.id === LEAD_ID || isBench(a) ? null : progressOf(a), tools: a.tools, actions: a.actions.slice(0, 6),
    waitingOn: a.waitingOn ?? null, portrait: portraitSvg(a, now),
  }))
  const json = JSON.stringify(data).replace(/</g, '\\u003c')
  const chip = (color: string, text: string, cls = '') =>
    `<span class="chip"><i class="${cls}" style="background:${color}"></i>${text}</span>`
  const desks = floor.map(a =>
    `<button class="desk" data-id="${esc(a.id)}" aria-label="Inspect ${esc(a.name)}">${deskSvg(a, now, false)}</button>`).join('')
  const feed = s.feed.slice(0, 20).map(f =>
    `<li><time>${hhmm(f.at)}</time><b style="color:${f.color}">${esc(f.who)}</b><span>${esc(f.text)}</span></li>`).join('')
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Agent HQ</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
/* VOICE: a cosy game HUD. IDEA: an office floor seen from above, heroes at desks.
   PICTURE: the floor of desks. COLOUR and TYPE: #11131d night ground, #171a27 panels,
   lime, amber, blue status; Fredoka + Inter. LAYOUT: HUD bar, floor, inspector, log. */
:root{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:#11131d;color:#eceef6;font:15px/1.5 Inter,system-ui,sans-serif;overflow-x:clip}
h1,h2{font-family:Fredoka,ui-rounded,system-ui,sans-serif;margin:0}
.wrap{max-width:1240px;margin:0 auto;padding:16px max(3vw,12px) 32px;display:grid;gap:16px}
header{background:#171a27;border:1px solid #272b3e;border-radius:16px;padding:14px 18px;display:flex;flex-wrap:wrap;align-items:center;gap:12px 20px}
.brand{display:flex;align-items:center;gap:10px}.brand h1{font-size:26px;font-weight:700}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin-left:auto}
.chip{display:flex;align-items:center;gap:8px;background:#1e2233;padding:7px 14px;border-radius:999px;font-weight:600;font-size:13px;white-space:nowrap}
.chip i{width:9px;height:9px;border-radius:50%}
.lvl{width:200px;display:grid;gap:6px;font-size:12px;font-weight:600;color:#c3c6d8}
.lvl div{display:flex;justify-content:space-between}
.bar{height:8px;background:#272b3e;border-radius:999px;overflow:hidden}.bar>i{display:block;height:100%;background:#a3e635;border-radius:999px}
.main{display:grid;grid-template-columns:minmax(0,1fr) 360px;gap:16px;align-items:start}
.floorhead{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px}
.floorhead h2{font-size:19px;font-weight:600}.floorhead span{font-size:13px;color:#9a9eb6}
.floor{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:12px;padding:14px;background-color:#1b1e2c;background-image:linear-gradient(rgba(255,255,255,.035) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.035) 1px,transparent 1px);background-size:64px 64px;border:1px solid #272b3e;border-radius:16px}
.desk{all:unset;cursor:pointer;border-radius:16px;transition:transform .15s,box-shadow .15s}
.desk svg{display:block;width:100%;height:auto}
.desk:hover{transform:translateY(-2px);box-shadow:0 10px 24px rgba(0,0,0,.35)}
.desk:focus-visible{outline:3px solid #a3e635;outline-offset:2px}
.desk[aria-pressed=true]{box-shadow:0 0 0 2px var(--c)}
aside{background:#171a27;border:1px solid #272b3e;border-radius:16px;padding:18px;display:grid;gap:14px}
aside svg{width:100%;max-width:380px;height:auto}
.lbl{font-size:11px;font-weight:700;letter-spacing:.06em;color:#9a9eb6}
.task{font-size:15px;font-weight:600;margin:0}
.moves{list-style:none;margin:0;padding:0;display:grid;gap:6px;font-size:13px;color:#d6d8e4}
.moves li{display:flex;gap:10px}.moves li::before{content:"";flex:none;width:7px;height:7px;margin-top:7px;border-radius:50%;background:var(--c)}
.note{font-size:12.5px;color:#9a9eb6;background:#1e2233;border-radius:10px;padding:10px 12px}
.log{background:#171a27;border:1px solid #272b3e;border-radius:16px;padding:14px 18px}
.log h2{font-size:16px;font-weight:600;color:#c3c6d8;margin-bottom:8px}
.log ol{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.log li{display:grid;grid-template-columns:44px minmax(70px,auto) 1fr;gap:12px;font-size:13px;align-items:baseline}
.log time{color:#9a9eb6;font-variant-numeric:tabular-nums}.log span{color:#d6d8e4}
.stamp{font-size:12px;color:#6f7390;text-align:center}
.team{background:#171a27;border:1px solid #272b3e;border-radius:16px;padding:16px 18px}
.team h2{font-size:19px;font-weight:600;margin-bottom:10px}
.team table{width:100%;border-collapse:collapse;font-size:13.5px;line-height:1.45}
.team th{text-align:left;font-size:11px;font-weight:700;letter-spacing:.06em;color:#9a9eb6;padding:6px 10px;border-bottom:1px solid #272b3e}
.team td{padding:12px 10px;vertical-align:middle;color:#d6d8e4;border-bottom:1px solid #22263a}
.team tr:last-child td{border-bottom:0}
.who-in{display:flex;align-items:center;gap:12px;min-width:190px}.who-in svg{flex:none;width:72px;height:72px}
.who b{display:block;font:600 17px Fredoka,ui-rounded,system-ui,sans-serif;color:#eceef6}.who span{font-size:12.5px;color:#a9acc2}
.now{white-space:nowrap;font-weight:600}.now i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:8px;vertical-align:1px}
@media(max-width:860px){.team thead{display:none}.team tr{display:grid;gap:4px;padding:12px 0;border-bottom:1px solid #22263a}.team tr:last-child{border-bottom:0}.team td{border:0;padding:2px 0}.team td:not(.who)::before{content:attr(data-l);display:block;font-size:11px;font-weight:700;letter-spacing:.06em;color:#9a9eb6;margin-top:6px}.now{white-space:normal}}

.room{border:1px solid #272b3e;border-radius:16px;overflow:hidden}.room svg{display:block;width:100%;height:auto}
.picks{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.pick{font:600 13px Inter,system-ui,sans-serif;color:#eceef6;background:#1e2233;border:1px solid #3a3f5c;border-radius:999px;padding:0 14px;min-height:44px;display:flex;align-items:center;gap:8px;cursor:pointer}
.pick i{width:8px;height:8px;border-radius:50%}.pick[aria-pressed=true]{border-color:var(--c)}
.pick:focus-visible{outline:3px solid #a3e635;outline-offset:2px}
@media(max-width:860px){.main{grid-template-columns:1fr}.chips{margin-left:0}}
@media(prefers-reduced-motion:reduce){*{animation:none!important}}
</style></head><body><div class="wrap">
<header>
  <div class="brand"><svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true"><path d="M15 2 L26 8.5 V21.5 L15 28 L4 21.5 V8.5 Z" fill="none" stroke="#a3e635" stroke-width="2.5" stroke-linejoin="round"/><circle cx="15" cy="15" r="4.5" fill="#a3e635"/></svg><h1>Agent HQ</h1></div>
  <div class="chips">${chip(STATUS.working.color, `${count('working')} working`)}${chip(STATUS.needs.color, `${count('needs')} needs you`)}${chip(STATUS.done.color, `${doneCount(s)} done`)}</div>
  <div class="lvl"><div><span>HQ level ${level}</span><span>${s.xp.toLocaleString('en-US')} XP</span></div><div class="bar"><i style="width:${into}%"></i></div></div>
</header>
<div class="main">
  <section>
    <div class="floorhead"><h2>The floor</h2><span>Tap an agent to inspect</span></div>
    <div class="floor">${desks}<div aria-label="Empty desk">${hireSvg().replace('<svg ', '<svg style="width:100%;height:auto;display:block" ')}</div></div>
    <div class="floorhead" style="margin-top:18px"><h2>Break room</h2><span>${onBreak.length ? `${onBreak.length} taking a break` : 'Empty'}</span></div>
    <div class="room">${breakRoomSvg(onBreak, now).replace('<svg ', '<svg role="img" aria-label="Break room" ')}</div>
    ${onBreak.length ? `<div class="picks">${onBreak.map(a => `<button class="pick" data-id="${esc(a.id)}"><i style="background:${STATUS[a.status].color}"></i>${esc(a.name)}</button>`).join('')}</div>` : ''}
  </section>
  <aside id="insp" aria-live="polite"></aside>
</div>
${teamTable(s, lead)}
<section class="log"><h2>Quest log</h2>${feed ? `<ol>${feed}</ol>` : '<p class="note">No quests yet.</p>'}</section>
<p class="stamp">Snapshot of this session at ${stamp}. Ask Claude to refresh it for the latest.</p>
</div>
<script>{
const agents = ${json};
const insp = document.getElementById('insp');
const escH = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function show(id){
  const a = agents.find(x => x.id === id) || agents[0];
  document.querySelectorAll('[data-id]').forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.id === a.id)); b.style.setProperty('--c', a.color) });
  insp.style.setProperty('--c', a.color);
  insp.innerHTML = a.portrait +
    '<div class="lbl">CURRENT QUEST</div><p class="task">' + escH(a.task) + '</p>' +
    (a.waitingOn ? '<p class="task" style="color:#fbbf24">Waiting on ' + escH(a.waitingOn) + '</p>' : '') +
    (a.pct === null ? '' : '<div style="display:flex;gap:10px;align-items:center"><div class="bar" style="flex:1"><i style="width:' + a.pct + '%;background:' + a.color + '"></i></div><b style="font-size:13px">' + a.pct + '%</b></div>') +
    '<div class="lbl">RECENT MOVES</div>' +
    (a.actions.length ? '<ul class="moves">' + a.actions.map(m => '<li>' + escH(m) + '</li>').join('') + '</ul>' : '<p class="note">Nothing yet.</p>') +
    (a.id.indexOf('bench-') === 0
      ? '<p class="note">No agent behind this hero yet. Ask Claude for a task that fits them and they will take a desk.</p>'
      : '<p class="note">Peek, Reply and Stop work in the live panel. Here, ask Claude in the chat to message or stop ' + escH(a.name) + '.</p>');
}
document.querySelectorAll('[data-id]').forEach(b => b.addEventListener('click', () => show(b.dataset.id)));
show(agents[0].id);
}</script></body></html>`
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

export const register: Register = on => {
  // Calls waiting on a permission: decided after a short grace period so a call
  // auto mode allows at once never flashes NEEDS YOU.
  const pendingAsks = new Map<string, string>()
  let lastSnapshot = ''

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'hq', description: 'Open Agent HQ, the live office of your agents' })
    void $.ui.open({ id: PANE, title: 'Agent HQ', backgroundColor: '#11131d' })

    const savedFeed = await $.store.get('feed')
    if (Array.isArray(savedFeed)) {
      await update($, hq, s => (s.feed.length ? s : { ...s, feed: (savedFeed as FeedItem[]).slice(0, 40) }))
    }
    // Log lines to bring back (e.g. ones a reload lost) are dropped in a file
    // beside the snapshot page; they are merged in by time once, then the file goes.
    try {
      const raw = await $.fs.read(RESTORE_PATH)
      const extra = (JSON.parse(raw) as FeedItem[]).filter(
        f => typeof f.at === 'number' && typeof f.who === 'string' && typeof f.text === 'string' && typeof f.color === 'string',
      )
      await update($, hq, s => {
        const seen = new Set(s.feed.map(f => `${f.at}|${f.who}|${f.text}`))
        const merged = [...s.feed, ...extra.filter(f => !seen.has(`${f.at}|${f.who}|${f.text}`))]
        return { ...s, feed: merged.sort((x, y) => y.at - x.at).slice(0, 40) }
      })
      await $.store.set('feed', (await read($, hq)).feed)
      await $.fs.remove(RESTORE_PATH)
    } catch {
      // No file to import.
    }
    const savedXp = await $.store.get('xp')
    if (typeof savedXp === 'number') {
      await update($, hq, s => (s.xp >= savedXp ? s : { ...s, xp: savedXp }))
    }

    // Keep the floor in step with the engine: agents waiting on the person, a
    // progress summary, agents this mod missed, and old DONE desks clearing out.
    $.clock.every(2500, () => {
      void (async () => {
        const list = await $.agent.list()
        const now = await $.clock.now()
        await update($, hq, s => {
          let cur = s
          for (const info of list) {
            const mine = cur.agents.find(a => a.id === info.id)
            const isLive = info.status === 'running' || info.status === 'waiting' || info.status === 'pending'
            if (!mine) {
              if (!isLive) continue
              const a = makeAgent(info.id, info.type, info.description, '', now, cur.agents)
              cur = pushFeed({ ...cur, agents: [...cur.agents, a] }, { at: now, who: a.name, color: STATUS.working.color, text: `Walked onto the floor: ${a.task}` })
              continue
            }
            if (mine.status === 'done' || mine.status === 'idle') continue
            if (info.status === 'waiting' && mine.status !== 'needs') {
              cur = withAgent(cur, mine.id, a => ({ ...a, status: 'needs', waitingOn: 'your answer' }))
              cur = pushFeed(cur, { at: now, who: mine.name, color: STATUS.needs.color, text: 'Needs your answer' })
            } else if (info.status === 'running' && mine.status === 'needs' && mine.waitingOn === 'your answer') {
              cur = withAgent(cur, mine.id, a => ({ ...a, status: 'working', waitingOn: undefined }))
            }
            const summary = info.label && info.label !== info.description ? info.label.split('\n')[0] : ''
            if (summary && !mine.actions.includes(summary)) {
              cur = withAgent(cur, mine.id, a => ({ ...a, actions: [summary, ...a.actions].slice(0, 8) }))
            }
          }
          return prune(cur, now)
        })
        const snap = await read($, hq)
        const key = JSON.stringify(snap)
        if (key !== lastSnapshot) {
          lastSnapshot = key
          await $.store.set('feed', snap.feed)
          await $.fs.write(SNAPSHOT_PATH, pageHtml(snap, now))
        }
      })().catch(() => undefined)
    })

    return next(e)
  })

  on('command.run', { command: 'hq' }, async $ => {
    const surfaces = await $.session.surfaces().catch(() => [] as readonly string[])
    let r = await $.ui.open({ id: PANE, title: 'Agent HQ', backgroundColor: '#11131d', focus: true })
    let how = 'docked'
    if (!r.isPlaced) {
      // Some apps (a tablet, a phone) have no room beside the chat: ask for the whole window.
      await $.ui.close({ id: PANE }).catch(() => undefined)
      r = await $.ui.open({ id: PANE, title: 'Agent HQ', backgroundColor: '#11131d', focus: true, placement: 'full' })
      how = 'full window'
    }
    const where = surfaces.length ? surfaces.join(', ') : 'none attached'
    return {
      text: r.isPlaced
        ? `Agent HQ is open (${how}). Surfaces: ${where}.`
        : `Agent HQ could not be placed: ${'reason' in r ? String(r.reason) : 'unknown'}. Surfaces: ${where}.`,
    }
  })

  // A character walks to a desk when an agent starts.
  on('agent.spawn', async ($, e, next) => {
    const r = await next(e)
    if (!r.agentId) return r
    const id = r.agentId
    const now = await $.clock.now()
    await update($, hq, s => {
      if (s.agents.some(a => a.id === id)) {
        return withAgent(s, id, a => ({ ...a, status: 'working', endedAt: undefined, task: e.description || a.task }))
      }
      const a = makeAgent(id, e.subagentType, e.description, e.prompt, now, s.agents.filter(x => x.status === 'working' || x.status === 'needs'))
      return pushFeed({ ...s, agents: [...s.agents, a] }, { at: now, who: a.name, color: STATUS.working.color, text: `Took a desk: ${a.task}` })
    })
    return r
  })

  // ... and is marked DONE when it reports back.
  on('agent.report', async ($, e, next) => {
    const r = await next(e)
    const now = await $.clock.now()
    const isDone = e.status === 'completed'
    let xp = 0
    await update($, hq, s => {
      const a = s.agents.find(x => x.id === e.agentId)
      const who = a?.name ?? e.subagentType
      let n = s
      if (a) {
        const last = isDone ? 'Reported back' : e.status === 'failed' ? 'Hit an error and stopped' : 'Was stopped'
        n = withAgent(n, a.id, x => ({ ...x, status: isDone ? 'done' : 'idle', endedAt: now, waitingOn: undefined, actions: [last, ...x.actions].slice(0, 8) }))
      }
      if (isDone) {
        n = { ...n, xp: n.xp + XP_PER_QUEST, completed: n.completed + 1 }
        xp = n.xp
        const levelUp = Math.floor(n.xp / XP_PER_LEVEL) > Math.floor(s.xp / XP_PER_LEVEL)
        n = pushFeed(n, { at: now, who, color: STATUS.done.color, text: `Quest complete: ${a?.task ?? 'task'} (+${XP_PER_QUEST} XP)` })
        if (levelUp) n = pushFeed(n, { at: now, who: 'HQ', color: '#e0a43a', text: `Level up! HQ is now level ${Math.floor(n.xp / XP_PER_LEVEL) + 1}` })
      } else {
        n = pushFeed(n, { at: now, who, color: STATUS.idle.color, text: e.status === 'failed' ? 'Quest failed' : 'Quest stopped' })
      }
      return n
    })
    if (xp) await $.store.set('xp', xp)
    return r
  })

  // Progress: every tool call an agent (or the lead) makes.
  on('tool.call', async ($, e, next) => {
    const action = describeCall(e as unknown as Record<string, unknown>)
    const agentId = e.agentId
    await update($, hq, s => {
      if (!agentId) {
        return { ...s, lead: { ...s.lead, status: (s.lead.status === 'needs' ? 'needs' : 'working') as Status, tools: s.lead.tools + 1, actions: [action, ...s.lead.actions].slice(0, 8) } }
      }
      if (!s.agents.some(a => a.id === agentId)) return s
      return withAgent(s, agentId, a => ({ ...a, tools: a.tools + 1, actions: [action, ...a.actions].slice(0, 8) }))
    })
    const r = await next(e)
    pendingAsks.delete(e.tool_use_id)
    if (agentId) {
      await update($, hq, s =>
        withAgent(s, agentId, a => (a.status === 'needs' && a.waitingOn !== 'your answer' ? { ...a, status: 'working', waitingOn: undefined } : a)),
      )
    }
    return r
  })

  // NEEDS YOU: an agent's call that waits on a permission.
  on('tool.check', async ($, e, next) => {
    const r = await next(e)
    const agentId = e.agentId
    if (r.decision === 'ask' && agentId) {
      const id: string = e.tool_use_id ?? ''
      pendingAsks.set(id, agentId)
      $.clock.after(1500, () => {
        if (pendingAsks.get(id) !== agentId) return
        void (async () => {
          const now = await $.clock.now()
          await update($, hq, s => {
            const a = s.agents.find(x => x.id === agentId)
            if (!a || a.status === 'done' || a.status === 'idle') return s
            const n = withAgent(s, agentId, x => ({ ...x, status: 'needs', waitingOn: `permission for ${e.tool}` }))
            return pushFeed(n, { at: now, who: a.name, color: STATUS.needs.color, text: `Needs your OK to use ${e.tool}` })
          })
        })().catch(() => undefined)
      })
    }
    return r
  })

  on('tool.run', async ($, e, next) => {
    pendingAsks.delete(e.tool_use_id)
    const agentId = e.agentId
    if (agentId) {
      await update($, hq, s =>
        withAgent(s, agentId, a => (a.status === 'needs' ? { ...a, status: 'working', waitingOn: undefined } : a)),
      )
    }
    return next(e)
  })

  // The Conductor follows the main session.
  on('session.state', async ($, e, next) => {
    const status: Status = e.status === 'busy' ? 'working' : e.status === 'waiting' ? 'needs' : 'idle'
    const now = await $.clock.now()
    await update($, hq, s => {
      if (s.lead.status === status && s.lead.waitingOn === e.waitingFor) return s
      let n: HQ = { ...s, lead: { ...s.lead, status, waitingOn: e.waitingFor } }
      if (status === 'needs') n = pushFeed(n, { at: now, who: HEROES.lead.name, color: STATUS.needs.color, text: `Waiting on you: ${e.waitingFor ?? 'your input'}` })
      return n
    })
    return next(e)
  })

  // -------------------------------------------------------------------------
  // The pane
  // -------------------------------------------------------------------------

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const els = $.ui.resolve(e)
    const Svg = 'Svg' in els ? els.Svg : null
    const s = await read($, hq)
    const now = await $.clock.now()
    const lead = leadAgent(s, now)
    const bench = benchAgents(s, now)
    const everyone = [lead, ...s.agents, ...bench]
    const onBreak = breakList(s, lead, bench)
    const floor = everyone.filter(a => !isOnBreak(a))
    const select = (id: string | null) => update($, hq, x => ({ ...x, selected: x.selected === id ? null : id }))
    const cur = everyone.find(a => a.id === s.selected) ?? null

    const header = Svg ? (
      <Svg source={headerSvg(s)} alt={`Agent HQ: ${s.agents.filter(a => a.status === 'working').length} working, ${doneCount(s)} done, ${s.xp} XP`} />
    ) : (
      <Text bold>
        Agent HQ · {s.agents.filter(a => a.status === 'working').length} working · {s.agents.filter(a => a.status === 'needs').length} needs you · {doneCount(s)} done · Lv {Math.floor(s.xp / XP_PER_LEVEL) + 1} ({s.xp} XP)
      </Text>
    )

    const desks = floor.map(a => (
      <Box key={`desk-${a.id}`} flexDirection="column" alignItems="center" gap={0}>
        {Svg ? (
          <Svg source={deskSvg(a, now, a.id === s.selected)} alt={`${a.name}, ${STATUS[a.status].label}: ${a.task}`} width={180} height={204} />
        ) : (
          <Text color={STATUS[a.status].color}>
            ● {a.name} — {STATUS[a.status].label} — {a.task}
          </Text>
        )}
        <Button key={`pick-${a.id}`} plain dimColor={a.id !== s.selected} label={a.id === s.selected ? 'Close inspector' : `Inspect ${a.name}`} onPress={() => select(a.id)} />
      </Box>
    ))

    const inspector = cur && (
      <Box flexDirection="column" gap={1} padding={2} backgroundColor="#171a27" borderStyle="round" borderColor={STATUS[cur.status].color}>
        {Svg ? (
          <Svg source={portraitSvg(cur, now)} alt={`${cur.name}, ${cur.role}`} width={340} height={120} />
        ) : (
          <Text bold>{cur.name} · {cur.role} · {STATUS[cur.status].label}</Text>
        )}
        <Text size="caption" weight="bold" color="#9a9eb6">CURRENT QUEST</Text>
        <Text weight="semibold">{cur.task}</Text>
        {cur.waitingOn && <Text color={STATUS.needs.color}>Waiting on {cur.waitingOn}</Text>}
        {cur.id !== LEAD_ID && !isBench(cur) && (
          <Box flexDirection="row" gap={1} alignItems="center">
            <Text tabular>{progressOf(cur)}%</Text>
            <Text dimColor>· {cur.tools} tool call{cur.tools === 1 ? '' : 's'}</Text>
          </Box>
        )}
        <Text size="caption" weight="bold" color="#9a9eb6">RECENT MOVES</Text>
        {cur.actions.length === 0 && <Text dimColor>Nothing yet.</Text>}
        {cur.actions.slice(0, 6).map(line => (
          <Text color="#d6d8e4">
            <Text color={STATUS[cur.status].color}>• </Text>
            {line}
          </Text>
        ))}
        {isBench(cur) && <Text dimColor>No agent behind this hero yet. Ask Claude for a task that fits a {HEROES[cur.hero].role.toLowerCase()} and they will take a desk.</Text>}
        <Box flexDirection="row" gap={1} flexWrap="wrap">
          {!isBench(cur) && [
          <Button
            key="peek"
            variant="primary"
            label="Peek"
            onPress={async () => {
              const r = await $.ui.view(cur.id === LEAD_ID ? {} : { agentId: cur.id })
              if (r && 'deny' in r && r.deny) $.ui.toast(`Can't show that transcript: ${r.deny}`)
            }}
          />,
          <Button
            key="reply"
            label="Reply"
            onPress={async () => {
              try {
                const text = await $.ui.ask(`Message for ${cur.name}`)
                if (!text.trim()) return
                if (cur.id === LEAD_ID) {
                  await $.prompt.submit({ text })
                } else {
                  await $.session.send({ to: { agentId: cur.id }, text })
                }
                const at = await $.clock.now()
                await update($, hq, x => pushFeed(x, { at, who: 'You', color: '#eceef6', text: `Replied to ${cur.name}` }))
              } catch {
                // Dismissed, or the agent can no longer receive messages.
              }
            }}
          />,
          ]}
          {cur.id !== LEAD_ID && (cur.status === 'working' || cur.status === 'needs') && (
            <Button
              key="stop"
              label="Stop"
              onPress={async () => {
                const r = await $.tool.call({ tool: 'TaskStop', task_id: cur.id })
                const at = await $.clock.now()
                const failed = r && typeof r === 'object' && 'deny' in r && r.deny
                await update($, hq, x => pushFeed(x, { at, who: 'You', color: '#fca5a5', text: failed ? `Couldn't stop ${cur.name}` : `Stopped ${cur.name}` }))
              }}
            />
          )}
          <Button key="close" label="Close" dimColor onPress={() => select(null)} />
        </Box>
      </Box>
    )

    return (
      <Box flexDirection="column" gap={1} padding={1} backgroundColor="#11131d">
        {header}
        <Box flexDirection="row" justifyContent="space-between">
          <Text size="heading" weight="semibold" color="#eceef6">The floor</Text>
          <Text size="footnote" color="#9a9eb6">Tap an agent to inspect</Text>
        </Box>
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {desks}
          {Svg ? <Svg source={hireSvg()} alt="Empty desk: hire an agent" width={180} height={204} /> : <Text dimColor>[ empty desk: hire an agent ]</Text>}
        </Box>
        <Box flexDirection="row" justifyContent="space-between">
          <Text size="heading" weight="semibold" color="#eceef6">Break room</Text>
          <Text size="footnote" color="#9a9eb6">{onBreak.length ? `${onBreak.length} taking a break` : 'Empty'}</Text>
        </Box>
        {Svg ? (
          <Svg source={breakRoomSvg(onBreak, now)} alt={onBreak.length ? `Break room: ${onBreak.map(a => a.name).join(', ')}` : 'Break room: empty'} />
        ) : (
          <Text dimColor>{onBreak.length ? onBreak.map(a => a.name).join(', ') : 'Nobody on break.'}</Text>
        )}
        {onBreak.length > 0 && (
          <Box flexDirection="row" flexWrap="wrap" gap={1}>
            {onBreak.map(a => (
              <Button key={`pick-${a.id}`} plain dimColor={a.id !== s.selected} label={a.id === s.selected ? 'Close inspector' : `Inspect ${a.name}`} onPress={() => select(a.id)} />
            ))}
          </Box>
        )}
        {inspector}
        <Box flexDirection="column" gap={0} padding={1} backgroundColor="#171a27" borderStyle="round" borderColor="#272b3e">
          <Text size="heading" weight="semibold" color="#c3c6d8">Quest log</Text>
          {s.feed.length === 0 && <Text dimColor>No quests yet. Spawn an agent to get the floor moving.</Text>}
          {s.feed.slice(0, 10).map(f => (
            <Text>
              <Text tabular color="#9a9eb6">{hhmm(f.at)}  </Text>
              <Text bold color={f.color}>{f.who}  </Text>
              <Text color="#d6d8e4">{f.text}</Text>
            </Text>
          ))}
        </Box>
      </Box>
    )
  })
}
