(function initRuleEngine(global) {
  "use strict";

  const SURFACES = {
    TITLE: "title",
    INFOBOX: "infobox",
    CAPTIONS: "captions"
  };

  function normalizeText(value) {
    return String(value || "")
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201c\u201d]/g, '"')
      .replace(/\s+/g, " ")
      .trim();
  }

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function unique(values) {
    return Array.from(new Set(values.filter(Boolean)));
  }

  function pluralVariants(term) {
    const normalized = normalizeText(term);
    if (!normalized) return [];

    const parts = normalized.split(" ");
    const last = parts[parts.length - 1];
    const lower = last.toLowerCase();
    const variants = [normalized];
    const addLastWordVariant = (word) => {
      const copy = parts.slice();
      copy[copy.length - 1] = matchCase(last, word);
      variants.push(copy.join(" "));
    };

    if (lower.endsWith("ies") && lower.length > 3) addLastWordVariant(last.slice(0, -3) + "y");
    if (/(s|x|z|ch|sh)$/i.test(last)) addLastWordVariant(last + "es");
    if (lower.endsWith("es") && /(ses|xes|zes|ches|shes)$/i.test(last)) addLastWordVariant(last.slice(0, -2));
    if (/[aeiou]y$/i.test(last)) addLastWordVariant(last + "s");
    if (/[^aeiou]y$/i.test(last)) addLastWordVariant(last.slice(0, -1) + "ies");
    if (!lower.endsWith("s")) addLastWordVariant(last + "s");
    if (lower.endsWith("s") && lower.length > 1) addLastWordVariant(last.slice(0, -1));

    return unique(variants);
  }

  function matchCase(source, replacement) {
    if (source.toUpperCase() === source) return replacement.toUpperCase();
    if (source[0] && source[0].toUpperCase() === source[0]) {
      return replacement[0].toUpperCase() + replacement.slice(1).toLowerCase();
    }
    return replacement.toLowerCase();
  }

  function termVariants(term, autoPluralize) {
    return autoPluralize ? pluralVariants(term) : [normalizeText(term)].filter(Boolean);
  }

  function makeTermPattern(term, caseSensitive) {
    const words = normalizeText(term).split(" ").map(escapeRegExp).join("\\s+");
    return new RegExp(`(^|[^\\p{L}\\p{N}_])${words}(?=$|[^\\p{L}\\p{N}_])`, caseSensitive ? "u" : "iu");
  }

  function findTermMatch(text, term, options) {
    const normalizedText = normalizeText(text);
    for (const variant of termVariants(term, options.autoPluralize)) {
      const pattern = makeTermPattern(variant, options.caseSensitive);
      const match = pattern.exec(normalizedText);
      if (match) {
        return {
          term,
          variant,
          index: Math.max(0, match.index + match[1].length)
        };
      }
    }
    return null;
  }

  function textHasTerm(text, term, options) {
    return Boolean(findTermMatch(text, term, options));
  }

  function makePreview(text, firstMatch, secondMatch) {
    const source = normalizeText(text);
    const indexes = [firstMatch && firstMatch.index, secondMatch && secondMatch.index].filter((index) => Number.isInteger(index));
    const startAt = indexes.length ? Math.max(0, Math.min(...indexes) - 60) : 0;
    const endAt = indexes.length ? Math.min(source.length, Math.max(...indexes) + 120) : Math.min(source.length, 180);
    const prefix = startAt > 0 ? "... " : "";
    const suffix = endAt < source.length ? " ..." : "";
    return `${prefix}${source.slice(startAt, endAt)}${suffix}`;
  }

  function sanitizeRule(rule) {
    const surfaces = Array.isArray(rule && rule.surfaces) ? rule.surfaces : [];
    return {
      id: String((rule && rule.id) || cryptoId()),
      enabled: Boolean(rule && rule.enabled),
      label: normalizeText(rule && rule.label),
      primary: normalizeText(rule && rule.primary),
      secondary: normalizeText(rule && rule.secondary),
      surfaces: surfaces.filter((surface) => Object.values(SURFACES).includes(surface)),
      autoPluralize: Boolean(rule && rule.autoPluralize),
      caseSensitive: Boolean(rule && rule.caseSensitive)
    };
  }

  function validateRule(rule) {
    const clean = sanitizeRule(rule);
    const errors = [];
    if (!clean.primary) errors.push("Primary term is required.");
    if (!clean.surfaces.length) errors.push("Select at least one surface.");
    return { rule: clean, errors };
  }

  function matchRules(text, surface, rules) {
    const source = normalizeText(text);
    if (!source) return null;

    for (const rawRule of rules || []) {
      const rule = sanitizeRule(rawRule);
      if (!rule.enabled || !rule.primary || !rule.surfaces.includes(surface)) continue;

      const options = {
        autoPluralize: rule.autoPluralize,
        caseSensitive: rule.caseSensitive
      };
      const primaryMatch = findTermMatch(source, rule.primary, options);
      const secondaryMatch = rule.secondary ? findTermMatch(source, rule.secondary, options) : null;
      const primaryMatches = Boolean(primaryMatch);
      const secondaryMatches = !rule.secondary || Boolean(secondaryMatch);

      if (primaryMatches && secondaryMatches) {
        return {
          rule,
          surface,
          label: rule.label || rule.primary,
          primary: {
            keyword: rule.primary,
            matched: primaryMatch.variant
          },
          secondary: secondaryMatch ? {
            keyword: rule.secondary,
            matched: secondaryMatch.variant
          } : null,
          preview: makePreview(source, primaryMatch, secondaryMatch)
        };
      }
    }

    return null;
  }

  function cryptoId() {
    if (global.crypto && typeof global.crypto.randomUUID === "function") {
      return global.crypto.randomUUID();
    }
    return `rule-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  global.WikiFilterRules = {
    SURFACES,
    normalizeText,
    sanitizeRule,
    validateRule,
    matchRules,
    findTermMatch,
    cryptoId
  };
})(globalThis);
