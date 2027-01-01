import {
  DISCIPLINE_NAV_LABELS,
  getGroupedDisciplines,
  getModuleIndex,
  loadAllDisciplines,
  type Discipline,
} from "./curriculum";

export interface RpgStats {
  mat: number; // Math & Formalism
  sys: number; // Systems & Code
  phy: number; // Hardware & Physical
  res: number; // Research Frontier
  crf: number; // Applied Craft
  syn: number; // Cross-Domain Synergy (computed from real graph links)
}

export const STAT_META: Array<{
  key: keyof RpgStats;
  code: string;
  label: string;
  description: string;
}> = [
  {
    key: "mat",
    code: "MAT",
    label: "Math & Formalism",
    description: "Proofs, analysis, probability, differential geometry, and formal models",
  },
  {
    key: "sys",
    code: "SYS",
    label: "Systems & Code",
    description: "Algorithms, kernels, compilers, networking, and production software",
  },
  {
    key: "phy",
    code: "PHY",
    label: "Hardware & Physical",
    description: "Circuits, silicon/VLSI, waves, thermodynamics, mechanics, and physical labs",
  },
  {
    key: "res",
    code: "RES",
    label: "Research Frontier",
    description: "Primary papers, open problems, theoretical depth, and graduate rigor",
  },
  {
    key: "crf",
    code: "CRF",
    label: "Applied Craft",
    description: "Hands-on labs, tooling mastery, simulation, and portfolio deliverables",
  },
  {
    key: "syn",
    code: "SYN",
    label: "Cross-Domain Synergy",
    description: "Measured directly from incoming and outgoing prerequisite bridges",
  },
];

export interface ModuleBridgeLink {
  sourceDisciplineId: string;
  sourceModuleId: string;
  sourceCode: string;
  sourceTitle: string;
  targetDisciplineId: string;
  targetModuleId: string;
  targetCode: string;
  targetTitle: string;
}

export interface DisciplineEdge {
  source: string;
  target: string;
  weight: number;
  bridges: ModuleBridgeLink[];
}

export type RpgTier = "Foundation" | "Bridge" | "Prestige" | "Apex" | "Secondary";

export interface DisciplineRpgClass {
  discipline: Discipline;
  className: string;
  archetype: string;
  tier: RpgTier;
  motto: string;
  primaryWeapon: string;
  groupId: string;
  groupTitle: string;
  shortLabel: string;
  stats: RpgStats;
  metrics: {
    moduleCount: number;
    stageCount: number;
    labCount: number;
    courseCount: number;
    bookCount: number;
    paperCount: number;
    capstoneCount: number;
    ankiModuleCount: number;
    maxXp: number;
    incomingLinkCount: number;
    outgoingLinkCount: number;
    labKinds: Record<string, number>;
  };
  moduleIds: string[];
  labIds: string[];
  incomingEdges: DisciplineEdge[];
  outgoingEdges: DisciplineEdge[];
}

interface ClassProfileSeed {
  className: string;
  archetype: string;
  tier: RpgTier;
  motto: string;
  primaryWeapon: string;
  base: Omit<RpgStats, "syn">;
}

const CLASS_PROFILES: Record<string, ClassProfileSeed> = {
  mathematics: {
    className: "Axiomatic Architect",
    archetype: "Pure & Statistical Theorist",
    tier: "Foundation",
    motto: "Forges proof fluency across abstract linear algebra, measure-theoretic analysis, probability, and statistical inference",
    primaryWeapon: "Axler, Rudin, Durrett & Casella-Berger",
    base: { mat: 100, sys: 56, phy: 44, res: 98, crf: 84 },
  },
  physics: {
    className: "Natural Philosopher",
    archetype: "First-Principles Theorist",
    tier: "Foundation",
    motto: "Decodes motion, fields, spacetime curvature, and quantum reality from first principles",
    primaryWeapon: "Lagrangian & Tensor Calculus",
    base: { mat: 98, sys: 58, phy: 88, res: 86, crf: 84 },
  },
  "computer-engineering": {
    className: "Systems Architect",
    archetype: "Bare-Metal Builder",
    tier: "Foundation",
    motto: "Forges silicon microarchitecture, OS kernels, and bare-metal dataplanes",
    primaryWeapon: "C++20, xv6 & Verilator",
    base: { mat: 72, sys: 98, phy: 84, res: 74, crf: 96 },
  },
  "electrical-electronics": {
    className: "Circuit Artificer",
    archetype: "Analog & Control Engineer",
    tier: "Bridge",
    motto: "Commands signals, analog/power stages, RF waves, and closed-loop control",
    primaryWeapon: "ngspice, KiCad & Bode Plot",
    base: { mat: 86, sys: 68, phy: 95, res: 70, crf: 94 },
  },
  "semiconductors-vlsi": {
    className: "Silicon Alchemist",
    archetype: "Integrated-Circuit Designer",
    tier: "Prestige",
    motto: "Transmutes quantum bandgaps and lithography into DRC-clean GDSII silicon",
    primaryWeapon: "Sky130, xschem & OpenLane",
    base: { mat: 84, sys: 76, phy: 99, res: 85, crf: 95 },
  },
  "mechanical-engineering": {
    className: "Kinematic Machinist",
    archetype: "Thermo-Mechanical Engineer",
    tier: "Prestige",
    motto: "Shapes structures, thermo-fluids, and closed-loop electromechanical machines",
    primaryWeapon: "FreeCAD, CalculiX & OpenFOAM",
    base: { mat: 85, sys: 64, phy: 98, res: 72, crf: 95 },
  },
  "distributed-systems": {
    className: "Consensus Archon",
    archetype: "Fault-Tolerant Theorist",
    tier: "Prestige",
    motto: "Enforces safety and tail-latency bounds across partial failure and Byzantine adversaries",
    primaryWeapon: "FLP Proofs, Raft & MPC Control",
    base: { mat: 88, sys: 96, phy: 50, res: 98, crf: 90 },
  },
  "ai-ml-systems": {
    className: "Tensor Forgemaster",
    archetype: "GPU & Inference Systems",
    tier: "Prestige",
    motto: "Drives SIMT warps, MLIR compilers, and disaggregated LLM inference at roofline speed",
    primaryWeapon: "CUDA, Triton & PagedAttention",
    base: { mat: 86, sys: 98, phy: 72, res: 95, crf: 94 },
  },
  "ai-ml-research": {
    className: "Neural Theorist",
    archetype: "ML, DL & LLM Research Scientist",
    tier: "Apex",
    motto: "Proves generalization bounds, discovers scaling laws, trains reasoning agents, and reverse-engineers circuits inside frontier models",
    primaryWeapon: "Chinchilla, Flow Matching & GRPO",
    base: { mat: 96, sys: 82, phy: 44, res: 100, crf: 92 },
  },
  "security-research": {
    className: "Cryptographic Sentinel",
    archetype: "Adversarial Systems Analyst",
    tier: "Apex",
    motto: "Audits memory, microarchitecture, supply chains, and verifiable compute integrity",
    primaryWeapon: "eBPF LSM, Fuzzers & SNARKs",
    base: { mat: 80, sys: 95, phy: 76, res: 94, crf: 92 },
  },
  "infrastructure-internals": {
    className: "Platform Warden",
    archetype: "Production SRE & GitOps",
    tier: "Bridge",
    motto: "Orchestrates kernel namespaces, Kubernetes reconciliation, and SRE error budgets",
    primaryWeapon: "Linux cgroups, Go Operators & GitOps",
    base: { mat: 60, sys: 96, phy: 58, res: 74, crf: 98 },
  },
  "quantum-computing": {
    className: "Hilbert Weaver",
    archetype: "Quantum Systems Architect",
    tier: "Apex",
    motto: "Compiles unitary amplitudes, surface-code error correction, and cryogenic control",
    primaryWeapon: "QSVT, Stim & Cryo-FPGA",
    base: { mat: 96, sys: 82, phy: 84, res: 96, crf: 88 },
  },
  "quant-trading": {
    className: "Stochastic Duelist",
    archetype: "Low-Latency Quantitative Dev",
    tier: "Apex",
    motto: "Trades martingales, limit order books, and nanosecond lock-free execution rings",
    primaryWeapon: "Itô Calculus, C++20 & DPDK",
    base: { mat: 95, sys: 92, phy: 66, res: 86, crf: 90 },
  },
  philosophy: {
    className: "Contemplative Stoic",
    archetype: "Epistemic & Ethical Anchor",
    tier: "Foundation",
    motto: "Trains deductive rigor, Buddhist equanimity, and clarity under suffering",
    primaryWeapon: "First-Order Logic & Upekkha",
    base: { mat: 68, sys: 42, phy: 48, res: 88, crf: 78 },
  },
  "meta-learning": {
    className: "Polymath Archivist",
    archetype: "Cognitive Systems Strategist",
    tier: "Bridge",
    motto: "Compounds long-term memory via FSRS, Pólya heuristics, and cross-domain synthesis",
    primaryWeapon: "FSRS Graph & Desirable Difficulties",
    base: { mat: 66, sys: 62, phy: 40, res: 82, crf: 86 },
  },
  "communication-career": {
    className: "Civic Rhetorician",
    archetype: "Communicator, Writer & Strategist",
    tier: "Bridge",
    motto: "Translates deep technical insight into lucid prose, articulate speech, authentic relationships, and principled career momentum",
    primaryWeapon: "Aristotelian Rhetoric, Clarity & Empathy",
    base: { mat: 54, sys: 60, phy: 36, res: 86, crf: 96 },
  },
  economics: {
    className: "Incentive Cartographer",
    archetype: "Political Economy Analyst",
    tier: "Secondary",
    motto: "Maps equilibria, causal inference, monetary plumbing, and silicon economics",
    primaryWeapon: "Game Theory & Econometrics",
    base: { mat: 82, sys: 54, phy: 46, res: 80, crf: 74 },
  },
  "international-relations": {
    className: "Grand Strategist",
    archetype: "Geopolitical Systems Reader",
    tier: "Secondary",
    motto: "Reads polarity, chokepoints, deterrence, and multilateral tech statecraft",
    primaryWeapon: "Net Assessment & Deterrence Theory",
    base: { mat: 56, sys: 44, phy: 42, res: 84, crf: 72 },
  },
};

export const XP_PER_MODULE = 100;
export const XP_PER_LAB = 50;

export function getRankTitle(pct: number): string {
  if (pct <= 0) return "Uninitiated";
  if (pct < 25) return "Initiate";
  if (pct < 50) return "Apprentice";
  if (pct < 75) return "Adept";
  if (pct < 100) return "Master";
  return "Grandmaster";
}

export function computeLevel(xp: number): number {
  return Math.floor(Math.max(0, xp) / 150) + 1;
}

export function computeAverageStats(classes: DisciplineRpgClass[]): RpgStats {
  if (classes.length === 0) {
    return { mat: 0, sys: 0, phy: 0, res: 0, crf: 0, syn: 0 };
  }
  const sum = classes.reduce(
    (acc, cls) => ({
      mat: acc.mat + cls.stats.mat,
      sys: acc.sys + cls.stats.sys,
      phy: acc.phy + cls.stats.phy,
      res: acc.res + cls.stats.res,
      crf: acc.crf + cls.stats.crf,
      syn: acc.syn + cls.stats.syn,
    }),
    { mat: 0, sys: 0, phy: 0, res: 0, crf: 0, syn: 0 }
  );
  const n = classes.length;
  return {
    mat: Math.round(sum.mat / n),
    sys: Math.round(sum.sys / n),
    phy: Math.round(sum.phy / n),
    res: Math.round(sum.res / n),
    crf: Math.round(sum.crf / n),
    syn: Math.round(sum.syn / n),
  };
}

let cachedGraph: {
  classes: DisciplineRpgClass[];
  edges: DisciplineEdge[];
  totalBridgeLinks: number;
} | null = null;

export function buildDisciplineGraph(): {
  classes: DisciplineRpgClass[];
  edges: DisciplineEdge[];
  totalBridgeLinks: number;
} {
  if (cachedGraph) return cachedGraph;

  const disciplines = loadAllDisciplines();
  const moduleIndex = getModuleIndex();
  const groups = getGroupedDisciplines();

  const discGroupMap = new Map<string, { id: string; title: string }>();
  for (const g of groups) {
    for (const d of g.disciplines) {
      discGroupMap.set(d.id, { id: g.id, title: g.title });
    }
  }

  const edgeMap = new Map<string, DisciplineEdge>();
  let totalBridgeLinks = 0;

  for (const discipline of disciplines) {
    for (const stage of discipline.stages) {
      for (const mod of stage.modules) {
        for (const prereqId of mod.prerequisites) {
          const target = moduleIndex.get(prereqId);
          if (!target) continue;
          const srcDiscId = target.discipline.id;
          const dstDiscId = discipline.id;
          if (srcDiscId === dstDiscId) continue;

          totalBridgeLinks++;
          const key = `${srcDiscId}__${dstDiscId}`;
          let edge = edgeMap.get(key);
          if (!edge) {
            edge = { source: srcDiscId, target: dstDiscId, weight: 0, bridges: [] };
            edgeMap.set(key, edge);
          }
          edge.weight++;
          edge.bridges.push({
            sourceDisciplineId: srcDiscId,
            sourceModuleId: target.module.id,
            sourceCode: target.module.code,
            sourceTitle: target.module.title,
            targetDisciplineId: dstDiscId,
            targetModuleId: mod.id,
            targetCode: mod.code,
            targetTitle: mod.title,
          });
        }
      }
    }
  }

  const edges = Array.from(edgeMap.values()).sort(
    (a, b) => b.weight - a.weight || a.source.localeCompare(b.source) || a.target.localeCompare(b.target)
  );

  const classes: DisciplineRpgClass[] = disciplines.map((discipline) => {
    const incomingEdges = edges
      .filter((e) => e.target === discipline.id)
      .sort((a, b) => b.weight - a.weight || a.source.localeCompare(b.source));
    const outgoingEdges = edges
      .filter((e) => e.source === discipline.id)
      .sort((a, b) => b.weight - a.weight || a.target.localeCompare(b.target));

    const incomingLinkCount = incomingEdges.reduce((sum, e) => sum + e.weight, 0);
    const outgoingLinkCount = outgoingEdges.reduce((sum, e) => sum + e.weight, 0);

    const modules = discipline.stages.flatMap((st) => st.modules);
    const moduleIds = modules.map((m) => m.id);
    const labIds: string[] = [];
    const labKinds: Record<string, number> = {};
    let courseCount = 0;
    let bookCount = 0;
    let paperCount = 0;
    let ankiModuleCount = 0;

    for (const mod of modules) {
      courseCount += mod.courses.length;
      bookCount += mod.books.length;
      paperCount += mod.papers?.length ?? 0;
      if (mod.anki_decks?.status === "available") ankiModuleCount++;
      mod.labs.forEach((lab, idx) => {
        labIds.push(`${mod.id}::lab-${idx}`);
        labKinds[lab.kind] = (labKinds[lab.kind] ?? 0) + 1;
      });
    }

    const seed = CLASS_PROFILES[discipline.id] ?? {
      className: discipline.title,
      archetype: "Polymath Track",
      tier: "Bridge" as RpgTier,
      motto: discipline.summary,
      primaryWeapon: "First-Principles Rigor",
      base: { mat: 70, sys: 70, phy: 70, res: 70, crf: 70 },
    };

    const syn = Math.max(
      35,
      Math.min(100, Math.round(30 + (incomingLinkCount + outgoingLinkCount) * 4.5))
    );

    const groupInfo = discGroupMap.get(discipline.id) ?? {
      id: "other",
      title: "Curriculum",
    };

    const maxXp = moduleIds.length * XP_PER_MODULE + labIds.length * XP_PER_LAB;

    return {
      discipline,
      className: seed.className,
      archetype: seed.archetype,
      tier: seed.tier,
      motto: seed.motto,
      primaryWeapon: seed.primaryWeapon,
      groupId: groupInfo.id,
      groupTitle: groupInfo.title,
      shortLabel: DISCIPLINE_NAV_LABELS[discipline.id] ?? discipline.title,
      stats: { ...seed.base, syn },
      metrics: {
        moduleCount: moduleIds.length,
        stageCount: discipline.stages.length,
        labCount: labIds.length,
        courseCount,
        bookCount,
        paperCount,
        capstoneCount: discipline.capstones?.length ?? 0,
        ankiModuleCount,
        maxXp,
        incomingLinkCount,
        outgoingLinkCount,
        labKinds,
      },
      moduleIds,
      labIds,
      incomingEdges,
      outgoingEdges,
    };
  });

  cachedGraph = { classes, edges, totalBridgeLinks };
  return cachedGraph;
}

export function getRpgClassById(id: string): DisciplineRpgClass | undefined {
  return buildDisciplineGraph().classes.find((c) => c.discipline.id === id);
}
