import {
  DEFAULT_SAAS_LANDING_CONFIG,
  normalizeSaasLandingConfig,
} from "@/modules/landing/saas/saasLandingDefaults.js";

export const CONFIG_TABS = [
  { id: "branding", label: "Header & Branding" },
  { id: "hero", label: "Hero Section" },
  { id: "modules", label: "College Modules" },
  { id: "specialties", label: "Specialties" },
  { id: "faq", label: "FAQ Accordion" },
  { id: "contact", label: "Demo, WhatsApp & Footer" },
];

export const MODULE_ORDER = [
  { key: "module6", label: "Tab 1 — Multi-Campus" },
  { key: "module1", label: "Tab 2 — Admissions" },
  { key: "module2", label: "Tab 3 — Attendance & Staff" },
  { key: "module4", label: "Tab 4 — Fees & Accounts" },
  { key: "module3", label: "Tab 5 — Exams & Marks" },
  { key: "module5", label: "Tab 6 — Hostel & Bus" },
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_CHARS_REGEX = /^[+\d\s()-]+$/;
const IMAGE_URL_REGEX =
  /^(https?:\/\/[^\s]+|\/[^\s]+|data:image\/[a-zA-Z0-9+.-]+;base64,[A-Za-z0-9+/=]+)$/i;

export const ALLOWED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/svg+xml",
]);
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export const CORE_FIELD_RULES = {
  brandName: { tab: "branding", label: "Platform Brand Name", required: true, min: 2, max: 80 },
  brandBadge: { tab: "branding", label: "Header Brand Badge", required: false, max: 30 },
  brandLogoUrl: {
    tab: "branding",
    label: "Brand Logo URL",
    required: false,
    max: 500,
    isImageUrl: true,
  },
  demoButtonText: { tab: "branding", label: "Header Demo Link Label", required: true, min: 2, max: 40 },
  portalButtonText: { tab: "branding", label: "Portal Login Button Label", required: true, min: 2, max: 30 },
  navOverviewLabel: { tab: "branding", label: "Nav Link 1 (Overview)", required: true, min: 2, max: 30 },
  navModulesLabel: { tab: "branding", label: "Nav Link 2 (Modules)", required: true, min: 2, max: 30 },
  navSpecialtiesLabel: { tab: "branding", label: "Nav Link 3 (Specialties)", required: true, min: 2, max: 30 },
  navFaqLabel: { tab: "branding", label: "Nav Link 4 (FAQ)", required: true, min: 2, max: 30 },

  eyebrow: { tab: "hero", label: "Hero Eyebrow Badge", required: true, min: 3, max: 150 },
  headline: { tab: "hero", label: "Main Hero Headline", required: true, min: 5, max: 180 },
  subtitle: { tab: "hero", label: "Hero Subtext", required: true, min: 15, max: 600 },
  heroDemoCtaText: { tab: "hero", label: "Hero Primary Demo Button", required: true, min: 2, max: 40 },
  primaryCtaText: { tab: "hero", label: "Hero Explore Button", required: true, min: 2, max: 50 },
  orbImageUrl: { tab: "hero", label: "Hero Orb Center Image URL", required: false, max: 500, isImageUrl: true },
  orbBadgeTopTitle: { tab: "hero", label: "Orb Top Badge Title", required: true, min: 2, max: 40 },
  orbBadgeTopSub: { tab: "hero", label: "Orb Top Badge Subtitle", required: true, min: 2, max: 50 },
  orbBadgeBottomTitle: { tab: "hero", label: "Orb Bottom Badge Title", required: true, min: 2, max: 40 },
  orbBadgeBottomSub: { tab: "hero", label: "Orb Bottom Badge Subtitle", required: true, min: 2, max: 50 },
  heroStageTitleSuffix: { tab: "hero", label: "Orb Core Fallback Title", required: true, min: 3, max: 80 },
  heroStageSubtitle: { tab: "hero", label: "Orb Core Subtitle", required: true, min: 5, max: 180 },

  modulesEyebrow: { tab: "modules", label: "Modules Eyebrow", required: true, min: 2, max: 60 },
  modulesHeading: { tab: "modules", label: "Modules Section Heading", required: true, min: 5, max: 150 },
  modulesSubtext: { tab: "modules", label: "Modules Section Subtext", required: true, min: 10, max: 350 },

  specialtiesTag: { tab: "specialties", label: "Specialties Section Tag", required: true, min: 2, max: 60 },
  specialtiesHeading: { tab: "specialties", label: "Specialties Section Heading", required: true, min: 5, max: 150 },
  specialtiesLead: { tab: "specialties", label: "Specialties Section Lead", required: true, min: 10, max: 350 },

  faqTag: { tab: "faq", label: "FAQ Section Tag", required: true, min: 2, max: 60 },
  faqHeading: { tab: "faq", label: "FAQ Section Heading", required: true, min: 5, max: 150 },
  faqLead: { tab: "faq", label: "FAQ Section Description", required: true, min: 10, max: 350 },
  faqHighlightsTitle: { tab: "faq", label: "FAQ Highlights Heading", required: true, min: 3, max: 80 },

  demoTag: { tab: "contact", label: "Demo Section Tag", required: true, min: 2, max: 60 },
  demoHeading: { tab: "contact", label: "Demo Section Heading", required: false, min: 5, max: 150 },
  demoLead: { tab: "contact", label: "Demo Section Description", required: true, min: 10, max: 400 },
  demoFormTitle: { tab: "contact", label: "Demo Form Card Title", required: true, min: 2, max: 80 },
  demoFormSubtitle: { tab: "contact", label: "Demo Form Card Subtitle", required: false, min: 5, max: 180 },
  whatsappNumber: { tab: "contact", label: "WhatsApp Consultation Number", required: false, max: 20, isSinglePhone: true },
  whatsappMessage: { tab: "contact", label: "WhatsApp Greeting Message", required: false, max: 300 },
  contactPhone: { tab: "contact", label: "Onboarding Helpline Phone", required: false, max: 50, isPhoneList: true },
  contactEmail: { tab: "contact", label: "Onboarding Desk Email", required: false, max: 150, isEmail: true },
  contactAddress: { tab: "contact", label: "Registered / Office Address", required: false, min: 5, max: 300 },
  officeHours: { tab: "contact", label: "Support Desk Hours", required: false, min: 4, max: 120 },
  footerTagline: { tab: "contact", label: "Footer Tagline", required: true, min: 15, max: 400 },
  footerCopyrightNote: { tab: "contact", label: "Footer Copyright Suffix", required: true, min: 2, max: 120 },
};

for (const mod of MODULE_ORDER) {
  CORE_FIELD_RULES[`${mod.key}Title`] = { tab: "modules", label: `${mod.label} — Tab Title`, required: true, min: 2, max: 60 };
  CORE_FIELD_RULES[`${mod.key}Headline`] = { tab: "modules", label: `${mod.label} — Headline`, required: true, min: 5, max: 160 };
  CORE_FIELD_RULES[`${mod.key}Desc`] = { tab: "modules", label: `${mod.label} — Summary`, required: true, min: 10, max: 350 };
  CORE_FIELD_RULES[`${mod.key}StageTitle`] = { tab: "modules", label: `${mod.label} — Stage Title`, required: true, min: 3, max: 80 };
  CORE_FIELD_RULES[`${mod.key}StageNote`] = { tab: "modules", label: `${mod.label} — Stage Note`, required: true, min: 5, max: 200 };
}

const TAB_FIELD_KEYS = {
  branding: [
    "brandName",
    "brandBadge",
    "brandLogoUrl",
    "demoButtonText",
    "portalButtonText",
    "navOverviewLabel",
    "navModulesLabel",
    "navSpecialtiesLabel",
    "navFaqLabel",
  ],
  hero: [
    "eyebrow",
    "headline",
    "subtitle",
    "heroDemoCtaText",
    "primaryCtaText",
    "heroBullets",
    "orbImageUrl",
    "orbBadgeTopTitle",
    "orbBadgeTopSub",
    "orbBadgeBottomTitle",
    "orbBadgeBottomSub",
    "heroStageTitleSuffix",
    "heroStageSubtitle",
    "highlightsStrip",
  ],
  modules: [
    "modulesEyebrow",
    "modulesHeading",
    "modulesSubtext",
    ...MODULE_ORDER.flatMap((m) => [
      `${m.key}Title`,
      `${m.key}Headline`,
      `${m.key}Desc`,
      `${m.key}Bullets`,
      `${m.key}StageTitle`,
      `${m.key}StageNote`,
    ]),
  ],
  specialties: ["specialtiesTag", "specialtiesHeading", "specialtiesLead", "specialties"],
  faq: ["faqTag", "faqHeading", "faqLead", "faqHighlightsTitle", "faqHighlights", "faqs"],
  contact: [
    "demoTag",
    "demoHeading",
    "demoLead",
    "walkthroughPoints",
    "demoFormTitle",
    "demoFormSubtitle",
    "whatsappNumber",
    "whatsappMessage",
    "contactPhone",
    "contactEmail",
    "contactAddress",
    "officeHours",
    "footerTagline",
    "footerCopyrightNote",
  ],
};

export function buildFormStateFromNormalized(norm) {
  const n = norm || DEFAULT_SAAS_LANDING_CONFIG;
  const rawSpec = n.specialtiesSection?.items || DEFAULT_SAAS_LANDING_CONFIG.specialtiesSection.items;
  const faqS = n.faqSection || DEFAULT_SAAS_LANDING_CONFIG.faqSection;
  const mod = n.modules || DEFAULT_SAAS_LANDING_CONFIG.modules;
  const c = n.contact || DEFAULT_SAAS_LANDING_CONFIG.contact;

  const heroBullets =
    Array.isArray(n.hero?.trustBullets) && n.hero.trustBullets.length > 0
      ? [...n.hero.trustBullets]
      : [...DEFAULT_SAAS_LANDING_CONFIG.hero.trustBullets];

  const faqHighlights =
    Array.isArray(faqS.highlights) && faqS.highlights.length > 0
      ? [...faqS.highlights]
      : [...DEFAULT_SAAS_LANDING_CONFIG.faqSection.highlights];

  const walkthroughPoints =
    Array.isArray(c.walkthroughPoints) && c.walkthroughPoints.length > 0
      ? [...c.walkthroughPoints]
      : [...DEFAULT_SAAS_LANDING_CONFIG.contact.walkthroughPoints];

  const state = {
    brandName: n.brandName,
    brandBadge: n.brandBadge,
    brandLogoUrl: n.brandLogoUrl,
    portalButtonText: n.portalButtonText,
    demoButtonText: n.demoButtonText,
    navOverviewLabel: n.navLabels?.overview || "Overview",
    navModulesLabel: n.navLabels?.modules || "College Modules",
    navSpecialtiesLabel: n.navLabels?.specialties || "Specialties",
    navFaqLabel: n.navLabels?.faq || "FAQ",

    eyebrow: n.hero.badge,
    headline: n.hero.headline,
    subtitle: n.hero.subtext,
    heroDemoCtaText: n.hero.demoCtaText || "Book a Demo",
    primaryCtaText: n.hero.ctaText,
    heroBullets,
    orbImageUrl: n.hero.orbImageUrl ?? "",
    orbBadgeTopTitle: n.hero.orbBadgeTopTitle || DEFAULT_SAAS_LANDING_CONFIG.hero.orbBadgeTopTitle,
    orbBadgeTopSub: n.hero.orbBadgeTopSub || DEFAULT_SAAS_LANDING_CONFIG.hero.orbBadgeTopSub,
    orbBadgeBottomTitle: n.hero.orbBadgeBottomTitle || DEFAULT_SAAS_LANDING_CONFIG.hero.orbBadgeBottomTitle,
    orbBadgeBottomSub: n.hero.orbBadgeBottomSub || DEFAULT_SAAS_LANDING_CONFIG.hero.orbBadgeBottomSub,
    heroStageTitleSuffix: n.hero.stageTitleSuffix || DEFAULT_SAAS_LANDING_CONFIG.hero.stageTitleSuffix,
    heroStageSubtitle: n.hero.stageSubtitle || DEFAULT_SAAS_LANDING_CONFIG.hero.stageSubtitle,
    highlightsStrip: (
      Array.isArray(n.hero.highlightsStrip) && n.hero.highlightsStrip.length > 0
        ? n.hero.highlightsStrip
        : DEFAULT_SAAS_LANDING_CONFIG.hero.highlightsStrip
    ).map((h, idx) => ({
      id: h?.id || `hl-${idx + 1}`,
      title: String(h?.title || ""),
      subtitle: String(h?.subtitle || ""),
    })),

    modulesEyebrow: mod.eyebrow || DEFAULT_SAAS_LANDING_CONFIG.modules.eyebrow,
    modulesHeading: mod.heading || DEFAULT_SAAS_LANDING_CONFIG.modules.heading,
    modulesSubtext: mod.subtext || DEFAULT_SAAS_LANDING_CONFIG.modules.subtext,

    specialtiesTag: n.specialtiesSection?.tag || DEFAULT_SAAS_LANDING_CONFIG.specialtiesSection.tag,
    specialtiesHeading: n.specialtiesSection?.heading || DEFAULT_SAAS_LANDING_CONFIG.specialtiesSection.heading,
    specialtiesLead: n.specialtiesSection?.lead || DEFAULT_SAAS_LANDING_CONFIG.specialtiesSection.lead,
    specialties: rawSpec.map((item, idx) => ({
      id: item?.id || `spec-${idx + 1}`,
      tag: item?.tag || "",
      title: item?.title || "",
      description: item?.description || "",
    })),

    faqTag: faqS.tag || DEFAULT_SAAS_LANDING_CONFIG.faqSection.tag,
    faqHeading: faqS.heading || DEFAULT_SAAS_LANDING_CONFIG.faqSection.heading,
    faqLead: faqS.lead || DEFAULT_SAAS_LANDING_CONFIG.faqSection.lead,
    faqHighlightsTitle: faqS.highlightsTitle || DEFAULT_SAAS_LANDING_CONFIG.faqSection.highlightsTitle,
    faqHighlights,
    faqs: (Array.isArray(n.faqs) && n.faqs.length > 0 ? n.faqs : DEFAULT_SAAS_LANDING_CONFIG.faqs).map(
      (f, idx) => ({
        id: f?.id || String(idx + 1),
        question: f?.question || "",
        answer: f?.answer || "",
      })
    ),

    demoTag: c.demoTag || DEFAULT_SAAS_LANDING_CONFIG.contact.demoTag,
    demoHeading: c.demoHeading || "",
    demoLead: c.demoLead || DEFAULT_SAAS_LANDING_CONFIG.contact.demoLead,
    walkthroughPoints,
    demoFormTitle: c.demoFormTitle || DEFAULT_SAAS_LANDING_CONFIG.contact.demoFormTitle,
    demoFormSubtitle: c.demoFormSubtitle || "",
    contactPhone: c.helpline || "",
    contactEmail: c.email || "",
    whatsappNumber: c.whatsappNumber ?? DEFAULT_SAAS_LANDING_CONFIG.contact.whatsappNumber,
    whatsappMessage: c.whatsappMessage ?? DEFAULT_SAAS_LANDING_CONFIG.contact.whatsappMessage,
    contactAddress: c.address || "",
    officeHours: c.hours || "",

    footerTagline: n.footer?.tagline || DEFAULT_SAAS_LANDING_CONFIG.footer.tagline,
    footerCopyrightNote: n.footer?.copyrightNote || DEFAULT_SAAS_LANDING_CONFIG.footer.copyrightNote,

    customItems: {
      hero: n.customItems?.hero || [],
      modules: n.customItems?.modules || [],
      specialties: n.customItems?.specialties || [],
      faq: n.customItems?.faq || [],
      contact: n.customItems?.contact || [],
    },
  };

  for (const m of MODULE_ORDER) {
    state[`${m.key}Title`] = mod[`${m.key}Title`] || DEFAULT_SAAS_LANDING_CONFIG.modules[`${m.key}Title`];
    state[`${m.key}Headline`] = mod[`${m.key}Headline`] || DEFAULT_SAAS_LANDING_CONFIG.modules[`${m.key}Headline`];
    state[`${m.key}Desc`] = mod[`${m.key}Desc`] || DEFAULT_SAAS_LANDING_CONFIG.modules[`${m.key}Desc`];
    state[`${m.key}Bullets`] =
      Array.isArray(mod[`${m.key}Bullets`]) && mod[`${m.key}Bullets`].length > 0
        ? [...mod[`${m.key}Bullets`]]
        : [...DEFAULT_SAAS_LANDING_CONFIG.modules[`${m.key}Bullets`]];
    state[`${m.key}StageTitle`] = mod[`${m.key}StageTitle`] || DEFAULT_SAAS_LANDING_CONFIG.modules[`${m.key}StageTitle`];
    state[`${m.key}StageNote`] = mod[`${m.key}StageNote`] || DEFAULT_SAAS_LANDING_CONFIG.modules[`${m.key}StageNote`];
  }

  return state;
}

export function buildInitialFormState() {
  return buildFormStateFromNormalized(DEFAULT_SAAS_LANDING_CONFIG);
}

export function mapApiDataToFormState(data) {
  return buildFormStateFromNormalized(normalizeSaasLandingConfig(data));
}

export function resetTabDefaults(currentConfig, tabId) {
  const defaults = buildInitialFormState();
  const keys = TAB_FIELD_KEYS[tabId] || [];
  const next = { ...currentConfig };
  keys.forEach((k) => {
    next[k] = Array.isArray(defaults[k]) ? structuredClone(defaults[k]) : defaults[k];
  });
  if (next.customItems && Object.prototype.hasOwnProperty.call(next.customItems, tabId)) {
    next.customItems = { ...next.customItems, [tabId]: [] };
  }
  return next;
}

function validatePhoneNumberSegment(raw) {
  const segment = raw.trim();
  if (!segment || !PHONE_CHARS_REGEX.test(segment)) return false;
  const digits = segment.replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15;
}

export function validateCoreField(name, rawValue, allConfig) {
  const rule = CORE_FIELD_RULES[name];
  if (!rule) return "";
  const val = String(rawValue ?? "").trim();

  if (rule.required && !val) return `${rule.label} is required.`;
  if (!val) return "";
  if (rule.min && val.length < rule.min) return `${rule.label} must be at least ${rule.min} characters.`;
  if (rule.max && val.length > rule.max) return `${rule.label} must not exceed ${rule.max} characters.`;

  if (rule.isEmail && !EMAIL_REGEX.test(val)) {
    return "Enter a valid email address (e.g., onboarding@college.edu).";
  }
  if (rule.isPhoneList) {
    const parts = val.split(/[/,]/).map((p) => p.trim()).filter(Boolean);
    if (parts.length === 0 || !parts.every(validatePhoneNumberSegment)) {
      return "Enter valid 10–15 digit phone number(s) separated by / if needed.";
    }
  }
  if (rule.isSinglePhone && !validatePhoneNumberSegment(val)) {
    return "Enter a valid 10–15 digit WhatsApp number (e.g., +91 9908364909).";
  }
  if (rule.isImageUrl && !IMAGE_URL_REGEX.test(val)) {
    return "Enter a valid image URL (https://...) or upload a logo image.";
  }
  if (name === "whatsappMessage" && String(allConfig?.whatsappNumber ?? "").trim() && val.length < 5) {
    return "WhatsApp Greeting Message must be at least 5 characters when WhatsApp number is set.";
  }
  return "";
}

function validateStringList(items, { prefix, tab, label, minItems, maxItems, minLen, maxLen, moduleKey }) {
  const errors = {};
  const tabByKey = {};
  const listKey = `${prefix}_list`;
  tabByKey[listKey] = tab;

  const arr = Array.isArray(items) ? items : [];
  if (arr.length < minItems) {
    errors[listKey] = `At least ${minItems} ${label.toLowerCase()} item(s) required.`;
  } else if (arr.length > maxItems) {
    errors[listKey] = `Maximum ${maxItems} ${label.toLowerCase()} items allowed.`;
  }

  const seen = new Set();
  arr.forEach((raw, idx) => {
    const key = `${prefix}_${idx}`;
    tabByKey[key] = tab;
    const val = String(raw ?? "").trim();
    if (!val) {
      errors[key] = `${label} #${idx + 1} is required.`;
    } else if (val.length < minLen) {
      errors[key] = `${label} #${idx + 1} must be at least ${minLen} characters.`;
    } else if (val.length > maxLen) {
      errors[key] = `${label} #${idx + 1} must not exceed ${maxLen} characters.`;
    } else if (seen.has(val.toLowerCase())) {
      errors[key] = `${label} #${idx + 1} duplicates an earlier item.`;
    }
    if (val) seen.add(val.toLowerCase());
    if (moduleKey && errors[key]) tabByKey[`__mod_${key}`] = moduleKey;
  });

  return { errors, tabByKey };
}

export function validateEntireConfig(cfg) {
  const errors = {};
  const tabByKey = {};

  Object.keys(CORE_FIELD_RULES).forEach((name) => {
    tabByKey[name] = CORE_FIELD_RULES[name].tab;
    const msg = validateCoreField(name, cfg[name], cfg);
    if (msg) errors[name] = msg;
  });

  // Navigation link labels must be distinct
  const navEntries = [
    ["navOverviewLabel", cfg.navOverviewLabel],
    ["navModulesLabel", cfg.navModulesLabel],
    ["navSpecialtiesLabel", cfg.navSpecialtiesLabel],
    ["navFaqLabel", cfg.navFaqLabel],
    ["demoButtonText", cfg.demoButtonText],
  ];
  const seenNav = new Set();
  navEntries.forEach(([key, raw]) => {
    const norm = String(raw ?? "").trim().toLowerCase();
    if (!norm) return;
    if (seenNav.has(norm) && !errors[key]) {
      errors[key] = "Header navigation link labels must be unique.";
      tabByKey[key] = "branding";
    }
    seenNav.add(norm);
  });

  // Hero dynamic trust bullets (1..5)
  const heroRes = validateStringList(cfg.heroBullets, {
    prefix: "heroBullet",
    tab: "hero",
    label: "Trust Highlight",
    minItems: 1,
    maxItems: 5,
    minLen: 3,
    maxLen: 120,
  });
  Object.assign(errors, heroRes.errors);
  Object.assign(tabByKey, heroRes.tabByKey);

  // Hero green highlights strip (2..5 items)
  const hlStrip = Array.isArray(cfg.highlightsStrip) ? cfg.highlightsStrip : [];
  tabByKey.highlightsStrip_list = "hero";
  if (hlStrip.length < 2) {
    errors.highlightsStrip_list = "At least 2 highlights strip items are required.";
  } else if (hlStrip.length > 5) {
    errors.highlightsStrip_list = "Maximum 5 highlights strip items are allowed.";
  }
  hlStrip.forEach((item, idx) => {
    const tKey = `hl_${idx}_title`;
    const sKey = `hl_${idx}_sub`;
    tabByKey[tKey] = "hero";
    tabByKey[sKey] = "hero";
    const t = String(item?.title ?? "").trim();
    const s = String(item?.subtitle ?? "").trim();
    if (!t) errors[tKey] = `Highlight #${idx + 1} title is required.`;
    else if (t.length < 2 || t.length > 35) errors[tKey] = `Highlight #${idx + 1} title must be 2–35 characters.`;
    if (!s) errors[sKey] = `Highlight #${idx + 1} subtitle is required.`;
    else if (s.length < 2 || s.length > 55) errors[sKey] = `Highlight #${idx + 1} subtitle must be 2–55 characters.`;
  });

  // Module tab uniqueness + per-module dynamic capability bullets (1..5)
  const seenModTitles = new Set();
  MODULE_ORDER.forEach(({ key }) => {
    const field = `${key}Title`;
    const norm = String(cfg[field] ?? "").trim().toLowerCase();
    if (norm) {
      if (seenModTitles.has(norm) && !errors[field]) {
        errors[field] = "Each module tab title must be unique.";
        tabByKey[field] = "modules";
      }
      seenModTitles.add(norm);
    }

    const modBulletsRes = validateStringList(cfg[`${key}Bullets`], {
      prefix: `${key}Bullet`,
      tab: "modules",
      label: "Key Capability",
      minItems: 1,
      maxItems: 5,
      minLen: 5,
      maxLen: 160,
      moduleKey: key,
    });
    Object.assign(errors, modBulletsRes.errors);
    Object.assign(tabByKey, modBulletsRes.tabByKey);
  });

  // Specialties dynamic cards (2..8)
  const specList = Array.isArray(cfg.specialties) ? cfg.specialties : [];
  tabByKey.specialties_list = "specialties";
  if (specList.length < 2) {
    errors.specialties_list = "At least 2 specialty cards are required.";
  } else if (specList.length > 8) {
    errors.specialties_list = "Maximum 8 specialty cards are allowed.";
  }
  const seenSpecTitles = new Set();
  specList.forEach((spec, idx) => {
    const tKey = `spec_${idx}_tag`;
    const titleKey = `spec_${idx}_title`;
    const dKey = `spec_${idx}_desc`;
    tabByKey[tKey] = "specialties";
    tabByKey[titleKey] = "specialties";
    tabByKey[dKey] = "specialties";

    const tag = String(spec?.tag ?? "").trim();
    const title = String(spec?.title ?? "").trim();
    const desc = String(spec?.description ?? "").trim();

    if (!tag) errors[tKey] = `Specialty #${idx + 1} tag is required.`;
    else if (tag.length < 2) errors[tKey] = `Specialty #${idx + 1} tag must be at least 2 characters.`;
    else if (tag.length > 30) errors[tKey] = `Specialty #${idx + 1} tag must not exceed 30 characters.`;

    if (!title) errors[titleKey] = `Specialty #${idx + 1} title is required.`;
    else if (title.length < 4) errors[titleKey] = `Specialty #${idx + 1} title must be at least 4 characters.`;
    else if (title.length > 100) errors[titleKey] = `Specialty #${idx + 1} title must not exceed 100 characters.`;
    else if (seenSpecTitles.has(title.toLowerCase())) {
      errors[titleKey] = `Specialty #${idx + 1} duplicates an earlier title.`;
    }
    if (title) seenSpecTitles.add(title.toLowerCase());

    if (!desc) errors[dKey] = `Specialty #${idx + 1} description is required.`;
    else if (desc.length < 10) errors[dKey] = `Specialty #${idx + 1} description must be at least 10 characters.`;
    else if (desc.length > 320) errors[dKey] = `Specialty #${idx + 1} description must not exceed 320 characters.`;
  });

  // FAQ highlights (1..6)
  const faqHlRes = validateStringList(cfg.faqHighlights, {
    prefix: "faqHighlight",
    tab: "faq",
    label: "FAQ Highlight",
    minItems: 1,
    maxItems: 6,
    minLen: 3,
    maxLen: 120,
  });
  Object.assign(errors, faqHlRes.errors);
  Object.assign(tabByKey, faqHlRes.tabByKey);

  // FAQs validation (1..25, unique questions)
  const faqs = cfg.faqs || [];
  tabByKey.faq_list = "faq";
  if (faqs.length === 0) {
    errors.faq_list = "At least one FAQ question is required.";
  } else if (faqs.length > 25) {
    errors.faq_list = "Maximum 25 FAQ questions are allowed.";
  }

  const seenFaqQ = new Set();
  faqs.forEach((faq, idx) => {
    const qKey = `faq_${idx}_question`;
    const aKey = `faq_${idx}_answer`;
    tabByKey[qKey] = "faq";
    tabByKey[aKey] = "faq";
    const q = String(faq?.question ?? "").trim();
    const a = String(faq?.answer ?? "").trim();

    if (!q) errors[qKey] = `FAQ #${idx + 1} question is required.`;
    else if (q.length < 5) errors[qKey] = `FAQ #${idx + 1} question must be at least 5 characters.`;
    else if (q.length > 250) errors[qKey] = `FAQ #${idx + 1} question must not exceed 250 characters.`;
    else if (seenFaqQ.has(q.toLowerCase())) {
      errors[qKey] = `FAQ #${idx + 1} duplicates an earlier question.`;
    }
    if (q) seenFaqQ.add(q.toLowerCase());

    if (!a) errors[aKey] = `FAQ #${idx + 1} answer is required.`;
    else if (a.length < 10) errors[aKey] = `FAQ #${idx + 1} answer must be at least 10 characters.`;
    else if (a.length > 1200) errors[aKey] = `FAQ #${idx + 1} answer must not exceed 1200 characters.`;
  });

  // Walkthrough checklist points (1..6)
  const walkRes = validateStringList(cfg.walkthroughPoints, {
    prefix: "walkthroughPoint",
    tab: "contact",
    label: "Walkthrough Point",
    minItems: 1,
    maxItems: 6,
    minLen: 3,
    maxLen: 140,
  });
  Object.assign(errors, walkRes.errors);
  Object.assign(tabByKey, walkRes.tabByKey);

  // Cross-field contact validation: WhatsApp message + at least one direct contact channel
  const waNum = String(cfg.whatsappNumber ?? "").trim();
  const cPhone = String(cfg.contactPhone ?? "").trim();
  const cEmail = String(cfg.contactEmail ?? "").trim();

  if (waNum) {
    const msg = String(cfg.whatsappMessage ?? "").trim();
    if (!msg) {
      errors.whatsappMessage = "WhatsApp Greeting Message is required when a WhatsApp number is configured.";
      tabByKey.whatsappMessage = "contact";
    } else if (msg.length < 5) {
      errors.whatsappMessage = "WhatsApp Greeting Message must be at least 5 characters.";
      tabByKey.whatsappMessage = "contact";
    }
  }

  if (!waNum && !cPhone && !cEmail) {
    errors.whatsappNumber = "Provide at least one contact method (WhatsApp number, helpline phone, or email).";
    tabByKey.whatsappNumber = "contact";
  }

  // Custom dynamic elements validation
  ["hero", "modules", "specialties", "faq", "contact"].forEach((sectionId) => {
    const sectionItems = cfg.customItems?.[sectionId] || [];
    sectionItems.forEach((item, idx) => {
      const labelKey = `custom_${sectionId}_${idx}_label`;
      const valKey = `custom_${sectionId}_${idx}_value`;
      tabByKey[labelKey] = sectionId;
      tabByKey[valKey] = sectionId;
      const lbl = String(item?.label ?? "").trim();
      const val = String(item?.value ?? "").trim();

      if (!lbl) errors[labelKey] = "Title / Label is required.";
      else if (lbl.length < 2) errors[labelKey] = "Title / Label must be at least 2 characters.";
      else if (lbl.length > 100) errors[labelKey] = "Title / Label must not exceed 100 characters.";

      if (item?.type === "image") {
        if (!val) errors[valKey] = "Provide a valid photo URL or upload an image.";
        else if (val.length > 500) errors[valKey] = "Photo URL must not exceed 500 characters.";
        else if (!IMAGE_URL_REGEX.test(val)) errors[valKey] = "Enter a valid image URL (https://...) or upload a photo.";
      } else if (item?.type === "message") {
        if (!val) errors[valKey] = "Description / Message Content is required.";
        else if (val.length < 5) errors[valKey] = "Description must be at least 5 characters.";
        else if (val.length > 1000) errors[valKey] = "Description must not exceed 1000 characters.";
      } else {
        if (!val) errors[valKey] = "Field Value / Content is required.";
        else if (val.length > 250) errors[valKey] = "Field Value must not exceed 250 characters.";
      }
    });
  });

  return { errors, tabByKey };
}

export function buildSavePayload(config) {
  const modulesPayload = {
    eyebrow: config.modulesEyebrow.trim(),
    heading: config.modulesHeading.trim(),
    subtext: config.modulesSubtext.trim(),
  };
  MODULE_ORDER.forEach(({ key }) => {
    modulesPayload[`${key}Title`] = config[`${key}Title`].trim();
    modulesPayload[`${key}Headline`] = config[`${key}Headline`].trim();
    modulesPayload[`${key}Desc`] = config[`${key}Desc`].trim();
    modulesPayload[`${key}Bullets`] = (config[`${key}Bullets`] || [])
      .map((b) => String(b ?? "").trim())
      .filter(Boolean);
    modulesPayload[`${key}StageTitle`] = config[`${key}StageTitle`].trim();
    modulesPayload[`${key}StageNote`] = config[`${key}StageNote`].trim();
  });

  const fullPlatformConfig = {
    brandName: config.brandName.trim() || "CMS Central",
    brandBadge: config.brandBadge.trim(),
    brandLogoUrl: config.brandLogoUrl.trim(),
    portalButtonText: config.portalButtonText.trim() || "Login",
    demoButtonText: config.demoButtonText.trim() || "Book a Demo",
    navLabels: {
      overview: config.navOverviewLabel.trim(),
      modules: config.navModulesLabel.trim(),
      specialties: config.navSpecialtiesLabel.trim(),
      faq: config.navFaqLabel.trim(),
    },
    hero: {
      badge: config.eyebrow.trim(),
      headline: config.headline.trim(),
      subtext: config.subtitle.trim(),
      demoCtaText: config.heroDemoCtaText.trim(),
      ctaText: config.primaryCtaText.trim(),
      trustBullets: (config.heroBullets || []).map((b) => String(b ?? "").trim()).filter(Boolean),
      orbImageUrl: String(config.orbImageUrl ?? "").trim(),
      orbBadgeTopTitle: String(config.orbBadgeTopTitle ?? "").trim(),
      orbBadgeTopSub: String(config.orbBadgeTopSub ?? "").trim(),
      orbBadgeBottomTitle: String(config.orbBadgeBottomTitle ?? "").trim(),
      orbBadgeBottomSub: String(config.orbBadgeBottomSub ?? "").trim(),
      stageTitleSuffix: config.heroStageTitleSuffix.trim(),
      stageSubtitle: config.heroStageSubtitle.trim(),
      highlightsStrip: (config.highlightsStrip || []).map((item, idx) => ({
        id: item.id || `hl-${idx + 1}`,
        title: String(item.title ?? "").trim(),
        subtitle: String(item.subtitle ?? "").trim(),
      })),
    },
    modules: modulesPayload,
    specialtiesSection: {
      tag: config.specialtiesTag.trim(),
      heading: config.specialtiesHeading.trim(),
      lead: config.specialtiesLead.trim(),
      items: (config.specialties || []).map((item, idx) => ({
        id: item.id || `spec-${idx + 1}`,
        tag: String(item.tag ?? "").trim(),
        title: String(item.title ?? "").trim(),
        description: String(item.description ?? "").trim(),
      })),
    },
    faqSection: {
      tag: config.faqTag.trim(),
      heading: config.faqHeading.trim(),
      lead: config.faqLead.trim(),
      highlightsTitle: config.faqHighlightsTitle.trim(),
      highlights: (config.faqHighlights || []).map((h) => String(h ?? "").trim()).filter(Boolean),
    },
    faqs: config.faqs.map((f, idx) => ({
      id: f.id || String(idx + 1),
      question: f.question.trim(),
      answer: f.answer.trim(),
    })),
    contact: {
      demoTag: config.demoTag.trim(),
      demoHeading: config.demoHeading.trim(),
      demoLead: config.demoLead.trim(),
      walkthroughPoints: (config.walkthroughPoints || [])
        .map((p) => String(p ?? "").trim())
        .filter(Boolean),
      demoFormTitle: config.demoFormTitle.trim(),
      demoFormSubtitle: config.demoFormSubtitle.trim(),
      helpline: config.contactPhone.trim(),
      email: config.contactEmail.trim(),
      whatsappNumber: config.whatsappNumber.trim(),
      whatsappMessage: config.whatsappMessage.trim(),
      address: config.contactAddress.trim(),
      hours: config.officeHours.trim(),
    },
    footer: {
      tagline: config.footerTagline.trim(),
      copyrightNote: config.footerCopyrightNote.trim(),
    },
    customItems: {
      hero: config.customItems?.hero || [],
      modules: config.customItems?.modules || [],
      specialties: config.customItems?.specialties || [],
      faq: config.customItems?.faq || [],
      contact: config.customItems?.contact || [],
    },
  };

  return {
    campusId: 1,
    collegeName: config.brandName.trim() || "CMS Central",
    landingBadge: config.eyebrow.trim(),
    landingHeadline: config.headline.trim(),
    landingDescription: config.subtitle.trim(),
    footerDescription: config.footerTagline.trim(),
    headerLogo: config.brandLogoUrl.trim(),
    heroImage: String(config.orbImageUrl ?? "").trim(),
    contactEmail: config.contactEmail.trim(),
    contactPhone: config.contactPhone.trim(),
    contactAddress: config.contactAddress.trim(),
    officeHours: config.officeHours.trim(),
    headerBrandJson: JSON.stringify(fullPlatformConfig),
  };
}
