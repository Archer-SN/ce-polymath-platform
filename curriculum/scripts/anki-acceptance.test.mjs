#!/usr/bin/env node
/**
 * Black-box Acceptance & Regression Test Suite for Community-Approved Anki Deck Integration.
 *
 * Run:
 *   node --test curriculum/scripts/anki-acceptance.test.mjs
 *   REQUIRE_PORTAL_DIST=1 node --test curriculum/scripts/anki-acceptance.test.mjs
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");
const SCHEMA_PATH = path.join(REPO_ROOT, "curriculum/schema/discipline.schema.json");
const VALIDATOR_PATH = path.join(REPO_ROOT, "curriculum/scripts/validate.mjs");
const GENERATOR_PATH = path.join(REPO_ROOT, "curriculum/scripts/generate-anki-decks.mjs");
const DISCIPLINES_DIR = path.join(REPO_ROOT, "curriculum/disciplines");
const CURATED_DOC_PATH = path.join(REPO_ROOT, "docs/anki-decks.md");
const PORTAL_NODE_MODULES = path.join(REPO_ROOT, "portal/node_modules");
const PORTAL_DIST_DIR = path.join(REPO_ROOT, "portal/dist");

const require = createRequire(import.meta.url);
const yaml = require(path.join(PORTAL_NODE_MODULES, "js-yaml"));

const EXPECTED_DISCIPLINES = new Map([
  ["ai-ml-research", 8],
  ["ai-ml-systems", 7],
  ["communication-career", 8],
  ["computer-engineering", 8],
  ["distributed-systems", 7],
  ["economics", 6],
  ["electrical-electronics", 7],
  ["infrastructure-internals", 7],
  ["international-relations", 4],
  ["mathematics", 8],
  ["mechanical-engineering", 7],
  ["meta-learning", 6],
  ["philosophy", 9],
  ["physics", 15],
  ["quant-trading", 7],
  ["quantum-computing", 7],
  ["security-research", 7],
  ["semiconductors-vlsi", 7],
]);

const VALID_ANKI_SOURCES = new Set([
  "ankiweb",
  "github",
  "university",
  "reddit",
  "hn",
  "community",
]);
const VALID_ANKI_ACCESS = new Set(["free", "open"]);
const VALID_ANKI_STATUSES = new Set(["available", "gap"]);
const ALLOWED_ANKI_DECKS_KEYS = new Set(["status", "decks", "gap_reason"]);
const ALLOWED_DECK_KEYS = new Set([
  "title",
  "url",
  "source",
  "access",
  "evidence",
  "evidence_url",
  "card_count",
  "note",
]);
const PLACEHOLDER_RE = /^(tbd|todo|n\/a|none|unknown)$/i;
const FORBIDDEN_HOST_FRAGMENTS = ["sci-hub", "libgen", "annas-archive", "z-lib"];

function isPlainObject(val) {
  return val !== null && typeof val === "object" && !Array.isArray(val);
}

function isValidHttpUrl(raw) {
  if (typeof raw !== "string" || raw.trim().length === 0) return false;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return !FORBIDDEN_HOST_FRAGMENTS.some((frag) => host.includes(frag));
  } catch {
    return false;
  }
}

function decodeHtmlEntities(str) {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&#38;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'");
}

function normalizeText(str) {
  return decodeHtmlEntities(str).replace(/\s+/g, " ").trim();
}

function makeValidDeck(overrides = {}) {
  return {
    title: "Verified Test Anki Deck",
    url: "https://ankiweb.net/shared/info/123456789",
    source: "ankiweb",
    access: "free",
    evidence: "AnkiWeb: 42 thumbs up, 1 thumbs down; widely recommended in study guide",
    ...overrides,
  };
}

function makeValidGap(overrides = {}) {
  return {
    status: "gap",
    decks: [],
    gap_reason: "Searched AnkiWeb, GitHub, and Reddit; no community-approved deck found.",
    ...overrides,
  };
}

/**
 * Create an isolated temporary copy of the validator + discipline YAMLs in os.tmpdir(),
 * optionally normalize missing baseline anki_decks fields on unmodified files so each
 * negative test isolates a single contract violation, run validate.mjs, and clean up.
 */
function runIsolatedValidator({ mutateTarget, ensureBaselineAnki = true, args = [] }) {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "anki-acceptance-"));
  try {
    const tmpScriptsDir = path.join(tmpRoot, "curriculum/scripts");
    const tmpDisciplinesDir = path.join(tmpRoot, "curriculum/disciplines");
    const tmpPortalDir = path.join(tmpRoot, "portal");

    fs.mkdirSync(tmpScriptsDir, { recursive: true });
    fs.mkdirSync(tmpDisciplinesDir, { recursive: true });
    fs.mkdirSync(tmpPortalDir, { recursive: true });

    const tmpValidator = path.join(tmpScriptsDir, "validate.mjs");
    fs.copyFileSync(VALIDATOR_PATH, tmpValidator);
    fs.symlinkSync(PORTAL_NODE_MODULES, path.join(tmpPortalDir, "node_modules"), "dir");

    const yamlFiles = fs
      .readdirSync(DISCIPLINES_DIR)
      .filter((f) => f.endsWith(".yaml") || f.endsWith(".yml"))
      .sort();

    for (const file of yamlFiles) {
      const src = path.join(DISCIPLINES_DIR, file);
      const dst = path.join(tmpDisciplinesDir, file);
      if (ensureBaselineAnki) {
        const doc = yaml.load(fs.readFileSync(src, "utf8"));
        let modified = false;
        for (const stage of doc?.stages ?? []) {
          for (const mod of stage?.modules ?? []) {
            if (mod && mod.anki_decks === undefined) {
              mod.anki_decks = makeValidGap();
              modified = true;
            }
          }
        }
        if (modified) {
          fs.writeFileSync(dst, yaml.dump(doc, { lineWidth: 120 }), "utf8");
        } else {
          fs.copyFileSync(src, dst);
        }
      } else {
        fs.copyFileSync(src, dst);
      }
    }

    if (mutateTarget) {
      mutateTarget(tmpDisciplinesDir);
    }

    return spawnSync(process.execPath, [tmpValidator, ...args], {
      cwd: tmpRoot,
      encoding: "utf8",
      env: { ...process.env },
    });
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

function mutateFirstModule(tmpDisciplinesDir, fileName, mutator) {
  const targetPath = path.join(tmpDisciplinesDir, fileName);
  const doc = yaml.load(fs.readFileSync(targetPath, "utf8"));
  const mod = doc.stages[0].modules[0];
  mutator(mod, doc);
  fs.writeFileSync(targetPath, yaml.dump(doc, { lineWidth: 120 }), "utf8");
  return mod.id;
}

describe("1. Schema & Validator Contract", () => {
  it("discipline.schema.json is valid JSON with strict additionalProperties and anki_decks oneOf contract", () => {
    const raw = fs.readFileSync(SCHEMA_PATH, "utf8");
    const schema = JSON.parse(raw);

    assert.equal(schema.additionalProperties, false, "Root discipline schema must forbid additionalProperties");

    const stageSchema = schema.properties?.stages?.items;
    assert.ok(stageSchema, "stages.items schema must exist");
    assert.equal(stageSchema.additionalProperties, false, "Stage schema must forbid additionalProperties");

    const modSchema = stageSchema.properties?.modules?.items;
    assert.ok(modSchema, "modules.items schema must exist");
    assert.equal(modSchema.additionalProperties, false, "Module schema must forbid additionalProperties");
    assert.ok(
      Array.isArray(modSchema.required) && modSchema.required.includes("anki_decks"),
      "Module required array must include 'anki_decks'"
    );

    const ankiSchema = modSchema.properties?.anki_decks;
    assert.ok(ankiSchema, "Module properties.anki_decks must exist");
    assert.equal(ankiSchema.type, "object");
    assert.equal(ankiSchema.additionalProperties, false, "anki_decks must forbid additionalProperties");
    assert.deepEqual(ankiSchema.properties?.status?.enum, ["available", "gap"]);
    assert.equal(ankiSchema.properties?.decks?.items?.$ref, "#/$defs/ankiDeck");
    assert.ok(
      (ankiSchema.properties?.gap_reason?.minLength ?? 0) >= 15,
      "gap_reason must enforce minLength >= 15"
    );

    assert.ok(Array.isArray(ankiSchema.oneOf) && ankiSchema.oneOf.length === 2, "anki_decks must encode available vs gap oneOf");
    const availBranch = ankiSchema.oneOf.find((b) => b.properties?.status?.const === "available");
    const gapBranch = ankiSchema.oneOf.find((b) => b.properties?.status?.const === "gap");
    assert.ok(availBranch, "oneOf must include status === 'available' branch");
    assert.ok(gapBranch, "oneOf must include status === 'gap' branch");

    assert.ok(availBranch.required?.includes("status") && availBranch.required?.includes("decks"));
    assert.equal(availBranch.properties?.decks?.minItems, 1);
    assert.equal(availBranch.properties?.decks?.maxItems, 4);
    assert.deepEqual(availBranch.properties?.gap_reason, { not: {} });

    assert.ok(
      gapBranch.required?.includes("status") &&
        gapBranch.required?.includes("decks") &&
        gapBranch.required?.includes("gap_reason")
    );
    assert.equal(gapBranch.properties?.decks?.maxItems, 0);
    assert.ok((gapBranch.properties?.gap_reason?.minLength ?? 0) >= 15);

    const deckDef = schema.$defs?.ankiDeck;
    assert.ok(deckDef, "$defs.ankiDeck must exist");
    assert.equal(deckDef.additionalProperties, false, "$defs.ankiDeck must forbid additionalProperties");
    for (const reqField of ["title", "url", "source", "access", "evidence"]) {
      assert.ok(deckDef.required?.includes(reqField), `$defs.ankiDeck must require '${reqField}'`);
    }
    assert.deepEqual(deckDef.properties?.source?.enum, [
      "ankiweb",
      "github",
      "university",
      "reddit",
      "hn",
      "community",
    ]);
    assert.deepEqual(deckDef.properties?.access?.enum, ["free", "open"]);
    assert.equal(deckDef.properties?.url?.pattern, "^https?://");
    assert.equal(deckDef.properties?.evidence_url?.pattern, "^https?://");
    assert.ok((deckDef.properties?.evidence?.minLength ?? 0) >= 10);
  });

  const invalidFixtureCases = [
    {
      name: "missing anki_decks",
      mutate: (mod) => {
        delete mod.anki_decks;
      },
    },
    {
      name: "available with 0 decks",
      mutate: (mod) => {
        mod.anki_decks = { status: "available", decks: [] };
      },
    },
    {
      name: "available with >4 decks",
      mutate: (mod) => {
        mod.anki_decks = {
          status: "available",
          decks: [1, 2, 3, 4, 5].map((n) =>
            makeValidDeck({ title: `Deck ${n}`, url: `https://ankiweb.net/shared/info/${1000 + n}` })
          ),
        };
      },
    },
    {
      name: "available with gap_reason",
      mutate: (mod) => {
        mod.anki_decks = {
          status: "available",
          decks: [makeValidDeck()],
          gap_reason: "Should not be allowed when decks are available.",
        };
      },
    },
    {
      name: "gap with >0 decks",
      mutate: (mod) => {
        mod.anki_decks = {
          status: "gap",
          decks: [makeValidDeck()],
          gap_reason: "Valid length gap reason that conflicts with non-empty decks.",
        };
      },
    },
    {
      name: "gap with short gap_reason",
      mutate: (mod) => {
        mod.anki_decks = {
          status: "gap",
          decks: [],
          gap_reason: "Too short",
        };
      },
    },
    {
      name: "gap with placeholder gap_reason",
      mutate: (mod) => {
        mod.anki_decks = {
          status: "gap",
          decks: [],
          gap_reason: "TBD",
        };
      },
    },
    {
      name: "evidence_url empty string",
      mutate: (mod) => {
        mod.anki_decks = {
          status: "available",
          decks: [makeValidDeck({ evidence_url: "" })],
        };
      },
    },
    {
      name: "evidence_url null",
      mutate: (mod) => {
        mod.anki_decks = {
          status: "available",
          decks: [makeValidDeck({ evidence_url: null })],
        };
      },
    },
    {
      name: "placeholder evidence",
      mutate: (mod) => {
        mod.anki_decks = {
          status: "available",
          decks: [makeValidDeck({ evidence: "N/A" })],
        };
      },
    },
    {
      name: "piracy URL in deck.url",
      mutate: (mod) => {
        mod.anki_decks = {
          status: "available",
          decks: [makeValidDeck({ url: "https://libgen.is/anki/deck.apkg" })],
        };
      },
    },
    {
      name: "piracy URL in evidence_url",
      mutate: (mod) => {
        mod.anki_decks = {
          status: "available",
          decks: [makeValidDeck({ evidence_url: "https://sci-hub.se/10.1000/test" })],
        };
      },
    },
    {
      name: "unknown key on anki_decks",
      mutate: (mod) => {
        mod.anki_decks = {
          ...makeValidGap(),
          unexpected_field: true,
        };
      },
    },
    {
      name: "unknown key on deck",
      mutate: (mod) => {
        mod.anki_decks = {
          status: "available",
          decks: [makeValidDeck({ rating: 5 })],
        };
      },
    },
  ];

  for (const tc of invalidFixtureCases) {
    it(`validate.mjs rejects ${tc.name}`, () => {
      let targetModId = "";
      const res = runIsolatedValidator({
        mutateTarget: (tmpDisciplinesDir) => {
          targetModId = mutateFirstModule(tmpDisciplinesDir, "international-relations.yaml", tc.mutate);
        },
      });
      assert.notEqual(res.status, 0, `Expected validate.mjs to fail for: ${tc.name}`);
      const output = `${res.stdout}\n${res.stderr}`;
      assert.ok(
        output.includes(targetModId),
        `Expected error output to mention module '${targetModId}' for '${tc.name}', got:\n${output}`
      );
    });
  }

  it("validate.mjs rejects --anki-only with missing or unknown discipline IDs and accepts valid scoped IDs", () => {
    const missingArgRes = runIsolatedValidator({ args: ["--anki-only"] });
    assert.notEqual(missingArgRes.status, 0, "--anki-only without value must fail");

    const emptyArgRes = runIsolatedValidator({ args: ["--anki-only", ""] });
    assert.notEqual(emptyArgRes.status, 0, "--anki-only with empty string must fail");

    const unknownIdRes = runIsolatedValidator({ args: ["--anki-only", "nonexistent-discipline"] });
    assert.notEqual(unknownIdRes.status, 0, "--anki-only with unknown discipline ID must fail");

    const mixedIdRes = runIsolatedValidator({
      args: ["--anki-only", "international-relations,unknown-discipline"],
    });
    assert.notEqual(mixedIdRes.status, 0, "--anki-only with any unknown discipline ID must fail");

    // Scoped --anki-only should succeed for international-relations even when another file lacks anki_decks
    const scopedPassRes = runIsolatedValidator({
      ensureBaselineAnki: false,
      mutateTarget: (tmpDisciplinesDir) => {
        const irPath = path.join(tmpDisciplinesDir, "international-relations.yaml");
        const irDoc = yaml.load(fs.readFileSync(irPath, "utf8"));
        for (const stage of irDoc.stages) {
          for (const mod of stage.modules) {
            if (!mod.anki_decks) mod.anki_decks = makeValidGap();
          }
        }
        fs.writeFileSync(irPath, yaml.dump(irDoc, { lineWidth: 120 }), "utf8");

        const econPath = path.join(tmpDisciplinesDir, "economics.yaml");
        const econDoc = yaml.load(fs.readFileSync(econPath, "utf8"));
        delete econDoc.stages[0].modules[0].anki_decks;
        fs.writeFileSync(econPath, yaml.dump(econDoc, { lineWidth: 120 }), "utf8");
      },
      args: ["--anki-only", "international-relations"],
    });
    assert.equal(
      scopedPassRes.status,
      0,
      `Expected scoped --anki-only international-relations to pass, got:\n${scopedPassRes.stdout}\n${scopedPassRes.stderr}`
    );
  });
});

describe("2. 18 Disciplines / 135 Modules Coverage & Quality", () => {
  it("all 18 discipline YAML files exist, total 135 modules, and satisfy Anki deck quality invariants", () => {
    const files = fs
      .readdirSync(DISCIPLINES_DIR)
      .filter((f) => f.endsWith(".yaml") || f.endsWith(".yml"))
      .sort();

    assert.equal(files.length, 18, `Expected 18 discipline YAML files, found ${files.length}`);

    let totalModules = 0;
    const seenDisciplineIds = new Set();
    const seenModuleIds = new Set();

    for (const file of files) {
      const doc = yaml.load(fs.readFileSync(path.join(DISCIPLINES_DIR, file), "utf8"));
      assert.ok(isPlainObject(doc), `${file}: root must be an object`);
      assert.ok(
        EXPECTED_DISCIPLINES.has(doc.id),
        `${file}: unexpected discipline id '${doc.id}'`
      );
      seenDisciplineIds.add(doc.id);

      let discModCount = 0;
      for (const stage of doc.stages ?? []) {
        for (const mod of stage.modules ?? []) {
          discModCount++;
          totalModules++;
          assert.ok(mod.id, `${file}: module missing id`);
          assert.ok(!seenModuleIds.has(mod.id), `Duplicate module id '${mod.id}'`);
          seenModuleIds.add(mod.id);

          const mCtx = `${doc.id}/${mod.id}`;
          const anki = mod.anki_decks;
          assert.ok(isPlainObject(anki), `${mCtx}: missing or non-object anki_decks`);

          for (const key of Object.keys(anki)) {
            assert.ok(ALLOWED_ANKI_DECKS_KEYS.has(key), `${mCtx}: unknown anki_decks key '${key}'`);
          }
          assert.ok(
            VALID_ANKI_STATUSES.has(anki.status),
            `${mCtx}: invalid anki_decks.status '${anki.status}'`
          );
          assert.ok(Array.isArray(anki.decks), `${mCtx}: anki_decks.decks must be an array`);

          if (anki.status === "available") {
            assert.equal(
              anki.gap_reason,
              undefined,
              `${mCtx}: status 'available' must not define gap_reason`
            );
            assert.ok(
              anki.decks.length >= 1 && anki.decks.length <= 4,
              `${mCtx}: status 'available' must have 1-4 decks (got ${anki.decks.length})`
            );

            anki.decks.forEach((deck, idx) => {
              const dCtx = `${mCtx}.decks[${idx}]`;
              assert.ok(isPlainObject(deck), `${dCtx}: must be an object`);
              for (const key of Object.keys(deck)) {
                assert.ok(ALLOWED_DECK_KEYS.has(key), `${dCtx}: unknown deck key '${key}'`);
              }
              assert.ok(
                typeof deck.title === "string" && deck.title.trim().length >= 2,
                `${dCtx}: invalid title`
              );
              assert.ok(isValidHttpUrl(deck.url), `${dCtx}: invalid or forbidden url '${deck.url}'`);
              assert.ok(
                VALID_ANKI_SOURCES.has(deck.source),
                `${dCtx}: invalid source '${deck.source}'`
              );
              assert.ok(
                VALID_ANKI_ACCESS.has(deck.access),
                `${dCtx}: access must be 'free' or 'open', got '${deck.access}'`
              );
              assert.ok(
                typeof deck.evidence === "string" &&
                  deck.evidence.trim().length >= 10 &&
                  !PLACEHOLDER_RE.test(deck.evidence.trim()),
                `${dCtx}: evidence must be non-placeholder and >= 10 chars`
              );
              if (deck.evidence_url !== undefined) {
                assert.ok(
                  isValidHttpUrl(deck.evidence_url),
                  `${dCtx}: invalid evidence_url '${deck.evidence_url}'`
                );
              }
              if (deck.card_count !== undefined) {
                assert.ok(
                  Number.isInteger(deck.card_count) && deck.card_count >= 1,
                  `${dCtx}: card_count must be positive integer`
                );
              }
              if (deck.note !== undefined) {
                assert.ok(
                  typeof deck.note === "string" && deck.note.trim().length >= 1,
                  `${dCtx}: note must be a non-empty string`
                );
              }
            });
          } else {
            assert.equal(anki.decks.length, 0, `${mCtx}: status 'gap' must have empty decks array`);
            assert.ok(
              typeof anki.gap_reason === "string" &&
                anki.gap_reason.trim().length >= 15 &&
                !PLACEHOLDER_RE.test(anki.gap_reason.trim()),
              `${mCtx}: gap_reason must be non-placeholder and >= 15 chars`
            );
          }
        }
      }

      assert.equal(
        discModCount,
        EXPECTED_DISCIPLINES.get(doc.id),
        `${doc.id}: expected ${EXPECTED_DISCIPLINES.get(doc.id)} modules, found ${discModCount}`
      );
    }

    assert.equal(seenDisciplineIds.size, 18, "Must cover all 18 expected disciplines");
    assert.equal(totalModules, 135, `Expected 135 total modules across 18 disciplines, found ${totalModules}`);
  });

  it("node curriculum/scripts/validate.mjs exits 0 on the repository", () => {
    const res = spawnSync(process.execPath, [VALIDATOR_PATH], {
      cwd: REPO_ROOT,
      encoding: "utf8",
    });
    assert.equal(
      res.status,
      0,
      `validate.mjs failed (exit ${res.status}):\n${res.stdout}\n${res.stderr}`
    );
    assert.match(res.stdout, /18 disciplines,\s*135 modules/);
  });
});

describe("3. Curated List Synchronization (docs/anki-decks.md)", () => {
  it("docs/anki-decks.md exists and mentions all 18 disciplines and 135 module codes/titles", () => {
    assert.ok(fs.existsSync(CURATED_DOC_PATH), "docs/anki-decks.md must exist");
    const docText = fs.readFileSync(CURATED_DOC_PATH, "utf8");
    const normalizedDoc = normalizeText(docText);

    const files = fs
      .readdirSync(DISCIPLINES_DIR)
      .filter((f) => f.endsWith(".yaml") || f.endsWith(".yml"))
      .sort();

    let checkedModules = 0;
    for (const file of files) {
      const disc = yaml.load(fs.readFileSync(path.join(DISCIPLINES_DIR, file), "utf8"));
      assert.ok(
        normalizedDoc.includes(normalizeText(disc.title)) || docText.includes(disc.id),
        `docs/anki-decks.md must mention discipline '${disc.id}' / '${disc.title}'`
      );

      for (const stage of disc.stages ?? []) {
        for (const mod of stage.modules ?? []) {
          checkedModules++;
          assert.ok(
            docText.includes(mod.code),
            `docs/anki-decks.md missing module code '${mod.code}' (${mod.id})`
          );
          assert.ok(
            normalizedDoc.includes(normalizeText(mod.title)),
            `docs/anki-decks.md missing module title '${mod.title}' (${mod.id})`
          );
          if (mod.anki_decks?.status === "available") {
            for (const deck of mod.anki_decks.decks) {
              assert.ok(
                docText.includes(deck.url),
                `docs/anki-decks.md missing deck URL '${deck.url}' for ${mod.id}`
              );
            }
          }
        }
      }
    }

    assert.equal(checkedModules, 135, "Expected to verify 135 modules in docs/anki-decks.md");
  });

  it("node curriculum/scripts/generate-anki-decks.mjs --check exits 0", () => {
    assert.ok(
      fs.existsSync(GENERATOR_PATH),
      "curriculum/scripts/generate-anki-decks.mjs must exist"
    );
    const res = spawnSync(process.execPath, [GENERATOR_PATH, "--check"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
    });
    assert.equal(
      res.status,
      0,
      `generate-anki-decks.mjs --check failed (exit ${res.status}):\n${res.stdout}\n${res.stderr}`
    );
  });
});

describe("4. Portal Build Artifacts (portal/dist/)", () => {
  const requirePortalDist = process.env.REQUIRE_PORTAL_DIST === "1";

  it("portal/dist/api/urls.json and all 18 discipline HTML pages render Anki decks and gap statuses", (t) => {
    if (!fs.existsSync(PORTAL_DIST_DIR)) {
      if (requirePortalDist) {
        assert.fail("REQUIRE_PORTAL_DIST=1 is set, but portal/dist does not exist");
      }
      t.skip("portal/dist not built yet (set REQUIRE_PORTAL_DIST=1 to enforce)");
      return;
    }

    const urlsJsonPath = path.join(PORTAL_DIST_DIR, "api/urls.json");
    assert.ok(fs.existsSync(urlsJsonPath), "portal/dist/api/urls.json must exist");
    const urlsPayload = JSON.parse(fs.readFileSync(urlsJsonPath, "utf8"));
    assert.ok(Array.isArray(urlsPayload.urls), "urls.json must have a 'urls' array");
    assert.equal(urlsPayload.count, urlsPayload.urls.length, "urls.json count must match urls.length");

    const ankiEntries = urlsPayload.urls.filter((e) => e.kind === "anki");
    assert.ok(ankiEntries.length > 0, "urls.json must contain 'kind': 'anki' entries");

    const allCatalogByModAndUrl = new Map(
      urlsPayload.urls.map((e) => [`${e.module_id}::${e.url}`, e])
    );

    const files = fs
      .readdirSync(DISCIPLINES_DIR)
      .filter((f) => f.endsWith(".yaml") || f.endsWith(".yml"))
      .sort();

    const expectedAnkiKeys = new Set();

    for (const file of files) {
      const disc = yaml.load(fs.readFileSync(path.join(DISCIPLINES_DIR, file), "utf8"));
      const htmlPath = path.join(PORTAL_DIST_DIR, "disciplines", disc.id, "index.html");
      assert.ok(fs.existsSync(htmlPath), `Missing built discipline page: ${htmlPath}`);
      const html = fs.readFileSync(htmlPath, "utf8");

      const modules = disc.stages.flatMap((s) => s.modules);
      const availableModuleCount = modules.filter(
        (m) => m.anki_decks?.status === "available"
      ).length;
      assert.ok(
        html.includes(`${availableModuleCount}/${modules.length} modules with Anki`),
        `${disc.id}/index.html masthead must show '${availableModuleCount}/${modules.length} modules with Anki'`
      );

      for (const mod of modules) {
        const marker = `id="${mod.id}"`;
        const startIdx = html.indexOf(marker);
        assert.notEqual(startIdx, -1, `${disc.id}/index.html missing module article '${mod.id}'`);
        const endIdx = html.indexOf("</article>", startIdx);
        assert.notEqual(endIdx, -1, `${disc.id}/index.html malformed module article '${mod.id}'`);

        const modHtml = html.slice(startIdx, endIdx);
        const modDecoded = normalizeText(modHtml);

        assert.ok(
          modDecoded.includes("Spaced Repetition (Anki Decks)"),
          `${disc.id}/${mod.id}: missing 'Spaced Repetition (Anki Decks)' heading`
        );

        if (mod.anki_decks.status === "available") {
          for (const deck of mod.anki_decks.decks) {
            const key = `${mod.id}::${deck.url}`;
            expectedAnkiKeys.add(key);

            const catalogEntry = allCatalogByModAndUrl.get(key);
            assert.ok(catalogEntry, `urls.json missing deck URL for ${key}`);
            assert.equal(catalogEntry.discipline_id, disc.id);
            assert.equal(catalogEntry.module_code, mod.code);
            if (catalogEntry.kind === "anki") {
              assert.equal(catalogEntry.title, deck.title);
            }

            assert.ok(
              modDecoded.includes(deck.url),
              `${disc.id}/${mod.id}: rendered HTML missing deck URL '${deck.url}'`
            );
            assert.ok(
              modDecoded.includes(normalizeText(deck.title)),
              `${disc.id}/${mod.id}: rendered HTML missing deck title '${deck.title}'`
            );
          }
        } else {
          assert.ok(
            modDecoded.includes("No Verified Deck"),
            `${disc.id}/${mod.id}: gap module missing 'No Verified Deck' status badge`
          );
          assert.ok(
            modDecoded.includes(normalizeText(mod.anki_decks.gap_reason)),
            `${disc.id}/${mod.id}: gap module missing gap_reason text`
          );
        }
      }
    }

    for (const entry of ankiEntries) {
      const key = `${entry.module_id}::${entry.url}`;
      assert.ok(
        expectedAnkiKeys.has(key),
        `urls.json has unexpected kind='anki' entry '${key}' not present in YAML`
      );
    }
  });
});
