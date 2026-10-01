/**
 * EDCLIPSE 6.0 — VISUAL STOREFRONT BUILDER SCHEMA & TYPE DEFINITIONS
 *
 * Mental Model: PAGE -> SECTIONS -> LAYOUT -> BLOCKS -> CONTENT
 * Strictly typed, durable, and synchronized with platform domain logic.
 */

export const BUILDER_SCHEMA_VERSION = "1.0";

export type SectionType =
  | "HERO_CAROUSEL"
  | "STATIC_HERO"
  | "SPLIT_HERO"
  | "COURSE_COLLECTION"
  | "SPECIALIZED_TRACKS"
  | "MEMBERSHIP_PROMOTION"
  | "MEMBERSHIP_COMPARISON"
  | "CURRENT_MEMBERSHIP_SUMMARY"
  | "FEATURE_GRID"
  | "RICH_TEXT"
  | "CTA_BANNER"
  | "ANNOUNCEMENT"
  | "IMAGE_BANNER"
  | "DIVIDER_SPACER"
  | "BLANK_SECTION"
  | "CUSTOM_SECTION";

export type BlockType =
  | "BADGE"
  | "HEADING"
  | "PARAGRAPH"
  | "BUTTON"
  | "BUTTON_GROUP"
  | "IMAGE"
  | "COURSE_COLLECTION"
  | "TRACK_COLLECTION"
  | "MEMBERSHIP_CTA"
  | "DIVIDER"
  | "SPACER"
  // Legacy aliases
  | "COURSE_CARD"
  | "TRACK_CARD"
  | "PRICE_BADGE"
  | "MEMBERSHIP_CHIP"
  | "SEARCH_INPUT"
  | "CATEGORY_PILL"
  | "STAT_CALLOUT";

export type LayoutPreset =
  | "ONE_COL"
  | "TWO_COL"
  | "THREE_COL"
  | "SPLIT_30_70"
  | "SPLIT_70_30"
  | "SPLIT_40_60"
  | "SPLIT_60_40";

export type ContentWidthPreset = "narrow" | "standard" | "wide" | "full";
export type ContainerWidth = "narrow" | "standard" | "wide" | "full";
export type AlignmentPreset = "left" | "center" | "right";
export type SpacingPreset = "none" | "xs" | "sm" | "md" | "lg" | "xl";
export type SpacingSize = "none" | "xs" | "sm" | "md" | "lg" | "xl";
export type BackgroundPreset = "default" | "surface" | "elevated" | "accent" | "gradient" | "transparent";
export type BorderPreset = "none" | "subtle" | "accent";
export type RadiusPreset = "none" | "sm" | "md" | "lg" | "xl" | "2xl" | "3xl" | "full";

export interface DesignConfig {
  width?: ContentWidthPreset;
  containerWidth?: ContainerWidth;
  align?: AlignmentPreset;
  topSpacing?: SpacingPreset;
  bottomSpacing?: SpacingPreset;
  paddingTop?: SpacingSize;
  paddingBottom?: SpacingSize;
  background?: BackgroundPreset | string;
  backgroundColor?: string;
  border?: BorderPreset | string;
  borderStyle?: string;
  borderColor?: string;
  radius?: RadiusPreset | string;
  borderRadius?: string;
  customBackgroundColor?: string;
  customBorderColor?: string;
}

export type PrimaryAudience =
  | "ALL_ACTIVE_STUDENTS"
  | "NO_ACTIVE_MEMBERSHIP"
  | "ANY_ACTIVE_MEMBERSHIP"
  | "SPECIFIC_TIERS";

export interface AdvancedAudienceCondition {
  id: string;
  field:
    | "membership_status"
    | "tier_id"
    | "course_access"
    | "course_enrolled"
    | "trial_status"
    | "allowance";
  operator: "EQUALS" | "NOT_EQUALS" | "GREATER_THAN";
  value: string | number;
}

export interface SectionAudienceConfig {
  primary?: PrimaryAudience;
  primaryAudience?: PrimaryAudience;
  targetTierIds?: string[];
  specificTierIds?: string[];
  advancedConditions?: AdvancedAudienceCondition[];
  excludeCourseIds?: string[];
  schedule?: {
    visibleFrom?: string | null;
    visibleUntil?: string | null;
  };
  requiresReview?: boolean;
  migrationWarning?: string;
  legacyAudience?: string;
}

export type CourseCollectionSource =
  | "ALL_PUBLISHED"
  | "FEATURED_CURATED"
  | "TRENDING_POPULAR"
  | "NEW_RELEASES"
  | "CATEGORY_FILTERED"
  | "TAG_FILTERED"
  | "PINNED_MANUAL"
  | "DISCOUNTED_COURSES"
  | "INCLUDED_IN_ANY_MEMBERSHIP"
  | "SPECIFIC_MEMBERSHIP_TIER"
  | "USER_ENROLLED"
  | "MANUAL"
  | "CATEGORY"
  | "TRACK"
  | "RECENTLY_ADDED"
  | "CONTINUE_LEARNING"
  | "RECENTLY_VIEWED"
  | "MEMBERSHIP_ACCESSIBLE"
  | "ACCESSIBLE_WITH_CURRENT_MEMBERSHIP"
  | "TRIAL_ELIGIBLE"
  | "FREE"
  | "PAID"
  | "PAID_COURSES"
  | "PRICE_TIER";

export type CourseCollectionLayout =
  | "GRID"
  | "CAROUSEL"
  | "LIST"
  | "COMPACT_LIST"
  | "FEATURED_HERO";

export type CourseLayoutType =
  | "GRID_4_COL"
  | "GRID_3_COL"
  | "CAROUSEL_ROW"
  | "COMPACT_LIST";

export type CardPresentationPreset =
  | "STANDARD"
  | "COMPACT"
  | "EXPANDED"
  | "HERO"
  | "HERO_CARD"
  | "MINIMAL_ROW";

export type CourseCardPreset =
  | "STANDARD"
  | "COMPACT"
  | "EXPANDED"
  | "HERO_CARD"
  | "MINIMAL_ROW";

export interface CourseCardDisplayOptions {
  showThumbnail: boolean;
  showCategory: boolean;
  showTitle: boolean;
  showDescription: boolean;
  showRating: boolean;
  showReviewCount: boolean;
  showDuration: boolean;
  showLecturesCount: boolean;
  showDifficulty: boolean;
  showInstructor: boolean;
  showPrice: boolean;
  showMembershipBadge: boolean;
  showTrialBadge: boolean;
  showProgress: boolean;
}

export interface CourseCollectionConfig {
  source: CourseCollectionSource;
  layout: CourseCollectionLayout | CourseLayoutType;
  cardPresentation?: CardPresentationPreset;
  cardPreset?: CourseCardPreset;
  selectedCourseIds?: string[];
  pinnedCourseIds?: string[];
  selectedCategorySlug?: string;
  selectedTrackId?: string;
  limit?: number;
  maxItems?: number;
  columnsDesktop?: 2 | 3 | 4 | 5;
  columnsTablet?: 1 | 2 | 3;
  columnsMobile?: 1 | 2;
  showCategoryTabs?: boolean;
  availableCategorySlugs?: string[];
  defaultCategorySlug?: string;
  showSearchBar?: boolean;
  showSearchFilter?: boolean;
  searchPlaceholder?: string;
  showViewAllCta?: boolean;
  viewAllCtaText?: string;
  viewAllCtaLink?: string;
  displayOptions?: CourseCardDisplayOptions;
}

export interface HeroSlideConfig {
  id: string;
  badge?: string;
  badgeIcon?: string;
  title: string;
  subtitle?: string;
  primaryCtaText: string;
  primaryCtaLink: string;
  primaryCtaStyle?: "primary" | "secondary" | "outline" | "ghost";
  secondaryCtaText?: string;
  secondaryCtaLink?: string;
  secondaryCtaStyle?: "primary" | "secondary" | "outline" | "ghost";
  backgroundImageUrl?: string;
  featuredCourseId?: string;
}

export interface HeroSectionConfig {
  style?: "CAROUSEL" | "STATIC" | "SPLIT" | "MINIMAL";
  layout?: "CAROUSEL" | "STATIC" | "SPLIT" | "MINIMAL";
  slides: HeroSlideConfig[];
  autoPlayIntervalMs?: number;
  autoPlayInterval?: number;
  pauseOnHover?: boolean;
}

export interface MembershipPromotionConfig {
  badge?: string;
  heading: string;
  description: string;
  benefits: string[];
  primaryCtaText: string;
  primaryCtaLink: string;
  secondaryCtaText?: string;
  secondaryCtaLink?: string;
  targetTierId?: string | null;
  accentColor?: string;
}

export interface SpecializedTracksConfig {
  source?: "ALL_PUBLISHED" | "MANUAL";
  selectedTrackIds?: string[];
  layout?: "GRID" | "CAROUSEL" | "COMPACT";
  showCourseCount?: boolean;
  showViewAllCta?: boolean;
}

export interface FeatureGridItem {
  id: string;
  iconName: string;
  title: string;
  description: string;
  ctaText?: string;
  ctaLink?: string;
}

export interface FeatureGridConfig {
  columns?: 2 | 3 | 4;
  features?: FeatureGridItem[];
}

export interface RichTextConfig {
  eyebrow?: string;
  heading?: string;
  contentMarkdown?: string;
  content?: string;
  align?: AlignmentPreset;
}

export interface CtaBannerConfig {
  badge?: string;
  heading?: string;
  title?: string;
  description?: string;
  subtitle?: string;
  primaryCtaText?: string;
  primaryCtaLink?: string;
  secondaryCtaText?: string;
  secondaryCtaLink?: string;
}

export interface AnnouncementConfig {
  iconName?: string;
  message?: string;
  title?: string;
  subtitle?: string;
  ctaText?: string;
  ctaLink?: string;
  isDismissible?: boolean;
}

export interface ImageBannerConfig {
  imageUrl?: string;
  altText?: string;
  title?: string;
  subtitle?: string;
  aspectRatio?: "16:9" | "21:9" | "4:3" | "auto";
  destinationUrl?: string;
  caption?: string;
}

export interface DividerSpacerConfig {
  type?: "DIVIDER" | "SPACER";
  dividerStyle?: "subtle" | "standard" | "accent";
  spacerHeight?: "xs" | "sm" | "md" | "lg" | "xl";
}

export interface BadgeBlockConfig {
  text: string;
  variant?: "subtle" | "outline" | "solid" | "accent";
  iconName?: string;
}

export interface HeadingBlockConfig {
  text: string;
  level?: "h1" | "h2" | "h3" | "h4";
  align?: "left" | "center" | "right";
  gradient?: boolean;
}

export interface ParagraphBlockConfig {
  content: string;
  size?: "sm" | "base" | "lg";
  align?: "left" | "center" | "right";
  muted?: boolean;
}

export interface ButtonBlockConfig {
  label: string;
  destinationUrl: string;
  style?: "primary" | "secondary" | "outline" | "ghost";
  iconName?: string;
  fullWidth?: boolean;
}

export interface ButtonGroupItem {
  id?: string;
  label: string;
  destinationUrl: string;
  style?: "primary" | "secondary" | "outline" | "ghost";
  iconName?: string;
}

export interface ButtonGroupBlockConfig {
  buttons: ButtonGroupItem[];
  align?: "left" | "center" | "right";
  stackOnMobile?: boolean;
}

export interface ImageBlockConfig {
  imageUrl: string;
  altText?: string;
  aspectRatio?: "16:9" | "4:3" | "1:1" | "auto";
  caption?: string;
  destinationUrl?: string;
  rounded?: "none" | "md" | "xl" | "2xl" | "full";
}

export interface TrackCollectionBlockConfig {
  selectedTrackId?: string;
  layout?: "GRID" | "CAROUSEL";
  maxItems?: number;
}

export interface MembershipCtaBlockConfig {
  heading: string;
  description?: string;
  targetTierId?: string | null;
  buttonText: string;
  buttonUrl: string;
  badge?: string;
}

export interface DividerBlockConfig {
  style?: "subtle" | "standard" | "accent";
}

export interface SpacerBlockConfig {
  height?: "xs" | "sm" | "md" | "lg" | "xl";
}

export interface HomepageBlock {
  id: string;
  type: BlockType;
  column?: number; // 0 = left/first, 1 = right/second, 2 = third
  order: number;
  badgeConfig?: BadgeBlockConfig;
  headingConfig?: HeadingBlockConfig;
  paragraphConfig?: ParagraphBlockConfig;
  buttonConfig?: ButtonBlockConfig;
  buttonGroupConfig?: ButtonGroupBlockConfig;
  imageConfig?: ImageBlockConfig;
  courseCollectionConfig?: CourseCollectionConfig;
  trackCollectionConfig?: TrackCollectionBlockConfig;
  membershipCtaConfig?: MembershipCtaBlockConfig;
  dividerConfig?: DividerBlockConfig;
  spacerConfig?: SpacerBlockConfig;
  settings?: Record<string, any>;
}

export function createDefaultBlock(type: BlockType, column = 0, order = 0): HomepageBlock {
  const id = `blk_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;
  switch (type) {
    case "BADGE":
      return {
        id,
        type,
        column,
        order,
        badgeConfig: { text: "Platform Feature", variant: "accent" },
      };
    case "HEADING":
      return {
        id,
        type,
        column,
        order,
        headingConfig: { text: "Master Production Engineering", level: "h2", align: "left" },
      };
    case "PARAGRAPH":
      return {
        id,
        type,
        column,
        order,
        paragraphConfig: {
          content: "Learn distributed cloud infrastructure, red teaming, and advanced architecture from industry practitioners.",
          size: "base",
          align: "left",
        },
      };
    case "BUTTON":
      return {
        id,
        type,
        column,
        order,
        buttonConfig: { label: "Explore Catalog", destinationUrl: "/courses", style: "primary" },
      };
    case "BUTTON_GROUP":
      return {
        id,
        type,
        column,
        order,
        buttonGroupConfig: {
          buttons: [
            { id: "btn-1", label: "Get Started", destinationUrl: "/courses", style: "primary" },
            { id: "btn-2", label: "Explore Tiers", destinationUrl: "/subscribe", style: "outline" },
          ],
          align: "left",
          stackOnMobile: true,
        },
      };
    case "IMAGE":
      return {
        id,
        type,
        column,
        order,
        imageConfig: {
          imageUrl: "https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&w=1200&q=80",
          altText: "Engineering Showcase",
          aspectRatio: "16:9",
          rounded: "2xl",
        },
      };
    case "COURSE_COLLECTION":
      return {
        id,
        type,
        column,
        order,
        courseCollectionConfig: {
          source: "ALL_PUBLISHED",
          layout: "GRID_3_COL",
          cardPreset: "STANDARD",
          limit: 6,
          columnsDesktop: 3,
          columnsTablet: 2,
          columnsMobile: 1,
          showCategoryTabs: true,
        },
      };
    case "TRACK_COLLECTION":
      return {
        id,
        type,
        column,
        order,
        trackCollectionConfig: { layout: "GRID", maxItems: 3 },
      };
    case "MEMBERSHIP_CTA":
      return {
        id,
        type,
        column,
        order,
        membershipCtaConfig: {
          heading: "Unlock Full Access with Membership",
          description: "One subscription gives you full access to curriculums, labs, and career tracks.",
          buttonText: "View Membership Plans",
          buttonUrl: "/subscribe",
          badge: "All-Access Pass",
        },
      };
    case "DIVIDER":
      return {
        id,
        type,
        column,
        order,
        dividerConfig: { style: "subtle" },
      };
    case "SPACER":
      return {
        id,
        type,
        column,
        order,
        spacerConfig: { height: "md" },
      };
    default:
      return {
        id,
        type,
        column,
        order,
        settings: {},
      };
  }
}

export interface HomepageSection {
  id: string;
  adminLabel?: string;
  title?: string;
  subtitle?: string;
  type: SectionType;
  enabled: boolean;
  order: number;
  design?: DesignConfig;
  audience?: SectionAudienceConfig;
  layout?: LayoutPreset;
  blocks?: HomepageBlock[];
  // Type-specific typed content
  hero?: HeroSectionConfig;
  heroConfig?: HeroSectionConfig;
  courseCollection?: CourseCollectionConfig;
  courseCollectionConfig?: CourseCollectionConfig;
  membershipPromoConfig?: MembershipPromotionConfig;
  tracks?: SpecializedTracksConfig;
  tracksConfig?: SpecializedTracksConfig;
  featureGridConfig?: FeatureGridConfig;
  richTextConfig?: RichTextConfig;
  ctaBannerConfig?: CtaBannerConfig;
  announcementConfig?: AnnouncementConfig;
  imageBannerConfig?: ImageBannerConfig;
  dividerSpacerConfig?: DividerSpacerConfig;
  responsive?: {
    hideOnMobile?: boolean;
    hideOnTablet?: boolean;
    hideOnDesktop?: boolean;
  };
  // Migration review & safety
  requiresReview?: boolean;
  migrationWarning?: string;
  // Empty state handling
  emptyBehavior?: "AUTO_HIDE" | "SHOW_EMPTY_STATE";
  emptyHide?: boolean;
  emptyStateTitle?: string;
  emptyStateDescription?: string;
  emptyStateCtaText?: string;
  emptyStateCtaLink?: string;
}

export interface HomepageBuilderConfig {
  builderSchemaVersion: string | number;
  status: "DRAFT" | "PUBLISHED";
  version?: number;
  lastPublishedAt?: string | null;
  lastPublishedBy?: string | null;
  sections: HomepageSection[];
}

export interface HomepageVersionRecord {
  versionNumber: number;
  publishedAt: string;
  publishedBy: string;
  changeNote?: string;
  snapshot: HomepageBuilderConfig;
}

export interface SectionTemplate {
  id: string;
  name: string;
  description?: string;
  category: string;
  createdAt: string;
  section: HomepageSection;
}

export interface ValidationIssue {
  severity: "PASS" | "WARNING" | "ERROR";
  sectionId?: string;
  sectionLabel?: string;
  message: string;
}

export interface ValidationResult {
  isValid: boolean;
  hasErrors?: boolean;
  errors?: any[];
  warnings?: any[];
  issues: ValidationIssue[];
  errorCount: number;
  warningCount: number;
}

export const DEFAULT_DESIGN_CONFIG: DesignConfig = {
  width: "wide",
  containerWidth: "wide",
  align: "left",
  topSpacing: "md",
  bottomSpacing: "md",
  paddingTop: "md",
  paddingBottom: "md",
  background: "default",
  border: "none",
  radius: "xl",
};

export const DEFAULT_AUDIENCE_CONFIG: SectionAudienceConfig = {
  primary: "ALL_ACTIVE_STUDENTS",
  primaryAudience: "ALL_ACTIVE_STUDENTS",
};
