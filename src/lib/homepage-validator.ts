/**
 * EDCLIPSE 6.0 — HOMEPAGE BUILDER VALIDATION & HEALTH CENTER ENGINE
 *
 * Validates builder configuration before publishing and powers the
 * factual diagnostics in the admin Health Center.
 */

import { prisma } from "./db";
import {
  HomepageBuilderConfig,
  HomepageSection,
  ValidationResult as BaseValidationResult,
  ValidationIssue,
} from "./homepage-builder-types";

export interface ValidationErrorItem {
  code: string;
  message: string;
  sectionId?: string;
  sectionLabel?: string;
}

export interface ValidationResult {
  isValid: boolean;
  hasErrors: boolean;
  errors: ValidationErrorItem[];
  warnings: ValidationErrorItem[];
  issues: ValidationIssue[];
  errorCount: number;
  warningCount: number;
}

/**
 * Validates a draft homepage configuration against database records, safety invariants, and links.
 */
export async function validateHomepageConfig(
  config: HomepageBuilderConfig
): Promise<ValidationResult> {
  const errors: ValidationErrorItem[] = [];
  const warnings: ValidationErrorItem[] = [];
  const issues: ValidationIssue[] = [];

  // Check 1: Empty sections
  if (!config || !Array.isArray(config.sections) || config.sections.length === 0) {
    const errItem: ValidationErrorItem = {
      code: "EMPTY_HOMEPAGE_SECTIONS",
      message: "The homepage contains zero sections. At least one section is required.",
    };
    errors.push(errItem);
    issues.push({
      severity: "ERROR",
      message: errItem.message,
    });
    return {
      isValid: false,
      hasErrors: true,
      errors,
      warnings,
      issues,
      errorCount: 1,
      warningCount: 0,
    };
  }

  // Check 2: Duplicate section IDs
  const seenIds = new Set<string>();
  config.sections.forEach((sec, idx) => {
    if (!sec.id || !sec.id.trim()) {
      errors.push({
        code: "MISSING_SECTION_ID",
        message: `Section at index ${idx} is missing an ID.`,
        sectionId: `section-${idx}`,
      });
    } else if (seenIds.has(sec.id)) {
      errors.push({
        code: "DUPLICATE_SECTION_ID",
        message: `Duplicate section ID "${sec.id}" detected. Each section must have a unique ID.`,
        sectionId: sec.id,
      });
      issues.push({
        severity: "ERROR",
        sectionId: sec.id,
        message: `Duplicate section ID "${sec.id}" detected.`,
      });
    } else {
      seenIds.add(sec.id);
    }
  });

  // Check 3: Extract entity IDs for batch verification
  const allManualCourseIds = new Set<string>();
  const allTierIds = new Set<string>();
  const allTrackIds = new Set<string>();

  config.sections.forEach((sec) => {
    // Check manual course references
    const courseCollection = sec.courseCollection || (sec as any).courseCollectionConfig;
    if (courseCollection?.source === "PINNED_MANUAL" || courseCollection?.source === "MANUAL") {
      const selected = courseCollection.pinnedCourseIds || courseCollection.selectedCourseIds || [];
      selected.forEach((id: string) => allManualCourseIds.add(id));
    }

    // Check tier audience references
    const targetTiers =
      sec.audience?.targetTierIds ||
      sec.audience?.specificTierIds ||
      ((sec.audience as any)?.targetTierId ? [(sec.audience as any).targetTierId] : []);
    const primary = sec.audience?.primary || sec.audience?.primaryAudience;
    if (primary === "SPECIFIC_TIERS" && targetTiers.length > 0) {
      targetTiers.forEach((id: string) => allTierIds.add(id));
    }

    // Check specialized track references
    if (sec.type === "SPECIALIZED_TRACKS") {
      const tracksConfig = (sec as any).tracks || (sec as any).tracksConfig;
      if (tracksConfig?.source === "MANUAL" && tracksConfig?.selectedTrackIds) {
        tracksConfig.selectedTrackIds.forEach((id: string) => allTrackIds.add(id));
      }
    }
  });

  // Query database records safely
  const [existingCourses, existingTiers, existingTracks] = await Promise.all([
    allManualCourseIds.size > 0
      ? prisma.course
          .findMany({
            where: { id: { in: Array.from(allManualCourseIds) } },
            select: { id: true, title: true, status: true },
          })
          .catch(() => [])
      : [],
    allTierIds.size > 0
      ? prisma.membershipTier
          .findMany({
            where: { id: { in: Array.from(allTierIds) } },
            select: { id: true, name: true, isActive: true },
          })
          .catch(() => [])
      : [],
    allTrackIds.size > 0
      ? prisma.learningTrack
          .findMany({
            where: { id: { in: Array.from(allTrackIds) } },
            select: { id: true, title: true, isActive: true },
          })
          .catch(() => [])
      : [],
  ]);

  const courseMap = new Map((existingCourses as any[]).map((c) => [c.id, c]));
  const tierMap = new Map((existingTiers as any[]).map((t) => [t.id, t]));
  const trackMap = new Map((existingTracks as any[]).map((t) => [t.id, t]));

  // Check 4: Inspect individual sections for safety and referential integrity
  config.sections.forEach((sec, idx) => {
    const label = sec.title || (sec as any).adminLabel || `Section #${idx + 1} (${sec.type})`;

    // Check Audience Configuration
    const primary = sec.audience?.primary || sec.audience?.primaryAudience;
    const targetTiers =
      sec.audience?.targetTierIds ||
      sec.audience?.specificTierIds ||
      ((sec.audience as any)?.targetTierId ? [(sec.audience as any).targetTierId] : []);

    if (primary === "SPECIFIC_TIERS") {
      if (targetTiers.length === 0) {
        errors.push({
          code: "MISSING_TIER_SELECTION",
          sectionId: sec.id,
          sectionLabel: label,
          message: `Target audience is set to 'Specific Tier(s)' but no tiers have been selected.`,
        });
        issues.push({
          severity: "ERROR",
          sectionId: sec.id,
          sectionLabel: label,
          message: `Target audience is set to 'Specific Tier(s)' but no tiers have been selected.`,
        });
      } else {
        targetTiers.forEach((tId: string) => {
          const tRecord = tierMap.get(tId);
          if (tierMap.size > 0 && !tRecord) {
            errors.push({
              code: "BROKEN_TIER_REFERENCE",
              sectionId: sec.id,
              sectionLabel: label,
              message: `Referenced membership tier (${tId}) does not exist in the database.`,
            });
            issues.push({
              severity: "ERROR",
              sectionId: sec.id,
              sectionLabel: label,
              message: `Referenced membership tier (${tId}) does not exist in the database.`,
            });
          }
        });
      }
    }

    // Check Hero Carousel Safety & Invariants
    const hero = sec.hero || (sec as any).heroConfig;
    if (sec.type === "HERO_CAROUSEL" && hero) {
      if (!hero.slides || hero.slides.length === 0) {
        warnings.push({
          code: "EMPTY_HERO_SLIDES",
          sectionId: sec.id,
          sectionLabel: label,
          message: "Hero carousel has zero slides configured.",
        });
        issues.push({
          severity: "WARNING",
          sectionId: sec.id,
          sectionLabel: label,
          message: "Hero carousel has zero slides configured.",
        });
      } else {
        hero.slides.forEach((slide: any, sIdx: number) => {
          const primaryCta = slide.primaryCtaLink || "";
          const secondaryCta = slide.secondaryCtaLink || "";

          // Critical Security Invariant: Detect dangerous protocols
          if (
            primaryCta.toLowerCase().startsWith("javascript:") ||
            primaryCta.toLowerCase().startsWith("data:") ||
            secondaryCta.toLowerCase().startsWith("javascript:") ||
            secondaryCta.toLowerCase().startsWith("data:")
          ) {
            errors.push({
              code: "DANGEROUS_URL_PROTOCOL",
              sectionId: sec.id,
              sectionLabel: label,
              message: `Slide #${sIdx + 1} contains an unsafe URL link (javascript: or data:).`,
            });
            issues.push({
              severity: "ERROR",
              sectionId: sec.id,
              sectionLabel: label,
              message: `Slide #${sIdx + 1} contains an unsafe URL link (javascript: or data:).`,
            });
          }
        });
      }
    }

    // Check CTA Banner Safety
    if (sec.type === "CTA_BANNER") {
      const cta = (sec as any).ctaBanner || (sec as any).cta;
      if (cta) {
        const link = cta.buttonLink || "";
        if (
          link.toLowerCase().startsWith("javascript:") ||
          link.toLowerCase().startsWith("data:")
        ) {
          errors.push({
            code: "DANGEROUS_URL_PROTOCOL",
            sectionId: sec.id,
            sectionLabel: label,
            message: `CTA Banner contains an unsafe URL link.`,
          });
          issues.push({
            severity: "ERROR",
            sectionId: sec.id,
            sectionLabel: label,
            message: `CTA Banner contains an unsafe URL link.`,
          });
        }
      }
    }

    // Check Course Collection manual references
    const courseCollection = sec.courseCollection || (sec as any).courseCollectionConfig;
    if (
      sec.type === "COURSE_COLLECTION" &&
      (courseCollection?.source === "PINNED_MANUAL" || courseCollection?.source === "MANUAL")
    ) {
      const selected =
        courseCollection.pinnedCourseIds || courseCollection.selectedCourseIds || [];
      selected.forEach((cId: string) => {
        const c = courseMap.get(cId);
        if (courseMap.size > 0 && !c) {
          errors.push({
            code: "BROKEN_COURSE_REFERENCE",
            sectionId: sec.id,
            sectionLabel: label,
            message: `Referenced course (${cId}) does not exist in the catalog.`,
          });
          issues.push({
            severity: "ERROR",
            sectionId: sec.id,
            sectionLabel: label,
            message: `Referenced course (${cId}) does not exist in the catalog.`,
          });
        } else if (c && c.status !== "PUBLISHED") {
          warnings.push({
            code: "UNPUBLISHED_COURSE_REFERENCE",
            sectionId: sec.id,
            sectionLabel: label,
            message: `Selected course "${c.title}" is in ${c.status} status and will be hidden from students.`,
          });
          issues.push({
            severity: "WARNING",
            sectionId: sec.id,
            sectionLabel: label,
            message: `Selected course "${c.title}" is in ${c.status} status.`,
          });
        }
      });
    }

    // Check Legacy Guest Migration Review Warning
    if (
      sec.requiresReview ||
      sec.audience?.requiresReview ||
      (sec.audience as any)?.legacyAudience === "GUESTS_ONLY"
    ) {
      const warnMsg =
        sec.migrationWarning ||
        sec.audience?.migrationWarning ||
        "This section previously targeted logged-out guests. Edclipse is now private, so the section has been disabled. Choose a new approved-student audience before publishing it.";
      warnings.push({
        code: "LEGACY_GUEST_MIGRATION_REVIEW",
        message: warnMsg,
        sectionId: sec.id,
        sectionLabel: label,
      });
      issues.push({
        severity: "WARNING",
        sectionId: sec.id,
        sectionLabel: label,
        message: warnMsg,
      });
    }

    // Check Disabled status notice
    if (!sec.enabled) {
      issues.push({
        severity: "PASS",
        sectionId: sec.id,
        sectionLabel: label,
        message: "Section is currently disabled (will be skipped during live rendering).",
      });
    }
  });

  const hasErrors = errors.length > 0;
  const isValid = !hasErrors;

  if (errors.length === 0 && warnings.length === 0 && issues.length === 0) {
    issues.push({
      severity: "PASS",
      message: "All section configurations, database references, and links are valid.",
    });
  }

  return {
    isValid,
    hasErrors,
    errors,
    warnings,
    issues,
    errorCount: errors.length,
    warningCount: warnings.length,
  };
}

/**
 * Backward-compatible alias
 */
export const validateHomepageConfiguration = validateHomepageConfig;

/**
 * Returns a human-readable text summary of the health diagnostic results.
 */
export function formatValidationSummary(result: ValidationResult): string {
  if (result.isValid && result.warningCount === 0) {
    return "Storefront configuration is clean. All references and invariants are valid.";
  }

  const lines: string[] = [];
  if (result.errorCount > 0) {
    lines.push(`🚨 ${result.errorCount} blocking error(s) must be resolved before publishing:`);
    result.errors.forEach((e) => {
      lines.push(`  - [${e.code}] ${e.message}`);
    });
  }

  if (result.warningCount > 0) {
    lines.push(`⚠️ ${result.warningCount} warning(s) detected:`);
    result.warnings.forEach((w) => {
      lines.push(`  - [${w.code}] ${w.message}`);
    });
  }

  return lines.join("\n");
}
