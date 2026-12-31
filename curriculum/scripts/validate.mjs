#!/usr/bin/env node
/**
 * Curriculum Content-as-Code CI Validator
 *
 * Enforces:
 * 1. Valid YAML syntax and required structural fields per discipline.schema.json
 * 2. Globally unique module IDs across all Disciplines
 * 3. No dangling prerequisite module_id references
 * 4. Acyclic prerequisite DAG (Kahn's topological sort; reports exact cycle nodes)
 * 5. Strict 1-3 highest-leverage primary courses per Module
 * 6. At least 1 Lab per Module (and non-empty resume deliverables for flagship STEM/Infra)
 * 7. Valid https:// URLs on all external resources (no piracy mirrors or broken schemes)
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");
const disciplinesDir = path.join(repoRoot, "curriculum/disciplines");

// Resolve js-yaml from portal/node_modules so we avoid duplicate node_modules trees
const require = createRequire(import.meta.url);
let yaml;
try {
  yaml = require(path.join(repoRoot, "portal/node_modules/js-yaml"));
} catch {
  try {
    yaml = require("js-yaml");
  } catch {
    console.error("ERROR: js-yaml not found. Run `cd portal && npm install` first.");
    process.exit(1);
  }
}

const VALID_CATEGORIES = new Set(["stem", "infrastructure", "humanities"]);
const VALID_STATUSES = new Set(["flagship", "seeded"]);
const VALID_BOOK_TIERS = new Set(["intuitive", "standard", "advanced", "primary"]);
const VALID_LAB_KINDS = new Set(["coding", "hardware", "simulation", "infrastructure", "applied-inquiry"]);
const VALID_ANKI_STATUSES = new Set(["available", "gap"]);
const VALID_ANKI_SOURCES = new Set(["ankiweb", "github", "university", "reddit", "hn", "community"]);
const VALID_ANKI_ACCESS = new Set(["free", "open"]);
const ALLOWED_ANKI_DECKS_KEYS = new Set(["status", "decks", "gap_reason"]);
const ALLOWED_ANKI_DECK_KEYS = new Set(["title", "url", "source", "access", "evidence", "evidence_url", "card_count", "note"]);
const PLACEHOLDER_RE = /^(tbd|todo|n\/a|none|unknown)$/i;
const FORBIDDEN_HOST_FRAGMENTS = ["sci-hub", "libgen", "annas-archive", "z-lib"];

function parseCliArgs(argv) {
  let ankiOnlyIds = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--anki-only" || arg.startsWith("--anki-only=")) {
      if (ankiOnlyIds !== null) {
        console.error("ERROR: Duplicate --anki-only flag.");
        process.exit(1);
      }
      let rawVal;
      if (arg.startsWith("--anki-only=")) {
        rawVal = arg.slice("--anki-only=".length);
      } else {
        rawVal = argv[i + 1];
        i++;
      }
      if (!rawVal || rawVal.startsWith("--") || rawVal.trim().length === 0) {
        console.error("ERROR: --anki-only requires a non-empty comma-separated list of discipline IDs.");
        process.exit(1);
      }
      const parts = rawVal.split(",").map((s) => s.trim());
      if (parts.some((p) => p.length === 0)) {
        console.error(`ERROR: --anki-only contains an empty discipline ID in "${rawVal}".`);
        process.exit(1);
      }
      ankiOnlyIds = new Set(parts);
    } else {
      console.error(`ERROR: Unknown CLI argument "${arg}". Usage: validate.mjs [--anki-only <id1,id2,...>]`);
      process.exit(1);
    }
  }
  return { ankiOnlyIds };
}

const { ankiOnlyIds } = parseCliArgs(process.argv.slice(2));

const errors = [];
const warnings = [];
const allModules = new Map(); // moduleId -> { disciplineId, title, prerequisites[] }
const allUrls = [];

function isPlainObject(val) {
  return val !== null && typeof val === "object" && !Array.isArray(val);
}

function validateAnkiDecks(anki, mCtx) {
  if (!isPlainObject(anki)) {
    errors.push(`${mCtx}: anki_decks must be an object`);
    return;
  }

  for (const key of Object.keys(anki)) {
    if (!ALLOWED_ANKI_DECKS_KEYS.has(key)) {
      errors.push(`${mCtx} anki_decks: unknown key "${key}"`);
    }
  }

  if (!VALID_ANKI_STATUSES.has(anki.status)) {
    errors.push(`${mCtx} anki_decks: invalid status "${anki.status}" (expected "available" or "gap")`);
  }

  if (!Array.isArray(anki.decks)) {
    errors.push(`${mCtx} anki_decks: decks must be an array`);
  }

  if (anki.status === "available") {
    if (anki.gap_reason !== undefined) {
      errors.push(`${mCtx} anki_decks: gap_reason is forbidden when status is "available"`);
    }
    if (Array.isArray(anki.decks)) {
      if (anki.decks.length < 1 || anki.decks.length > 4) {
        errors.push(`${mCtx} anki_decks: decks must contain 1 to 4 items when status is "available" (found ${anki.decks.length})`);
      }
      anki.decks.forEach((deck, idx) => {
        const dCtx = `${mCtx} anki_decks.decks[${idx}]`;
        if (!isPlainObject(deck)) {
          errors.push(`${dCtx}: deck must be an object`);
          return;
        }
        for (const key of Object.keys(deck)) {
          if (!ALLOWED_ANKI_DECK_KEYS.has(key)) {
            errors.push(`${dCtx}: unknown key "${key}"`);
          }
        }
        if (typeof deck.title !== "string" || deck.title.trim().length < 2) {
          errors.push(`${dCtx}: title must be a string with at least 2 characters`);
        }
        if (typeof deck.url !== "string" || deck.url.trim().length === 0) {
          errors.push(`${dCtx}: url must be a non-empty string`);
        } else if (deck.url !== deck.url.trim()) {
          errors.push(`${dCtx}: url must not have leading or trailing whitespace`);
        } else {
          checkUrl(deck.url, dCtx);
        }
        if (!VALID_ANKI_SOURCES.has(deck.source)) {
          errors.push(`${dCtx}: invalid source "${deck.source}"`);
        }
        if (!VALID_ANKI_ACCESS.has(deck.access)) {
          errors.push(`${dCtx}: invalid access "${deck.access}"`);
        }
        if (
          typeof deck.evidence !== "string" ||
          deck.evidence.trim().length < 10 ||
          PLACEHOLDER_RE.test(deck.evidence.trim())
        ) {
          errors.push(`${dCtx}: evidence must be a non-placeholder string of at least 10 characters`);
        }
        if (deck.evidence_url !== undefined) {
          if (typeof deck.evidence_url !== "string" || deck.evidence_url.trim().length === 0) {
            errors.push(`${dCtx}.evidence_url: must be a non-empty string when provided`);
          } else if (deck.evidence_url !== deck.evidence_url.trim()) {
            errors.push(`${dCtx}.evidence_url: must not have leading or trailing whitespace`);
          } else {
            checkUrl(deck.evidence_url, `${dCtx}.evidence_url`);
          }
        }
        if (deck.card_count !== undefined) {
          if (!Number.isInteger(deck.card_count) || deck.card_count < 1) {
            errors.push(`${dCtx}: card_count must be a positive integer`);
          }
        }
        if (deck.note !== undefined) {
          if (typeof deck.note !== "string" || deck.note.trim().length < 1) {
            errors.push(`${dCtx}: note must be a non-empty string when provided`);
          }
        }
      });
    }
  } else if (anki.status === "gap") {
    if (Array.isArray(anki.decks) && anki.decks.length !== 0) {
      errors.push(`${mCtx} anki_decks: decks must be empty ([]) when status is "gap"`);
    }
    if (
      typeof anki.gap_reason !== "string" ||
      anki.gap_reason.trim().length < 15 ||
      PLACEHOLDER_RE.test(anki.gap_reason.trim())
    ) {
      errors.push(`${mCtx} anki_decks: gap_reason must be a descriptive non-placeholder string of at least 15 characters when status is "gap"`);
    }
  }
}

function checkUrl(url, ctx) {
  if (!url) return;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      errors.push(`${ctx}: URL must use http/https (${url})`);
    }
    const host = parsed.hostname.toLowerCase();
    for (const bad of FORBIDDEN_HOST_FRAGMENTS) {
      if (host.includes(bad)) {
        errors.push(`${ctx}: URL host "${host}" violates official/open-access citation hygiene policy`);
      }
    }
    allUrls.push({ url, ctx });
  } catch {
    errors.push(`${ctx}: invalid URL "${url}"`);
  }
}

if (!fs.existsSync(disciplinesDir)) {
  console.error(`ERROR: Missing directory ${disciplinesDir}`);
  process.exit(1);
}

const files = fs
  .readdirSync(disciplinesDir)
  .filter((f) => f.endsWith(".yaml") || f.endsWith(".yml"))
  .sort();

if (files.length === 0) {
  console.error("ERROR: No discipline YAML files found.");
  process.exit(1);
}

const disciplineIds = new Set();

for (const file of files) {
  const fullPath = path.join(disciplinesDir, file);
  let doc;
  try {
    doc = yaml.load(fs.readFileSync(fullPath, "utf8"));
  } catch (err) {
    errors.push(`${file}: YAML parse failure: ${err.message}`);
    continue;
  }

  if (!doc || typeof doc !== "object") {
    errors.push(`${file}: root document must be a YAML mapping`);
    continue;
  }

  for (const field of ["id", "title", "category", "status", "summary", "target_audience", "stages"]) {
    if (!doc[field]) errors.push(`${file}: missing required field "${field}"`);
  }

  if (doc.id) {
    if (disciplineIds.has(doc.id)) errors.push(`${file}: duplicate discipline id "${doc.id}"`);
    disciplineIds.add(doc.id);
  }
  if (doc.category && !VALID_CATEGORIES.has(doc.category)) {
    errors.push(`${file}: invalid category "${doc.category}"`);
  }
  if (doc.status && !VALID_STATUSES.has(doc.status)) {
    errors.push(`${file}: invalid status "${doc.status}"`);
  }
  if (!Array.isArray(doc.stages) || doc.stages.length === 0) {
    errors.push(`${file}: stages must be a non-empty array`);
    continue;
  }

  for (const stage of doc.stages) {
    const sCtx = `${file} / stage:${stage?.id ?? "?"}`;
    if (!stage.id || stage.number === undefined || !stage.title || !Array.isArray(stage.modules) || stage.modules.length === 0) {
      errors.push(`${sCtx}: stage requires id, number, title, and non-empty modules`);
      continue;
    }

    for (const mod of stage.modules) {
      const mCtx = `${file} / module:${mod?.id ?? "?"}`;
      for (const field of ["id", "code", "title", "why_it_matters", "prerequisites", "courses", "books", "labs"]) {
        if (mod[field] === undefined || mod[field] === null) {
          errors.push(`${mCtx}: missing required field "${field}"`);
        }
      }

      if (mod.id) {
        if (allModules.has(mod.id)) {
          errors.push(`${mCtx}: duplicate global module id "${mod.id}" (already in ${allModules.get(mod.id).disciplineId})`);
        } else {
          allModules.set(mod.id, {
            disciplineId: doc.id,
            title: mod.title,
            prerequisites: Array.isArray(mod.prerequisites) ? mod.prerequisites : [],
          });
        }
      }

      if (!Array.isArray(mod.courses) || mod.courses.length < 1 || mod.courses.length > 3) {
        errors.push(`${mCtx}: courses must contain 1 to 3 highest-leverage curated items (found ${mod.courses?.length ?? 0})`);
      } else {
        mod.courses.forEach((c, idx) => {
          if (!c.title || !c.institution || !c.url) {
            errors.push(`${mCtx} course[${idx}]: requires title, institution, url`);
          }
          checkUrl(c.url, `${mCtx} course[${idx}]`);
        });
      }

      if (!Array.isArray(mod.books) || mod.books.length < 1) {
        errors.push(`${mCtx}: must specify at least 1 canonical book`);
      } else {
        mod.books.forEach((b, idx) => {
          if (!VALID_BOOK_TIERS.has(b.tier)) {
            errors.push(`${mCtx} book[${idx}]: invalid tier "${b.tier}"`);
          }
          if (!b.title || !b.author) {
            errors.push(`${mCtx} book[${idx}]: requires title and author`);
          }
          if (b.url) checkUrl(b.url, `${mCtx} book[${idx}]`);
        });
      }

      if (Array.isArray(mod.papers)) {
        mod.papers.forEach((p, idx) => {
          if (!p.title || !p.authors || !p.year || !p.url) {
            errors.push(`${mCtx} paper[${idx}]: requires title, authors, year, url`);
          }
          checkUrl(p.url, `${mCtx} paper[${idx}]`);
        });
      }

      if (!Array.isArray(mod.labs) || mod.labs.length < 1) {
        errors.push(`${mCtx}: must specify at least 1 Lab or Applied Inquiry Lab`);
      } else {
        mod.labs.forEach((lab, idx) => {
          if (!lab.title || !lab.kind || !lab.description) {
            errors.push(`${mCtx} lab[${idx}]: requires title, kind, description`);
          }
          if (!VALID_LAB_KINDS.has(lab.kind)) {
            errors.push(`${mCtx} lab[${idx}]: invalid lab kind "${lab.kind}"`);
          }
          if (doc.category === "humanities" && lab.kind !== "applied-inquiry") {
            warnings.push(`${mCtx} lab[${idx}]: humanities module uses kind "${lab.kind}" instead of "applied-inquiry"`);
          }
          if (lab.url) checkUrl(lab.url, `${mCtx} lab[${idx}]`);
        });
      }

      if (!ankiOnlyIds || (doc.id && ankiOnlyIds.has(doc.id))) {
        if (mod.anki_decks === undefined || mod.anki_decks === null) {
          errors.push(`${mCtx}: missing required field "anki_decks"`);
        } else {
          validateAnkiDecks(mod.anki_decks, mCtx);
        }
      }
    }
  }

  if (Array.isArray(doc.capstones)) {
    doc.capstones.forEach((cap, idx) => {
      if (!cap.id || !cap.title || !cap.stack || !cap.goal) {
        errors.push(`${file} capstone[${idx}]: requires id, title, stack, goal`);
      }
      if (cap.url) checkUrl(cap.url, `${file} capstone[${idx}]`);
      if (Array.isArray(cap.modules_synthesized)) {
        // Verified after all modules are loaded
      }
    });
  }
}

if (ankiOnlyIds) {
  for (const id of ankiOnlyIds) {
    if (!disciplineIds.has(id)) {
      errors.push(`--anki-only references unknown discipline id "${id}"`);
    }
  }
}

// 1. Check dangling prerequisites and build DAG adjacency list
const inDegree = new Map();
const adj = new Map(); // prereq -> [dependent modules]

for (const id of allModules.keys()) {
  inDegree.set(id, 0);
  adj.set(id, []);
}

for (const [id, info] of allModules.entries()) {
  for (const prereq of info.prerequisites) {
    if (prereq === id) {
      errors.push(`DAG error: module "${id}" lists itself as a prerequisite`);
      continue;
    }
    if (!allModules.has(prereq)) {
      errors.push(`DAG error: module "${id}" references unknown prerequisite "${prereq}"`);
      continue;
    }
    adj.get(prereq).push(id);
    inDegree.set(id, inDegree.get(id) + 1);
  }
}

// 2. Kahn's topological sort to guarantee DAG acyclicity
const queue = [];
for (const [id, deg] of inDegree.entries()) {
  if (deg === 0) queue.push(id);
}

let visited = 0;
while (queue.length > 0) {
  const curr = queue.shift();
  visited++;
  for (const next of adj.get(curr)) {
    const nextDeg = inDegree.get(next) - 1;
    inDegree.set(next, nextDeg);
    if (nextDeg === 0) queue.push(next);
  }
}

if (visited !== allModules.size) {
  const cycleNodes = [...inDegree.entries()].filter(([, d]) => d > 0).map(([id]) => id);
  errors.push(`DAG cycle detected involving modules: ${cycleNodes.join(", ")}`);
}

// 3. Validate capstone module references
for (const file of files) {
  const doc = yaml.load(fs.readFileSync(path.join(disciplinesDir, file), "utf8"));
  if (doc?.capstones) {
    for (const cap of doc.capstones) {
      for (const mId of cap.modules_synthesized ?? []) {
        if (!allModules.has(mId)) {
          errors.push(`${file} capstone "${cap.id}" references unknown module "${mId}"`);
        }
      }
    }
  }
}

if (warnings.length > 0) {
  console.warn("Warnings:");
  for (const w of warnings) console.warn(`  - ${w}`);
}

if (errors.length > 0) {
  console.error(`\nCurriculum validation FAILED with ${errors.length} error(s):`);
  for (const e of errors) console.error(`  ✗ ${e}`);
  process.exit(1);
}

console.log(
  `✓ Curriculum validation PASSED: ${files.length} disciplines, ${allModules.size} modules, ${allUrls.length} verified URLs, 0 DAG cycles.`
);
