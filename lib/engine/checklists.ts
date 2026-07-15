// Loads and validates the config-driven category checklists.
//
// The mapping "form -> checklist -> which items are website-verifiable" is
// pure configuration (config/checklists/*.yaml). A non-engineer can add a new
// category by dropping in a new YAML file — nothing here is hard-coded per
// category beyond the schema.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import type { CategoryId, ChecklistConfig } from "./types";

const CriterionSchema = z.object({
  id: z.string(),
  label: z.string(),
  question: z.string(),
  evidenceLabel: z.string(),
  howToCheck: z.string(),
  critical: z.boolean().optional(),
});

const FeeCheckSchema = z.object({
  formField: z.string(),
  caps: z.array(z.string()),
});

const ChecklistSchema = z.object({
  category: z.enum([
    "community-class",
    "coaching",
    "membership",
    "hri",
    "otps",
    "transition-program",
    "appeal",
  ]),
  label: z.string(),
  formTitle: z.string(),
  summary: z.string(),
  criteria: z.array(CriterionSchema),
  feeCheck: FeeCheckSchema.optional(),
  internalNote: z.string(),
  reuseCriteriaFrom: z
    .enum([
      "community-class",
      "coaching",
      "membership",
      "hri",
      "otps",
      "transition-program",
      "appeal",
    ])
    .optional(),
});

const CONFIG_DIR = join(process.cwd(), "config", "checklists");

let cache: Map<CategoryId, ChecklistConfig> | null = null;

function loadAll(): Map<CategoryId, ChecklistConfig> {
  if (cache) return cache;
  const map = new Map<CategoryId, ChecklistConfig>();
  for (const file of readdirSync(CONFIG_DIR)) {
    if (!file.endsWith(".yaml") && !file.endsWith(".yml")) continue;
    const raw = parseYaml(readFileSync(join(CONFIG_DIR, file), "utf8"));
    const parsed = ChecklistSchema.parse(raw);
    map.set(parsed.category, parsed as ChecklistConfig);
  }
  // Resolve inheritance (e.g. appeal reuses community-class criteria).
  for (const config of map.values()) {
    if (config.reuseCriteriaFrom && config.criteria.length === 0) {
      const base = map.get(config.reuseCriteriaFrom);
      if (!base) {
        throw new Error(
          `Checklist "${config.category}" reuses missing "${config.reuseCriteriaFrom}"`,
        );
      }
      config.criteria = base.criteria;
    }
  }
  cache = map;
  return map;
}

export function getChecklist(category: CategoryId): ChecklistConfig {
  const config = loadAll().get(category);
  if (!config) throw new Error(`No checklist configured for "${category}"`);
  return config;
}

export function listChecklists(): ChecklistConfig[] {
  return [...loadAll().values()];
}

export function allCategories(): CategoryId[] {
  return [...loadAll().keys()];
}
