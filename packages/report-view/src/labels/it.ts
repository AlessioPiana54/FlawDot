import type { Labels } from "./types.js";

export const it = {
  severity: { critical: "Critica", medium: "Media", low: "Bassa" },
  category: { ui: "UI", ux: "UX", accessibility: "Accessibilità", conversion: "Conversione" },
  band: {
    excellent: "Eccellente",
    good: "Buono",
    needs_work: "Da migliorare",
    critical: "Critico",
  },
  source: { rule: "Verificato", ai: "Suggerimento AI" },
  confidence: "confidenza {pct}%",
  finding: {
    why: "Perché conta",
    fix: "Come correggere",
    evidence: "Evidenza",
    principle: "Principio",
    element: "Elemento",
    elements: "{n} elementi",
    similar: "{n} elementi simili",
    page: "Intera pagina",
    newBadge: "Nuovo",
    stillOpenBadge: "Ancora aperto",
    fixedBadge: "Risolto",
    ignoredBadge: "Ignorato",
  },
  scores: {
    total: "Punteggio",
    notAnalyzed: "Non analizzato",
    notApplicable: "n/d",
    compared: "{new} nuovi · {stillOpen} ancora aperti · {fixed} risolti",
  },
  plate: {
    group: "Problemi segnati sullo screenshot",
    markNamed: "Problema {n}, {severity}: {title}",
    legend: "La grandezza del cerchio indica la gravità del problema",
  },
} satisfies Labels;
