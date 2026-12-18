import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";

export interface CourseResource {
  title: string;
  institution: string;
  instructor?: string;
  url: string;
  note?: string;
}

export interface BookResource {
  tier: "intuitive" | "standard" | "advanced" | "primary";
  title: string;
  author: string;
  edition_or_year?: string;
  url?: string;
  note?: string;
}

export interface PaperResource {
  title: string;
  authors: string;
  year: number;
  venue?: string;
  url: string;
  note?: string;
}

export interface LabResource {
  title: string;
  kind: "coding" | "hardware" | "simulation" | "infrastructure" | "applied-inquiry";
  stack?: string;
  description: string;
  deliverable?: string;
  url?: string;
}

export interface CurriculumModule {
  id: string;
  code: string;
  title: string;
  why_it_matters: string;
  prerequisites: string[];
  math_or_conceptual_prereqs?: string;
  courses: CourseResource[];
  books: BookResource[];
  papers?: PaperResource[];
  labs: LabResource[];
  competing_schools?: string[];
  cross_domain_bridge?: string;
}

export interface CurriculumStage {
  id: string;
  number: number;
  title: string;
  summary: string;
  modules: CurriculumModule[];
}

export interface Capstone {
  id: string;
  title: string;
  stack: string;
  goal: string;
  resume_signal?: string;
  modules_synthesized: string[];
  url?: string;
}

export interface CareerBridge {
  specialty: string;
  key_prerequisites: string;
  target_orgs: string[];
  entry_pathways?: string;
}

export interface Discipline {
  id: string;
  title: string;
  subtitle?: string;
  category: "stem" | "infrastructure" | "humanities";
  status: "flagship" | "seeded";
  accent?: string;
  summary: string;
  target_audience: string;
  stages: CurriculumStage[];
  capstones?: Capstone[];
  career_bridges?: CareerBridge[];
}

export interface CatalogUrlEntry {
  url: string;
  discipline_id: string;
  module_id: string;
  module_code: string;
  kind: "course" | "book" | "paper" | "lab" | "capstone";
  title: string;
}

const DISCIPLINE_ORDER = [
  "physics",
  "computer-engineering",
  "quantum-computing",
  "infrastructure-internals",
  "philosophy",
  "economics",
  "international-relations",
];

function getRepoRoot(): string {
  return path.resolve(process.cwd(), "..");
}

let cachedDisciplines: Discipline[] | null = null;

export function loadAllDisciplines(): Discipline[] {
  if (cachedDisciplines) return cachedDisciplines;

  const dir = path.join(getRepoRoot(), "curriculum/disciplines");
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".yaml") || f.endsWith(".yml"));

  const items = files.map((file) => {
    const raw = fs.readFileSync(path.join(dir, file), "utf8");
    return yaml.load(raw) as Discipline;
  });

  items.sort((a, b) => {
    const ai = DISCIPLINE_ORDER.indexOf(a.id);
    const bi = DISCIPLINE_ORDER.indexOf(b.id);
    if (ai === -1 && bi === -1) return a.title.localeCompare(b.title);
    if (ai === -1) return 1;
    if (bi === -1) return -1;
    return ai - bi;
  });

  cachedDisciplines = items;
  return items;
}

export function getModuleIndex(): Map<
  string,
  { module: CurriculumModule; discipline: Discipline; stage: CurriculumStage }
> {
  const index = new Map<
    string,
    { module: CurriculumModule; discipline: Discipline; stage: CurriculumStage }
  >();
  for (const discipline of loadAllDisciplines()) {
    for (const stage of discipline.stages) {
      for (const mod of stage.modules) {
        index.set(mod.id, { module: mod, discipline, stage });
      }
    }
  }
  return index;
}

export function extractCatalogUrls(): CatalogUrlEntry[] {
  const entries: CatalogUrlEntry[] = [];
  const seen = new Set<string>();

  const push = (entry: CatalogUrlEntry) => {
    const key = `${entry.module_id}::${entry.url}`;
    if (seen.has(key)) return;
    seen.add(key);
    entries.push(entry);
  };

  for (const d of loadAllDisciplines()) {
    for (const s of d.stages) {
      for (const m of s.modules) {
        for (const c of m.courses) {
          push({
            url: c.url,
            discipline_id: d.id,
            module_id: m.id,
            module_code: m.code,
            kind: "course",
            title: c.title,
          });
        }
        for (const b of m.books) {
          if (b.url) {
            push({
              url: b.url,
              discipline_id: d.id,
              module_id: m.id,
              module_code: m.code,
              kind: "book",
              title: b.title,
            });
          }
        }
        for (const p of m.papers ?? []) {
          push({
            url: p.url,
            discipline_id: d.id,
            module_id: m.id,
            module_code: m.code,
            kind: "paper",
            title: p.title,
          });
        }
        for (const l of m.labs) {
          if (l.url) {
            push({
              url: l.url,
              discipline_id: d.id,
              module_id: m.id,
              module_code: m.code,
              kind: "lab",
              title: l.title,
            });
          }
        }
      }
    }
    for (const cap of d.capstones ?? []) {
      if (cap.url) {
        push({
          url: cap.url,
          discipline_id: d.id,
          module_id: cap.id,
          module_code: "CAPSTONE",
          kind: "capstone",
          title: cap.title,
        });
      }
    }
  }

  return entries;
}

export function readPlatformGuideMarkdown(): string {
  const guidePath = path.join(getRepoRoot(), "docs/platform-architecture-guide.md");
  return fs.readFileSync(guidePath, "utf8");
}

export function readGlossaryMarkdown(): string {
  const glossaryPath = path.join(getRepoRoot(), "GLOSSARY.md");
  return fs.readFileSync(glossaryPath, "utf8");
}
