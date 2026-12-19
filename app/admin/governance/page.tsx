"use client";

import { useMemo, useState } from "react";

export type AgeBracketRule = {
  id: string;
  label: string;
  minAge: number;
  maxAge: number;
  modifierPercent: number;
};

export type RegionModifierRule = {
  id: string;
  region: string;
  modifierPercent: number;
};

export type PricingRulesConfig = {
  ageBrackets: AgeBracketRule[];
  regionModifiers: RegionModifierRule[];
};

const DEFAULT_CONFIG: PricingRulesConfig = {
  ageBrackets: [],
  regionModifiers: [],
};

const STORAGE_KEY = "pricing-rules-config";

function getTenantScope(): string {
  if (typeof window === "undefined") return "default";
  try {
    const params = new URLSearchParams(window.location.search);
    const tenant = params.get("tenant") || window.localStorage.getItem("tenant-id");
    return tenant && tenant.trim() ? tenant.trim() : "default";
  } catch {
    return "default";
  }
}

function scopedStorageKey(tenant: string) {
  return `${STORAGE_KEY}:${tenant}`;
}

function loadConfig(tenant: string): PricingRulesConfig {
  if (typeof window === "undefined") return DEFAULT_CONFIG;
  try {
    const raw = window.localStorage.getItem(scopedStorageKey(tenant));
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<PricingRulesConfig>;
    return {
      ageBrackets: Array.isArray(parsed.ageBrackets) ? parsed.ageBrackets : [],
      regionModifiers: Array.isArray(parsed.regionModifiers) ? parsed.regionModifiers : [],
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function saveConfig(tenant: string, config: PricingRulesConfig) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(scopedStorageKey(tenant), JSON.stringify(config));
  } catch {
    // ignore storage failures
  }
}

function newId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function applyPricingRules(
  basePrice: number,
  age: number | null,
  region: string | null,
  config: PricingRulesConfig
): number {
  let price = basePrice;

  if (age !== null) {
    const bracket = config.ageBrackets.find(
      (rule) => age >= rule.minAge && age <= rule.maxAge
    );
    if (bracket) {
      price = price * (1 + bracket.modifierPercent / 100);
    }
  }

  if (region) {
    const regionRule = config.regionModifiers.find(
      (rule) => rule.region.toLowerCase() === region.toLowerCase()
    );
    if (regionRule) {
      price = price * (1 + regionRule.modifierPercent / 100);
    }
  }

  return Math.round(price * 100) / 100;
}

export default function GovernancePage() {
  const [tenant] = useState<string>(() => getTenantScope());
  const [config, setConfig] = useState<PricingRulesConfig>(() => loadConfig(tenant));
  const [ageLabel, setAgeLabel] = useState("");
  const [minAge, setMinAge] = useState("0");
  const [maxAge, setMaxAge] = useState("17");
  const [ageModifier, setAgeModifier] = useState("0");
  const [regionName, setRegionName] = useState("");
  const [regionModifier, setRegionModifier] = useState("0");

  const updateConfig = (next: PricingRulesConfig) => {
    setConfig(next);
    saveConfig(tenant, next);
  };

  const addAgeBracket = () => {
    const label = ageLabel.trim() || `${minAge}-${maxAge}`;
    const min = Number(minAge);
    const max = Number(maxAge);
    const modifier = Number(ageModifier);
    if (Number.isNaN(min) || Number.isNaN(max) || Number.isNaN(modifier)) return;
    if (min > max) return;
    updateConfig({
      ...config,
      ageBrackets: [
        ...config.ageBrackets,
        { id: newId("age"), label, minAge: min, maxAge: max, modifierPercent: modifier },
      ],
    });
    setAgeLabel("");
    setMinAge("0");
    setMaxAge("17");
    setAgeModifier("0");
  };

  const removeAgeBracket = (id: string) => {
    updateConfig({
      ...config,
      ageBrackets: config.ageBrackets.filter((rule) => rule.id !== id),
    });
  };

  const addRegionModifier = () => {
    const region = regionName.trim();
    const modifier = Number(regionModifier);
    if (!region || Number.isNaN(modifier)) return;
    updateConfig({
      ...config,
      regionModifiers: [
        ...config.regionModifiers,
        { id: newId("region"), region, modifierPercent: modifier },
      ],
    });
    setRegionName("");
    setRegionModifier("0");
  };

  const removeRegionModifier = (id: string) => {
    updateConfig({
      ...config,
      regionModifiers: config.regionModifiers.filter((rule) => rule.id !== id),
    });
  };

  const hasRules = useMemo(
    () => config.ageBrackets.length > 0 || config.regionModifiers.length > 0,
    [config]
  );

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="text-2xl font-semibold">Pricing Rules</h1>
      <p className="mt-1 text-sm text-gray-600">
        Configure age brackets and region modifiers without code changes. When no rules are
        configured, product pricing behaves exactly as before.
      </p>

      <section className="mt-8">
        <h2 className="text-lg font-medium">Age Brackets</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-5">
          <input
            className="rounded border px-2 py-1"
            placeholder="Label"
            value={ageLabel}
            onChange={(e) => setAgeLabel(e.target.value)}
          />
          <input
            className="rounded border px-2 py-1"
            type="number"
            placeholder="Min age"
            value={minAge}
            onChange={(e) => setMinAge(e.target.value)}
          />
          <input
            className="rounded border px-2 py-1"
            type="number"
            placeholder="Max age"
            value={maxAge}
            onChange={(e) => setMaxAge(e.target.value)}
          />
          <input
            className="rounded border px-2 py-1"
            type="number"
            placeholder="Modifier %"
            value={ageModifier}
            onChange={(e) => setAgeModifier(e.target.value)}
          />
          <button
            className="rounded bg-black px-3 py-1 text-white"
            type="button"
            onClick={addAgeBracket}
          >
            Add
          </button>
        </div>

        {config.ageBrackets.length > 0 && (
          <ul className="mt-4 space-y-2">
            {config.ageBrackets.map((rule) => (
              <li
                key={rule.id}
                className="flex items-center justify-between rounded border px-3 py-2"
              >
                <span>
                  {rule.label} ({rule.minAge}–{rule.maxAge}): {rule.modifierPercent > 0 ? "+" : ""}
                  {rule.modifierPercent}%
                </span>
                <button
                  className="text-sm text-red-600"
                  type="button"
                  onClick={() => removeAgeBracket(rule.id)}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-medium">Region Modifiers</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            className="rounded border px-2 py-1"
            placeholder="Region"
            value={regionName}
            onChange={(e) => setRegionName(e.target.value)}
          />
          <input
            className="rounded border px-2 py-1"
            type="number"
            placeholder="Modifier %"
            value={regionModifier}
            onChange={(e) => setRegionModifier(e.target.value)}
          />
          <button
            className="rounded bg-black px-3 py-1 text-white"
            type="button"
            onClick={addRegionModifier}
          >
            Add
          </button>
        </div>

        {config.regionModifiers.length > 0 && (
          <ul className="mt-4 space-y-2">
            {config.regionModifiers.map((rule) => (
              <li
                key={rule.id}
                className="flex items-center justify-between rounded border px-3 py-2"
              >
                <span>
                  {rule.region}: {rule.modifierPercent > 0 ? "+" : ""}
                  {rule.modifierPercent}%
                </span>
                <button
                  className="text-sm text-red-600"
                  type="button"
                  onClick={() => removeRegionModifier(rule.id)}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {!hasRules && (
        <p className="mt-8 text-sm text-gray-500">
          No pricing rules configured for tenant <span className="font-medium">{tenant}</span>.
        </p>
      )}
    </main>
  );
}
