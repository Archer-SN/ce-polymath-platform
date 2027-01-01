#!/usr/bin/env node
/**
 * Deterministic Curated Anki Deck List Generator & Sync Checker
 *
 * Reads all 18 curriculum/disciplines/*.yaml files in canonical portal order
 * and renders docs/anki-decks.md.
 *
 * Usage:
 *   node curriculum/scripts/generate-anki-decks.mjs          # write docs/anki-decks.md
 *   node curriculum/scripts/generate-anki-decks.mjs --check  # verify byte-for-byte sync
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");
const disciplinesDir = path.join(repoRoot, "curriculum/disciplines");
const outputPath = path.join(repoRoot, "docs/anki-decks.md");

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

const CANONICAL_DISCIPLINE_ORDER = [
  "computer-engineering",
  "distributed-systems",
  "ai-ml-systems",
  "ai-ml-research",
  "security-research",
  "infrastructure-internals",
  "mathematics",
  "physics",
  "quantum-computing",
  "quant-trading",
  "philosophy",
  "meta-learning",
  "communication-career",
  "electrical-electronics",
  "semiconductors-vlsi",
  "mechanical-engineering",
  "economics",
  "international-relations",
];

const SOURCE_LABELS = {
  ankiweb: "AnkiWeb",
  github: "GitHub",
  university: "University",
  reddit: "Reddit",
  hn: "HN",
  community: "Community",
};

const ACCESS_LABELS = {
  free: "Free",
  open: "Open License",
};

function escapeCell(raw) {
  if (raw === undefined || raw === null) return "—";
  return String(raw).replace(/\r?\n+/g, " ").replace(/\s+/g, " ").trim().replace(/\|/g, "\\|");
}

function loadDisciplines() {
  if (!fs.existsSync(disciplinesDir)) {
    console.error(`ERROR: Missing directory ${disciplinesDir}`);
    process.exit(1);
  }

  const files = fs
    .readdirSync(disciplinesDir)
    .filter((f) => f.endsWith(".yaml") || f.endsWith(".yml"))
    .sort();

  const byId = new Map();
  for (const file of files) {
    const doc = yaml.load(fs.readFileSync(path.join(disciplinesDir, file), "utf8"));
    if (!doc || typeof doc !== "object" || !doc.id) {
      console.error(`ERROR: Invalid discipline YAML in ${file}`);
      process.exit(1);
    }
    byId.set(doc.id, doc);
  }

  const ordered = [];
  for (const id of CANONICAL_DISCIPLINE_ORDER) {
    if (!byId.has(id)) {
      console.error(`ERROR: Missing canonical discipline "${id}" in ${disciplinesDir}`);
      process.exit(1);
    }
    ordered.push(byId.get(id));
  }

  for (const [id, doc] of byId.entries()) {
    if (!CANONICAL_DISCIPLINE_ORDER.includes(id)) {
      ordered.push(doc);
    }
  }

  return ordered;
}

function computeStats(discipline) {
  const modules = (discipline.stages ?? []).flatMap((s) => s.modules ?? []);
  let availableModules = 0;
  let gapModules = 0;
  let deckLinks = 0;

  for (const mod of modules) {
    if (!mod.anki_decks || !mod.anki_decks.status) {
      console.error(`ERROR: Module "${mod.id}" in "${discipline.id}" is missing anki_decks.`);
      process.exit(1);
    }
    if (mod.anki_decks.status === "available") {
      availableModules++;
      deckLinks += (mod.anki_decks.decks ?? []).length;
    } else {
      gapModules++;
    }
  }

  return {
    totalModules: modules.length,
    availableModules,
    gapModules,
    deckLinks,
  };
}

function renderMarkdown(disciplines) {
  const lines = [];

  let grandTotalModules = 0;
  let grandAvailableModules = 0;
  let grandGapModules = 0;
  let grandDeckLinks = 0;

  const statsByDiscipline = new Map();
  for (const disc of disciplines) {
    const st = computeStats(disc);
    statsByDiscipline.set(disc.id, st);
    grandTotalModules += st.totalModules;
    grandAvailableModules += st.availableModules;
    grandGapModules += st.gapModules;
    grandDeckLinks += st.deckLinks;
  }

  if (disciplines.length !== 18 || grandTotalModules !== 135) {
    console.error(
      `ERROR: Expected 18 disciplines and 135 modules, found ${disciplines.length} disciplines and ${grandTotalModules} modules.`
    );
    process.exit(1);
  }

  lines.push("# Curated Community-Approved Anki Decks");
  lines.push("");
  lines.push(
    "This catalog maps every discipline and module in the **CE Polymath Platform** (**18 disciplines**, **135 modules**) to free, community-approved Anki decks—or records an explicit, evidence-backed gap where no qualifying deck exists."
  );
  lines.push("");
  lines.push("> **Generated artifact**: Synchronized deterministically from `curriculum/disciplines/*.yaml` via `node curriculum/scripts/generate-anki-decks.mjs`. Verify sync with `node curriculum/scripts/generate-anki-decks.mjs --check`.");
  lines.push("");
  lines.push("## Curation Methodology & Gap Policy");
  lines.push("");
  lines.push(
    "1. **Free & Open Access Only**: Every listed deck is freely downloadable without paywalls, paid AnkiHub subscriptions, or login-walled monetization (`free` = free access without explicit open license; `open` = explicit MIT/CC/GPL/Apache license). Piracy mirrors are strictly excluded."
  );
  lines.push(
    "2. **Live Verification & Community Approval**: Every URL was verified live, and every entry records concrete community-approval evidence—AnkiWeb net-positive ratings (`thumbs_up >= 3` and `thumbs_up > thumbs_down`), GitHub repository stars (`>= 10`), university course endorsements, or cited Reddit/HN recommendations."
  );
  lines.push(
    "3. **Strict Anti-Substitution Gap Policy**: Unvetted personal dumps (0 ratings / `< 3` thumbs-up / `< 10` GitHub stars) and off-topic decks are never substituted to inflate coverage. Modules lacking a qualifying deck are explicitly marked `Gap` with a factual `gap_reason` documenting what was searched."
  );
  lines.push("");
  lines.push("## Coverage Summary");
  lines.push("");
  lines.push(
    "| Discipline | ID | Tier | Modules | Modules with Verified Decks | Explicit Gaps | Verified Deck Links |"
  );
  lines.push("| --- | --- | --- | ---: | ---: | ---: | ---: |");

  for (const disc of disciplines) {
    const st = statsByDiscipline.get(disc.id);
    const anchor = disc.id;
    lines.push(
      `| [${escapeCell(disc.title)}](#${anchor}) | \`${escapeCell(disc.id)}\` | ${escapeCell(disc.status)} | ${st.totalModules} | ${st.availableModules} | ${st.gapModules} | ${st.deckLinks} |`
    );
  }

  lines.push(
    `| **Total** | **18 disciplines** | **16 flagship, 2 seeded** | **${grandTotalModules}** | **${grandAvailableModules}** | **${grandGapModules}** | **${grandDeckLinks}** |`
  );
  lines.push("");

  for (const disc of disciplines) {
    const st = statsByDiscipline.get(disc.id);
    lines.push(`## ${escapeCell(disc.title)}`);
    lines.push("");
    lines.push(
      `<a id="${disc.id}"></a>**Discipline ID**: \`${disc.id}\` · **Category**: ${disc.category} · **Tier**: ${disc.status} · **Coverage**: ${st.availableModules}/${st.totalModules} modules with verified decks (${st.gapModules} explicit gaps, ${st.deckLinks} verified deck links)`
    );
    lines.push("");
    lines.push(
      "| Stage | Module | Status | Deck & Source URL | Source / Access | Community-Approval Evidence / Gap Reason | Study Notes |"
    );
    lines.push("| --- | --- | --- | --- | --- | --- | --- |");

    for (const stage of disc.stages ?? []) {
      const stageLabel = `Stage ${stage.number}`;
      for (const mod of stage.modules ?? []) {
        const modLabel = `**${escapeCell(mod.code)}** — ${escapeCell(mod.title)} (\`${escapeCell(mod.id)}\`)`;
        const anki = mod.anki_decks;

        if (anki.status === "available") {
          anki.decks.forEach((deck, idx) => {
            const deckLink = `[${escapeCell(deck.title)}](${deck.url})`;
            const sourceLabel = SOURCE_LABELS[deck.source] ?? deck.source;
            const accessLabel = ACCESS_LABELS[deck.access] ?? deck.access;
            const countSuffix = deck.card_count ? ` · ${deck.card_count} cards` : "";
            const sourceAccess = `${sourceLabel} (${accessLabel}, \`${deck.access}\`${countSuffix})`;

            let evidenceText = escapeCell(deck.evidence);
            if (deck.evidence_url) {
              evidenceText += ` ([source thread](${deck.evidence_url}))`;
            }

            const noteText = deck.note ? escapeCell(deck.note) : "—";
            const rowStage = idx === 0 ? stageLabel : `${stageLabel} (cont.)`;
            const rowMod = idx === 0 ? modLabel : `↳ ${modLabel}`;

            lines.push(
              `| ${rowStage} | ${rowMod} | Available | ${deckLink} | ${sourceAccess} | ${evidenceText} | ${noteText} |`
            );
          });
        } else {
          lines.push(
            `| ${stageLabel} | ${modLabel} | Gap | — | — | ${escapeCell(anki.gap_reason)} | — |`
          );
        }
      }
    }

    lines.push("");
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

const args = process.argv.slice(2);
const checkOnly = args.includes("--check");
if (args.some((a) => a !== "--check")) {
  console.error("ERROR: Usage: node curriculum/scripts/generate-anki-decks.mjs [--check]");
  process.exit(1);
}

const disciplines = loadDisciplines();
const rendered = renderMarkdown(disciplines);

if (checkOnly) {
  if (!fs.existsSync(outputPath)) {
    console.error(`ERROR: ${outputPath} does not exist. Run generate-anki-decks.mjs first.`);
    process.exit(1);
  }
  const existing = fs.readFileSync(outputPath, "utf8");
  if (existing !== rendered) {
    console.error(
      "ERROR: docs/anki-decks.md is out of sync with curriculum/disciplines/*.yaml. Run `node curriculum/scripts/generate-anki-decks.mjs`."
    );
    process.exit(1);
  }
  console.log("✓ docs/anki-decks.md is in sync (18 disciplines, 135 modules).");
} else {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, rendered, "utf8");
  console.log(`✓ Generated ${outputPath} (18 disciplines, 135 modules).`);
}
