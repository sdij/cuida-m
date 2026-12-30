// Curaduría manual de horarios de transporte. Las reglas se aplican a los
// candidatos antes de validar/promover y la validación las exige en los datos.
import { readFile } from "node:fs/promises";
import path from "node:path";

const EMPTY = { lineTokenExclusions: [] };

function isObj(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

export async function readTransportCuration(root) {
  const file = path.join(root, "config/transport-curation.json");
  let raw;
  try {
    raw = JSON.parse(await readFile(file, "utf8"));
  } catch (e) {
    if (e?.code === "ENOENT") return structuredClone(EMPTY);
    throw e;
  }
  if (!isObj(raw)) throw new Error("debe ser un objeto");
  const exclusions = raw.lineTokenExclusions ?? [];
  if (!Array.isArray(exclusions)) throw new Error("lineTokenExclusions debe ser una lista");
  for (const [i, rule] of exclusions.entries()) {
    if (!isObj(rule) || typeof rule.line !== "string" || !rule.line.trim()
      || typeof rule.token !== "string" || !/^\d{1,2}:\d{2}[a-z]+$/.test(rule.token.trim())) {
      throw new Error(`lineTokenExclusions[${i}]: regla inválida`);
    }
  }
  return {
    lineTokenExclusions: exclusions.map((rule) => ({
      line: rule.line.trim(),
      token: rule.token.trim(),
      reason: typeof rule.reason === "string" ? rule.reason.trim() : "",
    })),
  };
}

function lineEntries(lineData) {
  const entries = [];
  if (!isObj(lineData)) return entries;
  for (const [day, value] of Object.entries(lineData)) {
    if (typeof value === "string") {
      entries.push({ suffix: day, get: () => value, set: (next) => { lineData[day] = next; } });
    } else if (isObj(value)) {
      for (const [season, seasonValue] of Object.entries(value)) {
        if (typeof seasonValue !== "string") continue;
        entries.push({
          suffix: `${day}.${season}`,
          get: () => seasonValue,
          set: (next) => { lineData[day][season] = next; },
        });
      }
    }
  }
  return entries;
}

export function findExcludedLineTokens(transporte, curation) {
  const violations = [];
  for (const rule of curation?.lineTokenExclusions ?? []) {
    const lineData = transporte?.schedules?.lines?.[rule.line];
    for (const entry of lineEntries(lineData)) {
      const tokens = entry.get().split(/\s+/).filter(Boolean);
      const count = tokens.filter((token) => token === rule.token).length;
      if (count) violations.push({
        line: rule.line,
        token: rule.token,
        path: `${rule.line}.${entry.suffix}`,
        count,
        reason: rule.reason,
      });
    }
  }
  return violations;
}

export function applyTransportCuration(transporte, curation) {
  const next = structuredClone(transporte);
  const applied = [];
  for (const rule of curation?.lineTokenExclusions ?? []) {
    const lineData = next?.schedules?.lines?.[rule.line];
    for (const entry of lineEntries(lineData)) {
      const tokens = entry.get().split(/\s+/).filter(Boolean);
      const kept = tokens.filter((token) => token !== rule.token);
      const removed = tokens.length - kept.length;
      if (!removed) continue;
      entry.set(kept.join(" "));
      applied.push({
        line: rule.line,
        token: rule.token,
        path: `${rule.line}.${entry.suffix}`,
        removed,
        reason: rule.reason,
      });
    }
  }
  return { transporte: next, applied };
}
