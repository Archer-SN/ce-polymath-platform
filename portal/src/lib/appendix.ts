import {
  DISCIPLINE_NAV_LABELS,
  loadAllDisciplines,
  type BookResource,
  type Discipline,
} from "./curriculum";

export type BookTier = BookResource["tier"];

const TIER_ORDER: BookTier[] = ["intuitive", "standard", "advanced", "primary"];

export interface ModuleBacklink {
  moduleId: string;
  moduleCode: string;
  moduleTitle: string;
  disciplineId: string;
  disciplineTitle: string;
  stageNumber: number;
}

export interface AppendixBook {
  key: string;
  title: string;
  author: string;
  editionOrYear?: string;
  url?: string;
  note?: string;
  tiers: BookTier[];
  primaryDisciplineId: string;
  disciplineIds: string[];
  modules: ModuleBacklink[];
}

export interface AppendixAnkiDeck {
  key: string;
  title: string;
  url: string;
  source: string;
  access: string;
  cardCount?: number;
  evidence: string;
  evidenceUrl?: string;
  note?: string;
  primaryDisciplineId: string;
  disciplineIds: string[];
  modules: ModuleBacklink[];
}

export interface AppendixAnkiGap {
  moduleId: string;
  moduleCode: string;
  moduleTitle: string;
  disciplineId: string;
  disciplineTitle: string;
  gapReason: string;
}

export interface AppendixCourse {
  key: string;
  title: string;
  institution: string;
  instructor?: string;
  url: string;
  note?: string;
  primaryDisciplineId: string;
  disciplineIds: string[];
  modules: ModuleBacklink[];
}

export interface AppendixPaper {
  key: string;
  title: string;
  authors: string;
  year: number;
  venue?: string;
  url: string;
  note?: string;
  primaryDisciplineId: string;
  disciplineIds: string[];
  modules: ModuleBacklink[];
}

export interface AppendixLab {
  labKey: string;
  title: string;
  kind: string;
  stack?: string;
  description: string;
  deliverable?: string;
  url?: string;
  primaryDisciplineId: string;
  disciplineIds: string[];
  disciplineTitle: string;
  moduleId: string;
  moduleCode: string;
  moduleTitle: string;
}

export interface AppendixCapstone {
  id: string;
  title: string;
  stack: string;
  goal: string;
  resumeSignal?: string;
  url?: string;
  primaryDisciplineId: string;
  disciplineIds: string[];
  disciplineTitle: string;
  modulesSynthesized: Array<{ id: string; code: string; disciplineId: string }>;
}

export interface DisciplineBucket<T> {
  disciplineId: string;
  disciplineTitle: string;
  shortLabel: string;
  items: T[];
}

export interface AppendixCounts {
  totalDisciplines: number;
  totalModules: number;
  books: number;
  bookRefs: number;
  ankiDecks: number;
  ankiDeckRefs: number;
  ankiCoveredModules: number;
  ankiGapModules: number;
  ankiTotalCards: number;
  courses: number;
  courseRefs: number;
  papers: number;
  paperRefs: number;
  labs: number;
  capstones: number;
  totalUniqueResources: number;
}

export interface AppendixData {
  bookBuckets: DisciplineBucket<AppendixBook>[];
  ankiBuckets: DisciplineBucket<AppendixAnkiDeck>[];
  ankiGapBuckets: DisciplineBucket<AppendixAnkiGap>[];
  courseBuckets: DisciplineBucket<AppendixCourse>[];
  paperBuckets: DisciplineBucket<AppendixPaper>[];
  labBuckets: DisciplineBucket<AppendixLab>[];
  capstoneBuckets: DisciplineBucket<AppendixCapstone>[];
  counts: AppendixCounts;
}

function normText(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

function normUrl(url?: string): string {
  return (url ?? "").trim().toLowerCase();
}

function sortTiers(tiers: Set<BookTier>): BookTier[] {
  return TIER_ORDER.filter((t) => tiers.has(t));
}

function addUnique<T>(arr: T[], val: T, keyFn: (x: T) => string): void {
  const k = keyFn(val);
  if (!arr.some((item) => keyFn(item) === k)) {
    arr.push(val);
  }
}

function groupByDiscipline<T extends { primaryDisciplineId: string }>(
  items: T[],
  disciplines: Discipline[]
): DisciplineBucket<T>[] {
  const byDisc = new Map<string, T[]>();
  for (const item of items) {
    let list = byDisc.get(item.primaryDisciplineId);
    if (!list) {
      list = [];
      byDisc.set(item.primaryDisciplineId, list);
    }
    list.push(item);
  }

  const buckets: DisciplineBucket<T>[] = [];
  for (const d of disciplines) {
    const discItems = byDisc.get(d.id);
    if (discItems && discItems.length > 0) {
      buckets.push({
        disciplineId: d.id,
        disciplineTitle: d.title,
        shortLabel: DISCIPLINE_NAV_LABELS[d.id] ?? d.title,
        items: discItems,
      });
    }
  }
  return buckets;
}

export function buildAppendixData(): AppendixData {
  const disciplines = loadAllDisciplines();

  const moduleLookup = new Map<string, { id: string; code: string; disciplineId: string }>();
  for (const d of disciplines) {
    for (const s of d.stages) {
      for (const m of s.modules) {
        moduleLookup.set(m.id, { id: m.id, code: m.code, disciplineId: d.id });
      }
    }
  }

  const bookMap = new Map<string, AppendixBook & { _tiers: Set<BookTier> }>();
  const ankiMap = new Map<string, AppendixAnkiDeck>();
  const ankiGaps: Array<AppendixAnkiGap & { primaryDisciplineId: string }> = [];
  const courseMap = new Map<string, AppendixCourse>();
  const paperMap = new Map<string, AppendixPaper>();
  const labs: AppendixLab[] = [];
  const capstones: AppendixCapstone[] = [];

  let totalModules = 0;
  let bookRefs = 0;
  let ankiDeckRefs = 0;
  let ankiCoveredModules = 0;
  let courseRefs = 0;
  let paperRefs = 0;

  for (const d of disciplines) {
    for (const s of d.stages) {
      for (const m of s.modules) {
        totalModules++;
        const backlink: ModuleBacklink = {
          moduleId: m.id,
          moduleCode: m.code,
          moduleTitle: m.title,
          disciplineId: d.id,
          disciplineTitle: d.title,
          stageNumber: s.number,
        };

        // Books
        for (const b of m.books) {
          bookRefs++;
          const key = `${normText(b.title)}::${normText(b.author)}`;
          const existing = bookMap.get(key);
          if (existing) {
            existing._tiers.add(b.tier);
            if (!existing.url && b.url) existing.url = b.url;
            if (!existing.editionOrYear && b.edition_or_year) existing.editionOrYear = b.edition_or_year;
            if (!existing.note && b.note) existing.note = b.note;
            if (!existing.disciplineIds.includes(d.id)) existing.disciplineIds.push(d.id);
            addUnique(existing.modules, backlink, (x) => x.moduleId);
          } else {
            bookMap.set(key, {
              key,
              title: b.title,
              author: b.author,
              editionOrYear: b.edition_or_year,
              url: b.url,
              note: b.note,
              tiers: [b.tier],
              _tiers: new Set<BookTier>([b.tier]),
              primaryDisciplineId: d.id,
              disciplineIds: [d.id],
              modules: [backlink],
            });
          }
        }

        // Anki Decks & Gaps
        if (m.anki_decks.status === "available") {
          ankiCoveredModules++;
          for (const deck of m.anki_decks.decks) {
            ankiDeckRefs++;
            const key = normUrl(deck.url);
            const existing = ankiMap.get(key);
            if (existing) {
              if (existing.cardCount === undefined && deck.card_count !== undefined) {
                existing.cardCount = deck.card_count;
              }
              if (!existing.evidenceUrl && deck.evidence_url) existing.evidenceUrl = deck.evidence_url;
              if (!existing.note && deck.note) existing.note = deck.note;
              if (!existing.disciplineIds.includes(d.id)) existing.disciplineIds.push(d.id);
              addUnique(existing.modules, backlink, (x) => x.moduleId);
            } else {
              ankiMap.set(key, {
                key,
                title: deck.title,
                url: deck.url,
                source: deck.source,
                access: deck.access,
                cardCount: deck.card_count,
                evidence: deck.evidence,
                evidenceUrl: deck.evidence_url,
                note: deck.note,
                primaryDisciplineId: d.id,
                disciplineIds: [d.id],
                modules: [backlink],
              });
            }
          }
        } else {
          ankiGaps.push({
            moduleId: m.id,
            moduleCode: m.code,
            moduleTitle: m.title,
            disciplineId: d.id,
            disciplineTitle: d.title,
            primaryDisciplineId: d.id,
            gapReason: m.anki_decks.gap_reason ?? "No community-approved deck found.",
          });
        }

        // Courses
        for (const c of m.courses) {
          courseRefs++;
          const key = normUrl(c.url) || `${normText(c.title)}::${normText(c.institution)}`;
          const existing = courseMap.get(key);
          if (existing) {
            if (!existing.instructor && c.instructor) existing.instructor = c.instructor;
            if (!existing.note && c.note) existing.note = c.note;
            if (!existing.disciplineIds.includes(d.id)) existing.disciplineIds.push(d.id);
            addUnique(existing.modules, backlink, (x) => x.moduleId);
          } else {
            courseMap.set(key, {
              key,
              title: c.title,
              institution: c.institution,
              instructor: c.instructor,
              url: c.url,
              note: c.note,
              primaryDisciplineId: d.id,
              disciplineIds: [d.id],
              modules: [backlink],
            });
          }
        }

        // Papers
        for (const p of m.papers ?? []) {
          paperRefs++;
          const key = normUrl(p.url) || `${normText(p.title)}::${normText(p.authors)}`;
          const existing = paperMap.get(key);
          if (existing) {
            if (!existing.venue && p.venue) existing.venue = p.venue;
            if (!existing.note && p.note) existing.note = p.note;
            if (!existing.disciplineIds.includes(d.id)) existing.disciplineIds.push(d.id);
            addUnique(existing.modules, backlink, (x) => x.moduleId);
          } else {
            paperMap.set(key, {
              key,
              title: p.title,
              authors: p.authors,
              year: p.year,
              venue: p.venue,
              url: p.url,
              note: p.note,
              primaryDisciplineId: d.id,
              disciplineIds: [d.id],
              modules: [backlink],
            });
          }
        }

        // Labs (exact labKey format matching ModuleCard.astro and window.polymathProgress)
        m.labs.forEach((lab, idx) => {
          labs.push({
            labKey: `${m.id}::lab-${idx}`,
            title: lab.title,
            kind: lab.kind,
            stack: lab.stack,
            description: lab.description,
            deliverable: lab.deliverable,
            url: lab.url,
            primaryDisciplineId: d.id,
            disciplineIds: [d.id],
            disciplineTitle: d.title,
            moduleId: m.id,
            moduleCode: m.code,
            moduleTitle: m.title,
          });
        });
      }
    }

    // Capstones
    for (const cap of d.capstones ?? []) {
      const synthesized = cap.modules_synthesized.map((mid) => {
        const hit = moduleLookup.get(mid);
        return hit ?? { id: mid, code: mid, disciplineId: d.id };
      });
      const discIds = Array.from(new Set([d.id, ...synthesized.map((x) => x.disciplineId)]));
      capstones.push({
        id: cap.id,
        title: cap.title,
        stack: cap.stack,
        goal: cap.goal,
        resumeSignal: cap.resume_signal,
        url: cap.url,
        primaryDisciplineId: d.id,
        disciplineIds: discIds,
        disciplineTitle: d.title,
        modulesSynthesized: synthesized,
      });
    }
  }

  const books: AppendixBook[] = Array.from(bookMap.values()).map(({ _tiers, ...rest }) => ({
    ...rest,
    tiers: sortTiers(_tiers),
  }));
  const ankiDecks = Array.from(ankiMap.values());
  const courses = Array.from(courseMap.values());
  const papers = Array.from(paperMap.values());

  const ankiTotalCards = ankiDecks.reduce((sum, deck) => sum + (deck.cardCount ?? 0), 0);
  const totalUniqueResources =
    books.length +
    ankiDecks.length +
    courses.length +
    papers.length +
    labs.length +
    capstones.length;

  return {
    bookBuckets: groupByDiscipline(books, disciplines),
    ankiBuckets: groupByDiscipline(ankiDecks, disciplines),
    ankiGapBuckets: groupByDiscipline(ankiGaps, disciplines),
    courseBuckets: groupByDiscipline(courses, disciplines),
    paperBuckets: groupByDiscipline(papers, disciplines),
    labBuckets: groupByDiscipline(labs, disciplines),
    capstoneBuckets: groupByDiscipline(capstones, disciplines),
    counts: {
      totalDisciplines: disciplines.length,
      totalModules,
      books: books.length,
      bookRefs,
      ankiDecks: ankiDecks.length,
      ankiDeckRefs,
      ankiCoveredModules,
      ankiGapModules: ankiGaps.length,
      ankiTotalCards,
      courses: courses.length,
      courseRefs,
      papers: papers.length,
      paperRefs,
      labs: labs.length,
      capstones: capstones.length,
      totalUniqueResources,
    },
  };
}
