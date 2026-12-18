import React from "react";
import {
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  Building2,
  ShieldCheck,
  Users,
  ClipboardCheck,
  WalletCards,
  GraduationCap,
  Layers,
  BookOpen,
  Award,
  Bus,
} from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import cmsCentralHubImg from "@/assets/cms-central-hub.jpg";
import { DEFAULT_HERO_CONFIG } from "./saasLandingDefaults";

const HERO_TILE_FADE_CONTAINER = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.08, delayChildren: 0.05 },
  },
};

const HERO_TILE_VARIANT = {
  hidden: { opacity: 0, y: 24, scale: 0.98 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] },
  },
};

const HIGHLIGHT_ICONS = [Users, BookOpen, WalletCards, Award, Bus];

export default function SaaSHeroSection({
  onOpenDemo,
  onSelectModuleTab,
  heroConfig = {},
  modulesConfig = {},
  brandName = "CMS Central",
}) {
  const shouldReduce = useReducedMotion();

  const scrollToFunctionality = () => {
    if (onSelectModuleTab) {
      onSelectModuleTab(0);
      return;
    }
    const el = document.getElementById("functionality");
    if (el) {
      const navOffsetRaw = getComputedStyle(document.documentElement).getPropertyValue("--saas-nav-height");
      const navHeight = parseInt(navOffsetRaw, 10) || 68;
      const top = Math.max(0, Math.round((window.scrollY || 0) + el.getBoundingClientRect().top - (navHeight + 8)));
      window.scrollTo({ top, behavior: shouldReduce ? "auto" : "smooth" });
      if (typeof el.focus === "function") el.focus({ preventScroll: true });
    }
  };

  const badgeText = heroConfig.badge || DEFAULT_HERO_CONFIG.badge;
  const headlineText = heroConfig.headline || DEFAULT_HERO_CONFIG.headline;
  const subtext = heroConfig.subtext || DEFAULT_HERO_CONFIG.subtext;
  const primaryCtaText = heroConfig.ctaText || DEFAULT_HERO_CONFIG.ctaText;
  const demoCtaText = heroConfig.demoCtaText || DEFAULT_HERO_CONFIG.demoCtaText;
  const orbImageUrl = heroConfig.orbImageUrl || "";
  const orbTopTitle = heroConfig.orbBadgeTopTitle || DEFAULT_HERO_CONFIG.orbBadgeTopTitle;
  const orbTopSub = heroConfig.orbBadgeTopSub || DEFAULT_HERO_CONFIG.orbBadgeTopSub;
  const orbBotTitle = heroConfig.orbBadgeBottomTitle || DEFAULT_HERO_CONFIG.orbBadgeBottomTitle;
  const orbBotSub = heroConfig.orbBadgeBottomSub || DEFAULT_HERO_CONFIG.orbBadgeBottomSub;
  const stageTitle = heroConfig.stageTitleSuffix || DEFAULT_HERO_CONFIG.stageTitleSuffix;
  const stageSubtitle = heroConfig.stageSubtitle || DEFAULT_HERO_CONFIG.stageSubtitle;

  const rawBullets = Array.isArray(heroConfig.trustBullets)
    ? heroConfig.trustBullets.map((b) => String(b || "").trim()).filter(Boolean)
    : [];
  const trustBullets =
    rawBullets.length > 0 ? rawBullets : DEFAULT_HERO_CONFIG.trustBullets;

  const highlightsStrip =
    Array.isArray(heroConfig.highlightsStrip) && heroConfig.highlightsStrip.length > 0
      ? heroConfig.highlightsStrip
      : DEFAULT_HERO_CONFIG.highlightsStrip;

  const showcasePillars = [
    {
      num: "01",
      title: modulesConfig.module6Title || "Multi-Campus",
      desc: "Separate college branches, boards & audited access.",
      Icon: Layers,
      tabIndex: 0,
    },
    {
      num: "02",
      title: modulesConfig.module1Title || "Admissions",
      desc: "Enquiries to roll numbers & letterhead certificates.",
      Icon: ClipboardCheck,
      tabIndex: 1,
    },
    {
      num: "03",
      title: modulesConfig.module2Title || "Attendance & Staff",
      desc: "Period roll calls, onboarding, leaves & LOP payroll.",
      Icon: Users,
      tabIndex: 2,
    },
    {
      num: "04",
      title: modulesConfig.module4Title || "Fees & Accounts",
      desc: "Cash & UPI QR receipts with Accountant review queue.",
      Icon: WalletCards,
      tabIndex: 3,
    },
    {
      num: "05",
      title: modulesConfig.module3Title || "Exams & Marks",
      desc: "Timetables, hall tickets, moderation & portal results.",
      Icon: GraduationCap,
      tabIndex: 4,
    },
  ];

  return (
    <section id="overview" tabIndex={-1} className="saas-hero-wrap">
      <div className="saas-hero-banner">
        <motion.div
          className="saas-hero-copy"
          initial={shouldReduce ? false : { opacity: 0, y: 28 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: "easeOut" }}
        >
          <span className="saas-eyebrow">
            <Building2 size={15} aria-hidden="true" />
            <span>{badgeText}</span>
          </span>

          <h1 className="saas-hero-headline">{headlineText}</h1>

          <p className="saas-hero-subtext">{subtext}</p>

          <div className="saas-hero-actions">
            <motion.button
              type="button"
              onClick={onOpenDemo}
              className="saas-pill-btn"
              whileHover={shouldReduce ? {} : { scale: 1.03, y: -2 }}
              whileTap={shouldReduce ? {} : { scale: 0.98 }}
            >
              <CalendarCheck size={16} aria-hidden="true" />
              <span>{demoCtaText}</span>
            </motion.button>

            <motion.button
              type="button"
              onClick={scrollToFunctionality}
              className="saas-pill-btn is-outline"
              whileHover={shouldReduce ? {} : { scale: 1.03, y: -2 }}
              whileTap={shouldReduce ? {} : { scale: 0.98 }}
            >
              <span>{primaryCtaText}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </motion.button>
          </div>

          <div className="saas-hero-highlights">
            {trustBullets.map((bullet, idx) => (
              <span key={`${idx}-${bullet}`} className="hero-highlight-item">
                <CheckCircle2 size={15} aria-hidden="true" />
                <span>{bullet}</span>
              </span>
            ))}
          </div>
        </motion.div>

        <motion.div
          className="saas-hero-orb-wrap"
          initial={shouldReduce ? false : { opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.8, ease: "easeOut", delay: 0.12 }}
        >
          <div className="saas-hero-orb-ring-outer" aria-hidden="true" />
          <div className="saas-hero-orb-ring-inner" aria-hidden="true" />
          <div className="saas-hero-orb-aura" aria-hidden="true" />

          <div className="saas-hero-orb-core has-photo">
            <img
              src={orbImageUrl || cmsCentralHubImg}
              alt={`${brandName} — ${stageTitle}`}
              className="saas-hero-orb-img"
              loading="eager"
            />
          </div>

          <div className="saas-hero-orb-badge is-top">
            <span className="orb-badge-icon" aria-hidden="true">
              <ShieldCheck size={17} />
            </span>
            <div className="orb-badge-text">
              <strong>{orbTopTitle}</strong>
              <span>{orbTopSub}</span>
            </div>
          </div>

          <div className="saas-hero-orb-badge is-bottom">
            <span className="orb-badge-icon is-gold" aria-hidden="true">
              <Users size={17} />
            </span>
            <div className="orb-badge-text">
              <strong>{orbBotTitle}</strong>
              <span>{orbBotSub}</span>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Overlapping 5-Tile Numbered Application Capability Strip */}
      <motion.div
        className="saas-hero-feature-cards"
        aria-label="Key application modules"
        variants={HERO_TILE_FADE_CONTAINER}
        initial={shouldReduce ? "visible" : "hidden"}
        whileInView="visible"
        viewport={{ once: true, amount: 0.15 }}
      >
        {showcasePillars.map(({ num, title, desc, Icon, tabIndex }) => (
          <motion.button
            key={num}
            type="button"
            className="saas-hero-feature-tile"
            variants={HERO_TILE_VARIANT}
            onClick={() => onSelectModuleTab?.(tabIndex)}
            whileHover={shouldReduce ? {} : { y: -6 }}
            whileTap={shouldReduce ? {} : { scale: 0.985 }}
          >
            <span className="saas-hero-tile-icon" aria-hidden="true">
              <Icon size={24} />
            </span>
            <b>{num}</b>
            <h2>{title}</h2>
            <p>{desc}</p>
          </motion.button>
        ))}
      </motion.div>

      {/* Pine-Green Highlights Strip */}
      <motion.div
        className="saas-app-highlights-strip"
        aria-label="Platform highlights"
        initial={shouldReduce ? false : { opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      >
        {highlightsStrip.map((hl, idx) => {
          const Icon = HIGHLIGHT_ICONS[idx % HIGHLIGHT_ICONS.length];
          return (
            <div key={hl.id || idx} className="saas-strip-item">
              <span className="saas-strip-icon" aria-hidden="true">
                <Icon size={22} />
              </span>
              <strong>{hl.title}</strong>
              <small>{hl.subtitle}</small>
            </div>
          );
        })}
      </motion.div>
    </section>
  );
}
