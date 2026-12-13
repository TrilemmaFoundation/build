// Brand linter for Foundation hosts. Flags what the Trilemma brand v1.3 retires: old colours
// and token names, old Tailwind palette keys, Roboto, shadows, gradients, heavy weights, and
// raw colour literals outside the contract's token and theme files.
//
//   node scripts/check-brand.mjs            warn: print findings, exit 0
//   node scripts/check-brand.mjs --strict   print findings, exit 1 when there are any
//
// Scans <repo>/src and <repo>/api, plus root files: index.html, tailwind*, vite.config*,
// next.config*, docusaurus.config*. Skips src/design/ (the contract's own token and chrome
// files), test files and test directories. Tailwind config files hold the theme, so colour
// literals are not reported there. design.config.json "brandAllow" lists paths to skip: exact
// files, or directories written with a trailing "/". Synced into hosts with the design checker.
import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from "node:fs";
import { basename, extname, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const SCAN_DIRECTORIES = ["src", "api"];
const ROOT_FILE =
  /^(?:tailwind[\w.-]*|vite\.config|next\.config|docusaurus\.config)\.[cm]?[jt]s$|^index\.html$/;
const THEME_FILE = /^tailwind[\w.-]*\.[cm]?[jt]s$/;
// A quoted string or template literal (on one line) whose content is a class list: only
// class-ish tokens separated by whitespace. Element text and prose with punctuation do not match.
const QUOTED = /(["'`])([^"'`\n]*)\1/g;
const CLASS_LIST = /^\s*[a-z0-9:/[\]\-.%]+(?:\s+[a-z0-9:/[\]\-.%]+)*\s*$/;
// The PWA theme-color meta tag carries the brand paper colour as a literal by design.
const THEME_COLOR_META = /<meta\b[^>]*\bname=["']theme-color["']/;
const CONFIG = "design.config.json";
const SOURCE_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".css",
  ".html",
  ".svg",
]);
const TEST_DIRECTORIES = new Set(["__tests__", "__mocks__", "test", "tests"]);
const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;

// Colours from the 2.x palette. Their v1.3 replacements are in the message.
const RETIRED_HEX = new Map([
  ["FF9940", "digital amber is now gold E3B656"],
  ["FFC999", "peach glow is now gold at 20%"],
  ["5858C8", "azure bold is now blue 3C57F6"],
  ["F1F1F9", "ghost white is now paper F6F5F0"],
  ["0A0A14", "ink black is now ink 101521"],
  ["B42318", "2.x destructive is now danger C8372D"],
  ["166534", "2.x success is now success 17754C"],
]);

// Contract token names that v1.3 retired. Names that v1.3 reuses (border, link, focus,
// accent, white, success) are not listed.
const OLD_TOKEN_NAMES = [
  "primary-navy",
  "azure-bold",
  "soft-periwinkle",
  "digital-amber",
  "peach-glow",
  "ghost-white",
  "ink-black",
  "background",
  "foreground",
  "header",
  "surface-light",
  "surface-dark",
  "on-light",
  "on-dark",
  "subtle",
  "card",
  "popover",
  "muted",
  "muted-foreground",
  "input",
  "ring",
  "focus-dark",
  "primary",
  "primary-foreground",
  "secondary",
  "secondary-foreground",
  "action-primary",
  "action-primary-foreground",
  "action-primary-hover",
  "action-primary-hover-foreground",
  "action-secondary",
  "action-secondary-foreground",
  "action-secondary-hover",
  "action-secondary-hover-foreground",
  "surface-hover",
  "surface-hover-foreground",
  "highlight-cool",
  "highlight-cool-foreground",
  "highlight-warm",
  "highlight-warm-foreground",
  "accent-foreground",
  "destructive",
  "destructive-foreground",
  "success-foreground",
  "shadow-action",
];

// A hex colour. Not a hash anchor: href="#add", to="#add", src, id and url(#id) are links or
// fragments, and &#039; is an HTML entity, so none of them match.
const HEX =
  /(?<!\b(?:href|to|src|id|xlink:href)\s*=\s*["'`{]{0,2})(?<!\burl\(\s*["']?)(?<!&)#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})(?![\w-])/gi;

const RULES = [
  {
    id: "retired colour",
    pattern: HEX,
    accept: (match) => RETIRED_HEX.has(match.slice(1).toUpperCase()),
  },
  {
    id: "raw hex",
    pattern: HEX,
    accept: (match, line) =>
      !RETIRED_HEX.has(match.slice(1).toUpperCase()) &&
      !THEME_COLOR_META.test(line),
    themeExempt: true,
  },
  {
    id: "old token name",
    pattern: new RegExp(`--tf-(?:${OLD_TOKEN_NAMES.join("|")})(?![\\w-])`, "g"),
  },
  {
    id: "old palette key",
    pattern:
      /(?<![\w-])(?:bg|text|border|ring|fill|stroke|from|to|via|outline|decoration|accent|caret|divide|placeholder|ring-offset)-(?:brand-)?(?:amber|peach|azure|ghost|orange)(?:-\d{2,3})?(?![\w-])/g,
  },
  {
    id: "Roboto",
    pattern: /roboto/gi,
  },
  {
    id: "shadow",
    // box-shadow, drop-shadow, text-shadow, boxShadow (none values are exempt), and shadow-*
    // except shadow-none. A bare shadow class is found by bareShadowHits.
    pattern:
      /(?<![\w-])(?:box-shadow|drop-shadow|text-shadow)(?!\s*:\s*["'`]?none(?![\w-]))|\bboxShadow\b(?!\s*:\s*["'`]?none(?![\w-]))|(?<![\w-])shadow-(?!none(?![\w-]))[\w[][\w\-[\]./%]*/g,
  },
  {
    id: "gradient",
    // CSS gradient functions, Tailwind 3 bg-gradient-*, and Tailwind 4 bg-linear*, bg-radial,
    // bg-conic.
    pattern:
      /(?:linear|radial|conic)-gradient\s*\(|(?<![\w-])bg-gradient-|(?<![\w-])bg-(?:linear|radial|conic)(?!\w)/g,
  },
  {
    id: "colour literal",
    pattern: /(?<![\w-])(?:rgba?|hsla?)\(/gi,
    themeExempt: true,
  },
  {
    id: "heavy weight",
    pattern:
      /\bfont(?:-weight)?\s*:\s*(?:800|900)\b|\bfontWeight\s*:\s*(?:800|900)\b|(?<![\w-])font-(?:extrabold|black)(?![\w-])|(?<![\w-])font-\[(?:800|900)\]/g,
  },
];

/**
 * Bare shadow class hits on one line: the whole token shadow inside a quoted class list, whatever
 * the surrounding keyword, or after @apply. A multi-line template literal is covered only where
 * each line's content is a class list. Prose in quotes made of lowercase words also matches.
 */
function bareShadowHits(line) {
  const hits = [];
  for (const quoted of line.matchAll(QUOTED)) {
    const content = quoted[2];
    if (CLASS_LIST.test(content) && content.split(/\s+/).includes("shadow")) {
      hits.push("shadow");
    }
  }
  const applied =
    line.match(/(?<=@apply[^;\n]*)(?<![\w-])shadow(?![\w-])/g) ?? [];
  for (const hit of applied) {
    hits.push(hit);
  }
  return hits;
}

function walk(root, directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (TEST_DIRECTORIES.has(entry.name)) continue;
      if (relative(root, path).split(sep).join("/") === "src/design") continue;
      files.push(...walk(root, path));
    } else if (
      SOURCE_EXTENSIONS.has(extname(entry.name)) &&
      !TEST_FILE.test(entry.name)
    ) {
      files.push(path);
    }
  }
  return files;
}

/** Zero-based line numbers inside Tailwind 4 @theme { ... } blocks. */
function themeLines(text) {
  const lines = new Set();
  for (const match of text.matchAll(/@theme\b[^{;]*\{/g)) {
    let depth = 1;
    let end = match.index + match[0].length;
    while (end < text.length && depth > 0) {
      if (text[end] === "{") depth++;
      else if (text[end] === "}") depth--;
      end++;
    }
    const first = text.slice(0, match.index).split("\n").length - 1;
    const last = text.slice(0, end).split("\n").length - 1;
    for (let line = first; line <= last; line++) lines.add(line);
  }
  return lines;
}

/** Every file the linter reads: the scanned directories, then the root files it names. */
function sourceFiles(root) {
  const files = [];
  for (const directory of SCAN_DIRECTORIES) {
    const path = resolve(root, directory);
    if (existsSync(path)) files.push(...walk(root, path));
  }
  for (const name of readdirSync(root)) {
    const path = join(root, name);
    if (ROOT_FILE.test(name) && statSync(path).isFile()) files.push(path);
  }
  return files;
}

/** brandAllow from design.config.json. Each entry is a file, or a directory ending in "/". */
export function readBrandAllow(root) {
  const path = resolve(root, CONFIG);
  if (!existsSync(path)) return [];
  const config = JSON.parse(readFileSync(path, "utf8"));
  const allow = config.brandAllow ?? [];
  if (
    !Array.isArray(allow) ||
    allow.some((entry) => typeof entry !== "string")
  ) {
    throw new Error(`${CONFIG}: brandAllow must be an array of paths`);
  }
  return allow.map((entry) => entry.replace(/^\.\//, ""));
}

function isAllowed(file, allow) {
  return allow.some((entry) =>
    entry.endsWith("/") ? file.startsWith(entry) : file === entry,
  );
}

/**
 * Returns one finding per match: { file, line, rule, text }. The raw hex rule skips hex values
 * the retired-colour rule reports, so each match is counted once. Tailwind config files are
 * theme files: colour literals there are not reported.
 */
export function scanBrand(root, { allow = readBrandAllow(root) } = {}) {
  const findings = [];
  for (const path of sourceFiles(root)) {
    const file = relative(root, path).split(sep).join("/");
    if (isAllowed(file, allow)) continue;
    const source = readFileSync(path, "utf8");
    const theme = THEME_FILE.test(basename(path));
    const inThemeBlock =
      extname(path) === ".css" ? themeLines(source) : new Set();
    const lines = source.split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const rule of RULES) {
        if (rule.themeExempt && (theme || inThemeBlock.has(index))) continue;
        for (const match of line.matchAll(rule.pattern)) {
          if (rule.accept && !rule.accept(match[0], line)) continue;
          findings.push({
            file,
            line: index + 1,
            rule: rule.id,
            text: match[0].trim(),
          });
        }
      }
      for (const hit of bareShadowHits(line)) {
        findings.push({ file, line: index + 1, rule: "shadow", text: hit });
      }
    });
  }
  return findings;
}

/** Human-readable report: counts per rule, then every finding. */
export function formatReport(findings, strict) {
  const mode = strict ? "strict" : "warn";
  if (findings.length === 0) {
    return `Brand check (${mode}): no findings`;
  }
  const files = new Set(findings.map((finding) => finding.file)).size;
  const counts = RULES.map((rule) => [
    rule.id,
    findings.filter((finding) => finding.rule === rule.id).length,
  ]).filter(([, count]) => count > 0);
  const lines = [
    `Brand check (${mode}): ${findings.length} findings in ${files} files`,
    ...counts.map(([id, count]) => `  ${id}: ${count}`),
    "",
    ...findings.map(
      (finding) =>
        `${finding.file}:${finding.line} [${finding.rule}] ${finding.text}`,
    ),
  ];
  return lines.join("\n");
}

/* node:coverage disable */
if (
  process.argv[1] &&
  existsSync(process.argv[1]) &&
  import.meta.url === pathToFileURL(realpathSync(resolve(process.argv[1]))).href
) {
  const strict = process.argv.slice(2).includes("--strict");
  try {
    let allow = [];
    try {
      allow = readBrandAllow(process.cwd());
    } catch (error) {
      // A malformed config is an error under --strict and a warning otherwise.
      if (strict) throw error;
      console.warn(
        `Brand check: ${error instanceof Error ? error.message : error}; brandAllow is ignored in warn mode.`,
      );
    }
    const findings = scanBrand(process.cwd(), { allow });
    console.log(formatReport(findings, strict));
    if (strict && findings.length > 0) {
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 2;
  }
}
/* node:coverage enable */
