/**
 * Lookup tables for the YAGNI ladder: stdlib (3), native platform (4), installed-dependency capabilities (5),
 * inline helpers (6) and speculative patterns (1).
 */

export interface Rung {
  id: string;
  pattern: RegExp;
  module: string;
  api: string;
  rationale: string;
  platform?: 'darwin';
}

/** Step 3: standard library / language built-ins. */
export const STDLIB_RUNGS: Rung[] = [
  { id: 'uuid', pattern: /\b(?:uuid|guid|unique\s+id(?:entifier)?s?|random\s+id)\b/i, module: 'node:crypto', api: 'crypto.randomUUID()', rationale: 'randomUUID() is built in; no uuid package or hand-rolled v4 generator.' },
  { id: 'deep-clone', pattern: /\bdeep\s*(?:clone|copy)\b|\bclone\s*deep\b|\bclone\s+(?:an?\s+)?(?:object|nested)/i, module: 'global structuredClone', api: 'structuredClone(value)', rationale: 'structuredClone is a global in Node 17+ and browsers; no lodash.cloneDeep or JSON round-trip.' },
  { id: 'http-client', pattern: /\baxios\b|\bnode-fetch\b|\bhttp\s+client\b|\bhttp\s+requests?\b|\brest\s+(?:api\s+)?client\b|\bapi\s+calls?\b|\bfetch\s+(?:data|json)\b/i, module: 'global fetch', api: 'fetch()', rationale: 'Global fetch (Node 18+) covers HTTP calls without axios, node-fetch or request.' },
  { id: 'date-format', pattern: /\b(?:date|time|timestamp)s?\s*(?:format(?:ting|ter)?|locali[sz]\w*)\b|\bformat(?:ting)?\s+(?:a\s+|the\s+)?(?:date|time|timestamp)s?\b|\bmoment(?:js)?\b|\bdayjs\b|\bdate-fns\b|\brelative\s+time\b/i, module: 'global Intl', api: 'Intl.DateTimeFormat / Intl.RelativeTimeFormat', rationale: 'Intl formats and localizes dates natively; no moment/dayjs/date-fns.' },
  { id: 'hash', pattern: /\b(?:sha-?\d*|md5|hmac|checksum|hash(?:ing)?|digest|random\s*bytes|crypto)\b/i, module: 'node:crypto', api: 'crypto.createHash() / crypto.randomBytes()', rationale: 'node:crypto handles hashing and random bytes without crypto-js.' },
  { id: 'fs-recursive', pattern: /\brimraf\b|\bmkdirp\b|\bfs-extra\b|\brecursive(?:ly)?\s+(?:delete|remove|mkdir|create\s+director)/i, module: 'node:fs', api: 'fs.rmSync(p, { recursive: true, force: true }) / fs.mkdirSync(p, { recursive: true })', rationale: 'Recursive delete/mkdir are built into node:fs.' },
  { id: 'fs', pattern: /\b(?:read\s*file|write\s*file|mkdir|file\s*exists|fs|read\s*dir|stream|file\s*system)\b/i, module: 'node:fs', api: 'node:fs / node:fs/promises', rationale: 'node:fs covers files, directories and streams without fs-extra.' },
  { id: 'path', pattern: /\b(?:join\s*path|resolve\s*path|basename|dirname|extension|filepath)\b/i, module: 'node:path', api: 'node:path', rationale: 'node:path is the cross-platform way to manipulate paths.' },
  { id: 'os', pattern: /\b(?:hostname|homedir|tmpdir|uptime|cpu\s+(?:count|info|usage)|free\s+memory|os\s+info)\b/i, module: 'node:os', api: 'node:os', rationale: 'node:os exposes host metrics without extra modules.' },
  { id: 'child-process', pattern: /\b(?:spawn|child\s*process|fork|run\s*(?:a\s+)?(?:shell\s+)?command|execa)\b/i, module: 'node:child_process', api: 'child_process.execFile / spawn', rationale: 'node:child_process replaces execa.' },
  { id: 'url', pattern: /\b(?:parse\s*url|format\s*url|query\s*string|search\s*params)\b|\bqs\b/i, module: 'global URL', api: 'new URL() / URLSearchParams', rationale: 'URL and URLSearchParams are globals; no query-string or qs.' },
  { id: 'base64', pattern: /\bbase-?64\b/i, module: 'global Buffer', api: "Buffer.from(x).toString('base64')", rationale: 'Buffer encodes/decodes base64 natively.' },
  { id: 'colors', pattern: /\bchalk\b|\bansi\s+colou?rs?\b|\bterminal\s+colou?rs?\b|\bcolori[sz]e\b/i, module: 'node:util', api: 'util.styleText()', rationale: 'util.styleText (Node 20.12+) styles terminal output; no chalk.' },
  { id: 'cli-args', pattern: /\bparse\s+(?:cli|command[\s-]*line)\s+(?:args|arguments|flags)\b|\bargv\s+parser\b|\bcommander\b|\byargs\b|\bminimist\b/i, module: 'node:util', api: 'util.parseArgs()', rationale: 'util.parseArgs handles flags/options without commander/yargs.' },
  { id: 'dir-walk', pattern: /\bwalk\s+(?:a\s+|the\s+)?director(?:y|ies)\b|\bglob\b|\blist\s+files\s+recursive/i, module: 'node:fs', api: 'fs.readdirSync(dir, { recursive: true })', rationale: 'Recursive directory listing is built into node:fs.' },
];

/** Step 4: native platform features: browser (HTML/CSS/DOM), OS CLIs, schedulers. */
export const NATIVE_RUNGS: Rung[] = [
  { id: 'date-picker', pattern: /\bdate\s*[-]?\s*pick(?:er)?s?\b|\bdatepicker\b|\bcalendar\s+(?:widget|picker|popup)\b/i, module: 'HTML', api: '<input type="date">', rationale: 'Browsers ship a native, accessible date picker; a custom calendar widget needs its own keyboard and accessibility handling.' },
  { id: 'time-picker', pattern: /\btime\s*[-]?\s*pick(?:er)?s?\b/i, module: 'HTML', api: '<input type="time">', rationale: 'Native time input with built-in keyboard and a11y support.' },
  { id: 'color-picker', pattern: /\bcolou?r\s*[-]?\s*pick(?:er)?s?\b/i, module: 'HTML', api: '<input type="color">', rationale: 'Native color picker provided by the browser/OS.' },
  { id: 'modal', pattern: /\b(?:modal|dialog\s*(?:box|window)?|pop-?up|lightbox)\b/i, module: 'HTML', api: '<dialog> + dialog.showModal()', rationale: '<dialog> gives focus trapping, Esc handling and a backdrop natively.' },
  { id: 'form-validation', pattern: /\bform\s+validation\b|\bvalidat\w*\s+(?:the\s+|a\s+)?(?:html\s+)?form\b|\brequired\s+fields?\b/i, module: 'HTML', api: 'required / pattern / type=email + form.checkValidity()', rationale: 'HTML constraint validation covers required, pattern and type checks with native error UI.' },
  { id: 'lazy-images', pattern: /\blazy[\s-]*(?:load(?:ing)?)?\s*(?:of\s+)?images?\b|\bimages?\s+lazy[\s-]*load|\blazy[\s-]*load(?:ing)?\b/i, module: 'HTML', api: '<img loading="lazy">', rationale: 'Native lazy loading; no IntersectionObserver code or library.' },
  { id: 'smooth-scroll', pattern: /\bsmooth[\s-]*scroll(?:ing)?\b/i, module: 'CSS', api: 'html { scroll-behavior: smooth }', rationale: 'One CSS declaration replaces scroll-animation JS.' },
  { id: 'accordion', pattern: /\b(?:accordion|collapsible|disclosure\s+widget|expand\s*\/\s*collapse)\b/i, module: 'HTML', api: '<details><summary>', rationale: '<details> is a native, accessible disclosure widget.' },
  { id: 'autocomplete', pattern: /\b(?:autocomplete|type-?ahead|combobox)\b/i, module: 'HTML', api: '<input list> + <datalist>', rationale: '<datalist> provides native suggestions for simple cases.' },
  { id: 'range-slider', pattern: /\b(?:range\s+slider|slider\s+input|slider)\b/i, module: 'HTML', api: '<input type="range">', rationale: 'Native range input is accessible and keyboard-operable.' },
  { id: 'progress', pattern: /\bprogress\s*bar\b/i, module: 'HTML', api: '<progress value max>', rationale: 'Native progress element.' },
  { id: 'sticky', pattern: /\bsticky\s+(?:header|nav(?:bar)?|sidebar)\b/i, module: 'CSS', api: 'position: sticky', rationale: 'CSS sticky positioning replaces scroll listeners.' },
  { id: 'clipboard', pattern: /\bclipboard\b|\bcopy\s+to\s+clipboard\b/i, module: 'DOM', api: 'navigator.clipboard.writeText()', rationale: 'Async Clipboard API is built into browsers.' },
  { id: 'scheduling', pattern: /\b(?:cron|schedul(?:e|ing|er)\b|(?:run|runs)\s+(?:every|daily|hourly|nightly|weekly)|recurring\s+(?:job|task))/i, module: 'OS', api: process.platform === 'darwin' ? 'launchd (~/Library/LaunchAgents plist) or crontab' : 'cron / systemd timer', rationale: 'The OS scheduler runs recurring jobs even when the app is not running; no in-process scheduler library.' },
  { id: 'screenshot', pattern: /\b(?:screen\s*capture|take\s*screenshot|grab\s*screen)\b/i, module: 'macOS', api: 'screencapture -x <file>', rationale: 'macOS ships screencapture with zero dependencies.', platform: 'darwin' },
  { id: 'battery', pattern: /\b(?:battery|thermals|pmset)\b/i, module: 'macOS', api: 'pmset -g batt / pmset -g therm', rationale: 'macOS pmset reports power and thermal state.', platform: 'darwin' },
  { id: 'open', pattern: /\b(?:open\s*url|open\s*browser|open\s*file)\b/i, module: 'OS', api: process.platform === 'darwin' ? 'open <url>' : 'xdg-open <url>', rationale: 'open / xdg-open launch the default app.' },
  { id: 'git', pattern: /\bgit\s*(?:status|diff|commit|log|blame|branch)\b/i, module: 'CLI', api: 'git', rationale: 'The git CLI is reliable; no git bindings needed.' },
];

/** Step 6: small inline helpers instead of utility libraries. */
export const INLINE_RUNGS: Rung[] = [
  { id: 'debounce', pattern: /\b(?:debounce|throttle)\b/i, module: 'inline', api: 'a small setTimeout wrapper', rationale: 'debounce/throttle is a few lines; no lodash import.' },
  { id: 'memoize', pattern: /\bmemoi[sz]e\b/i, module: 'inline', api: 'Map-backed wrapper', rationale: 'A Map keyed on arguments covers memoization.' },
  { id: 'lodash-bits', pattern: /\blodash\b|\bunderscore\b|\bgroup\s*by\b|\bchunk\s+(?:an?\s+)?array\b|\bunique\s+(?:values|array|items)\b|\bdedup(?:e|licate)\b|\bflatten\b/i, module: 'inline', api: 'Object.groupBy / [...new Set(x)] / Array.prototype.flat', rationale: 'ES2023+ built-ins replace common lodash helpers.' },
];

/** Step 5 capability -> packages that may already be installed. */
export const DEP_CAPABILITIES: Array<{ id: string; pattern: RegExp; packages: string[] }> = [
  { id: 'validation', pattern: /\bvalidat\w*|\bschema\b|\bparse\s+(?:and\s+)?validate\b/i, packages: ['zod', 'yup', 'joi', 'ajv', 'valibot'] },
  { id: 'date library', pattern: /\bdates?\b|\btime\s*zones?\b/i, packages: ['dayjs', 'date-fns', 'luxon'] },
  { id: 'http', pattern: /\bhttp\b|\bapi\s+client\b/i, packages: ['axios', 'got', 'ky', 'undici'] },
  { id: 'cli', pattern: /\bcli\b|\bcommand[\s-]*line\b/i, packages: ['commander', 'yargs', 'minimist'] },
  { id: 'logging', pattern: /\blogg(?:ing|er)\b/i, packages: ['pino', 'winston'] },
  { id: 'utility belt', pattern: /\bdeep\s+merge\b|\bgroup\s*by\b|\bdebounce\b|\bthrottle\b/i, packages: ['lodash', 'lodash-es', 'underscore', 'ramda'] },
];

/**
 * Unnecessary / speculative patterns indicating violation of Step 1 (Necessity / YAGNI)
 */
export const SPECULATIVE_PATTERNS = [
  {
    pattern: /\b(?:just\s*in\s*case|in\s*case\s*(?:we\s*)?need|for\s*future\s*use|future-proof(?:ing)?|might\s*need\s*later|premature\s*abstraction|speculative)\b/i,
    rationale: 'YAGNI Violation: Speculative feature rejected. Code should only satisfy current explicit requirements.',
  },
  {
    pattern: /\b(?:generic\s*(?:plugin\s*system|database\s*driver|abstraction|framework)|abstract\s*factory\s*pattern|complex\s*dependency\s*injection)\b/i,
    rationale: 'YAGNI Violation: Over-architected pattern for a single direct consumer. Prefer direct, typed composition.',
  },
  {
    pattern: /\b(?:wrapper\s*around\s*wrapper|pass-through\s*proxy|redundant\s*facade)\b/i,
    rationale: 'YAGNI Violation: Redundant abstraction layer adding friction without functional value.',
  },
];


/** Suggested replacements when a caller proposes installing one of these packages. */
export const DEP_ALTERNATIVES: Record<string, string> = {
  uuid: 'Use native crypto.randomUUID() from node:crypto',
  axios: 'Use native global fetch()',
  'node-fetch': 'Use native global fetch()',
  chalk: 'Use util.styleText() from node:util',
  lodash: 'Use ES2023 built-ins (Object.groupBy, Set, Array.prototype.flat) or a small inline helper',
  moment: 'Use native Date / Intl.DateTimeFormat APIs',
  dayjs: 'Use native Date / Intl.DateTimeFormat APIs',
  rimraf: 'Use fs.rmSync(path, { recursive: true, force: true }) from node:fs',
  mkdirp: 'Use fs.mkdirSync(path, { recursive: true }) from node:fs',
  'fs-extra': 'Use native node:fs and node:fs/promises',
};
