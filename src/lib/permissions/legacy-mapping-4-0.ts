/**
 * ============================================================================
 * EDCLIPSE STAFF & PERMISSIONS 4.0 — LEGACY 3.4 MAPPING & COMPATIBILITY
 * ============================================================================
 * 
 * Maps all 80 permissions from Staff & Permissions 3.4 into canonical 4.0
 * capabilities without causing privilege escalation or breaking legacy checks.
 * 
 * Mapping Dispositions:
 * - KEEP: Retained 1:1 with identical semantic scope (e.g. support ticket precision).
 * - MAP: Renamed to canonical hierarchy (`section.page.view/action`).
 * - SPLIT: Coarse permission split into granular capabilities; ALLOW overrides
 *          receive ONLY safe non-escalating child capabilities.
 * - DEPRECATE: Legacy key marked for retirement; aliased to new capabilities.
 * - INVARIANT: Platform safety invariant; permanently blocked.
 */

export type LegacyDisposition = "KEEP" | "MAP" | "SPLIT" | "DEPRECATE" | "INVARIANT";

export interface LegacyMappingEntry {
  legacyId: string;
  disposition: LegacyDisposition;
  targetCapabilities: string[];
  safeSplitCapabilities: string[]; // Safe subset for ALLOW translation (no privilege escalation!)
  rationale: string;
}

export const LEGACY_PERMISSION_MAPPINGS_4_0: Record<string, LegacyMappingEntry> = {
  // 1. Support Desk
  "support.ticket.view": {
    legacyId: "support.ticket.view",
    disposition: "KEEP",
    targetCapabilities: ["support.ticket.view"],
    safeSplitCapabilities: ["support.ticket.view"],
    rationale: "Retained 1:1 for ticket queue browsing.",
  },
  "support.ticket.reply": {
    legacyId: "support.ticket.reply",
    disposition: "KEEP",
    targetCapabilities: ["support.ticket.reply"],
    safeSplitCapabilities: ["support.ticket.reply"],
    rationale: "Retained 1:1 for posting customer responses.",
  },
  "support.ticket.assign": {
    legacyId: "support.ticket.assign",
    disposition: "MAP",
    targetCapabilities: ["support.ticket.assign_agent", "support.ticket.assign_team"],
    safeSplitCapabilities: ["support.ticket.assign_agent", "support.ticket.assign_team"],
    rationale: "Maps to agent delegation and team queue routing.",
  },
  "support.ticket.internal_note": {
    legacyId: "support.ticket.internal_note",
    disposition: "MAP",
    targetCapabilities: ["support.ticket.internal_notes.view", "support.ticket.internal_notes.post"],
    safeSplitCapabilities: ["support.ticket.internal_notes.view", "support.ticket.internal_notes.post"],
    rationale: "Maps to reading and posting internal staff notes.",
  },
  "support.ticket.resolve": {
    legacyId: "support.ticket.resolve",
    disposition: "MAP",
    targetCapabilities: ["support.ticket.status.change"],
    safeSplitCapabilities: ["support.ticket.status.change"],
    rationale: "Maps to ticket status resolution.",
  },
  "support.ticket.reopen": {
    legacyId: "support.ticket.reopen",
    disposition: "KEEP",
    targetCapabilities: ["support.ticket.reopen"],
    safeSplitCapabilities: ["support.ticket.reopen"],
    rationale: "Retained 1:1 for reopening resolved inquiries.",
  },
  "support.ticket.escalate": {
    legacyId: "support.ticket.escalate",
    disposition: "KEEP",
    targetCapabilities: ["support.ticket.escalate"],
    safeSplitCapabilities: ["support.ticket.escalate"],
    rationale: "Retained 1:1 for ticket priority escalation.",
  },
  "support.view_payment_context": {
    legacyId: "support.view_payment_context",
    disposition: "MAP",
    targetCapabilities: ["support.context.student.purchase_summary_view"],
    safeSplitCapabilities: ["support.context.student.purchase_summary_view"],
    rationale: "Maps to in-context purchase summary view (NO global payments directory access).",
  },

  // 2. Users & Accounts Directory
  "users.view": {
    legacyId: "users.view",
    disposition: "MAP",
    targetCapabilities: ["users.directory.enter", "users.directory.view"],
    safeSplitCapabilities: ["users.directory.enter", "users.directory.view"],
    rationale: "Maps to global student directory browsing (PII unmasked requires users.directory.data.pii).",
  },
  "users.approve": {
    legacyId: "users.approve",
    disposition: "MAP",
    targetCapabilities: ["users.directory.approve"],
    safeSplitCapabilities: ["users.directory.approve"],
    rationale: "Maps to approving student registrations.",
  },
  "users.reject": {
    legacyId: "users.reject",
    disposition: "MAP",
    targetCapabilities: ["users.directory.suspend"],
    safeSplitCapabilities: ["users.directory.suspend"],
    rationale: "Maps to rejecting registration or suspending account.",
  },
  "users.suspend": {
    legacyId: "users.suspend",
    disposition: "MAP",
    targetCapabilities: ["users.directory.suspend", "users.detail.security.suspend"],
    safeSplitCapabilities: ["users.directory.suspend", "users.detail.security.suspend"],
    rationale: "Maps to suspending user login from directory and profile.",
  },
  "users.reactivate": {
    legacyId: "users.reactivate",
    disposition: "MAP",
    targetCapabilities: ["users.directory.reactivate"],
    safeSplitCapabilities: ["users.directory.reactivate"],
    rationale: "Maps to restoring suspended accounts.",
  },
  "users.delete": {
    legacyId: "users.delete",
    disposition: "MAP",
    targetCapabilities: ["users.directory.delete"],
    safeSplitCapabilities: ["users.directory.delete"],
    rationale: "Maps to soft-deleting student accounts.",
  },
  "users.sessions.view": {
    legacyId: "users.sessions.view",
    disposition: "MAP",
    targetCapabilities: ["users.detail.security.view"],
    safeSplitCapabilities: ["users.detail.security.view"],
    rationale: "Maps to viewing active user sessions and device telemetry.",
  },
  "users.sessions.revoke": {
    legacyId: "users.sessions.revoke",
    disposition: "MAP",
    targetCapabilities: ["users.detail.security.sessions_revoke"],
    safeSplitCapabilities: ["users.detail.security.sessions_revoke"],
    rationale: "Maps to revoking active JWT sessions.",
  },

  // 3. User 360 Student Profile
  "student.view": {
    legacyId: "student.view",
    disposition: "MAP",
    targetCapabilities: ["users.detail.enter", "users.detail.overview.view"],
    safeSplitCapabilities: ["users.detail.enter", "users.detail.overview.view"],
    rationale: "Maps to entering User 360 and viewing basic overview.",
  },
  "student.basic_view": {
    legacyId: "student.basic_view",
    disposition: "MAP",
    targetCapabilities: ["users.detail.overview.view", "support.context.student.identity_view"],
    safeSplitCapabilities: ["users.detail.overview.view", "support.context.student.identity_view"],
    rationale: "Maps to basic identity view in profile and support drawer.",
  },
  "student.sensitive_view": {
    legacyId: "student.sensitive_view",
    disposition: "MAP",
    targetCapabilities: ["users.directory.data.pii", "users.detail.security.device_signals.view"],
    safeSplitCapabilities: ["users.directory.data.pii", "users.detail.security.device_signals.view"],
    rationale: "Maps to unmasked PII and device clustering telemetry.",
  },
  "student.membership.view": {
    legacyId: "student.membership.view",
    disposition: "MAP",
    targetCapabilities: ["users.detail.membership.view"],
    safeSplitCapabilities: ["users.detail.membership.view"],
    rationale: "Maps to viewing student subscription tier status.",
  },
  "student.membership.edit": {
    legacyId: "student.membership.edit",
    disposition: "SPLIT",
    targetCapabilities: [
      "users.detail.membership.assign",
      "users.detail.membership.extend",
      "users.detail.membership.set_expiry",
      "users.detail.membership.expire_now",
      "users.detail.membership.revoke",
      "users.detail.membership.grant_lifetime",
    ],
    safeSplitCapabilities: [
      "users.detail.membership.assign",
      "users.detail.membership.extend",
      "users.detail.membership.set_expiry",
      "users.detail.membership.expire_now",
      "users.detail.membership.revoke",
      // CRITICAL: users.detail.membership.grant_lifetime is EXCLUDED from safe translation!
    ],
    rationale: "SPLIT: Routine staff receive assignment/extensions; lifetime grant requires explicit Head Admin+ capability.",
  },
  "student.region.view": {
    legacyId: "student.region.view",
    disposition: "MAP",
    targetCapabilities: ["users.detail.region.view"],
    safeSplitCapabilities: ["users.detail.region.view"],
    rationale: "Maps to viewing registered student country and currency zone.",
  },
  "student.region.manage": {
    legacyId: "student.region.manage",
    disposition: "MAP",
    targetCapabilities: ["users.detail.region.manage", "users.detail.region.wizard_execute"],
    safeSplitCapabilities: ["users.detail.region.manage", "users.detail.region.wizard_execute"],
    rationale: "Maps to managing student region and executing migration wizard.",
  },

  // 4. Learning Content — Courses
  "courses.view": {
    legacyId: "courses.view",
    disposition: "MAP",
    targetCapabilities: ["content.courses.enter", "content.courses.view"],
    safeSplitCapabilities: ["content.courses.enter", "content.courses.view"],
    rationale: "Maps to browsing course catalog listing.",
  },
  "courses.create": {
    legacyId: "courses.create",
    disposition: "MAP",
    targetCapabilities: ["content.courses.create"],
    safeSplitCapabilities: ["content.courses.create"],
    rationale: "Maps to authoring new course container.",
  },
  "courses.edit": {
    legacyId: "courses.edit",
    disposition: "MAP",
    targetCapabilities: ["content.courses.edit_metadata", "content.courses.manage_tags"],
    safeSplitCapabilities: ["content.courses.edit_metadata", "content.courses.manage_tags"],
    rationale: "Maps to updating course titles, slugs, and tags.",
  },
  "courses.manage": {
    legacyId: "courses.manage",
    disposition: "SPLIT",
    targetCapabilities: [
      "content.courses.create",
      "content.courses.edit_metadata",
      "content.courses.edit_pricing",
      "content.courses.publish",
      "content.courses.archive",
      "content.courses.delete",
    ],
    safeSplitCapabilities: [
      "content.courses.create",
      "content.courses.edit_metadata",
      "content.courses.archive",
      // CRITICAL: Pricing and permanent deletion excluded from automatic safe grant!
    ],
    rationale: "SPLIT: Decouples course authoring from pricing tampering and course deletion.",
  },
  "courses.structure.manage": {
    legacyId: "courses.structure.manage",
    disposition: "MAP",
    targetCapabilities: [
      "content.curriculum.sections.create",
      "content.curriculum.sections.edit",
      "content.curriculum.sections.reorder",
    ],
    safeSplitCapabilities: [
      "content.curriculum.sections.create",
      "content.curriculum.sections.edit",
      "content.curriculum.sections.reorder",
    ],
    rationale: "Maps to managing curriculum chapter sections.",
  },
  "courses.lecture.manage": {
    legacyId: "courses.lecture.manage",
    disposition: "MAP",
    targetCapabilities: [
      "content.curriculum.lectures.create",
      "content.curriculum.lectures.edit",
      "content.curriculum.lectures.reorder",
      "content.curriculum.lectures.move",
      "content.curriculum.attachments.upload",
    ],
    safeSplitCapabilities: [
      "content.curriculum.lectures.create",
      "content.curriculum.lectures.edit",
      "content.curriculum.lectures.reorder",
      "content.curriculum.lectures.move",
      "content.curriculum.attachments.upload",
    ],
    rationale: "Maps to lesson authoring and attachments.",
  },
  "courses.publish": {
    legacyId: "courses.publish",
    disposition: "MAP",
    targetCapabilities: ["content.courses.publish"],
    safeSplitCapabilities: ["content.courses.publish"],
    rationale: "Maps to publishing course to public storefront.",
  },
  "courses.delete": {
    legacyId: "courses.delete",
    disposition: "MAP",
    targetCapabilities: ["content.courses.delete"],
    safeSplitCapabilities: ["content.courses.delete"],
    rationale: "Maps to deleting course catalog record.",
  },

  // 5. Learning Content — Curriculum & Media Assets
  "content.view": {
    legacyId: "content.view",
    disposition: "MAP",
    targetCapabilities: ["content.curriculum.enter", "content.curriculum.view"],
    safeSplitCapabilities: ["content.curriculum.enter", "content.curriculum.view"],
    rationale: "Maps to viewing curriculum structure and Bunny video references.",
  },
  "content.manage": {
    legacyId: "content.manage",
    disposition: "SPLIT",
    targetCapabilities: [
      "content.curriculum.sections.create",
      "content.curriculum.sections.edit",
      "content.curriculum.sections.reorder",
      "content.curriculum.sections.delete",
      "content.curriculum.lectures.create",
      "content.curriculum.lectures.edit",
      "content.curriculum.lectures.reorder",
      "content.curriculum.lectures.move",
      "content.curriculum.lectures.delete",
      "content.curriculum.video.link",
      "content.curriculum.video.sync_bunny",
      "content.curriculum.attachments.upload",
      "content.curriculum.attachments.delete",
    ],
    safeSplitCapabilities: [
      "content.curriculum.sections.create",
      "content.curriculum.sections.edit",
      "content.curriculum.sections.reorder",
      "content.curriculum.lectures.create",
      "content.curriculum.lectures.edit",
      "content.curriculum.lectures.reorder",
      "content.curriculum.lectures.move",
      "content.curriculum.video.link",
      "content.curriculum.attachments.upload",
      // CRITICAL: section deletion excluded from safe grant to prevent accidental cascades!
    ],
    rationale: "SPLIT: Isolates destructive section cascades from routine lecture authoring.",
  },
  "homepage.view": {
    legacyId: "homepage.view",
    disposition: "MAP",
    targetCapabilities: ["content.homepage.enter", "content.homepage.view", "content.homepage.preview"],
    safeSplitCapabilities: ["content.homepage.enter", "content.homepage.view", "content.homepage.preview"],
    rationale: "Maps to viewing homepage CMS configuration.",
  },
  "homepage.manage": {
    legacyId: "homepage.manage",
    disposition: "MAP",
    targetCapabilities: [
      "content.homepage.hero.edit",
      "content.homepage.rows.manage",
      "content.homepage.rows.reorder",
      "content.homepage.publish",
    ],
    safeSplitCapabilities: [
      "content.homepage.hero.edit",
      "content.homepage.rows.manage",
      "content.homepage.rows.reorder",
      "content.homepage.publish",
    ],
    rationale: "Maps to homepage CMS layout editing and publishing.",
  },
  "faq.view": {
    legacyId: "faq.view",
    disposition: "MAP",
    targetCapabilities: ["content.faq.enter", "content.faq.view"],
    safeSplitCapabilities: ["content.faq.enter", "content.faq.view"],
    rationale: "Maps to browsing student FAQ articles.",
  },
  "faq.manage": {
    legacyId: "faq.manage",
    disposition: "MAP",
    targetCapabilities: [
      "content.faq.create",
      "content.faq.edit",
      "content.faq.categories.manage",
      "content.faq.reorder",
      "content.faq.delete",
    ],
    safeSplitCapabilities: [
      "content.faq.create",
      "content.faq.edit",
      "content.faq.categories.manage",
      "content.faq.reorder",
      "content.faq.delete",
    ],
    rationale: "Maps to Help Center article CRUD and reordering.",
  },

  // 6. Commerce & Billing — Payments & Orders
  "payments.view": {
    legacyId: "payments.view",
    disposition: "MAP",
    targetCapabilities: ["commerce.payments.enter", "commerce.payments.view", "commerce.payments.data.receipts"],
    safeSplitCapabilities: ["commerce.payments.enter", "commerce.payments.view", "commerce.payments.data.receipts"],
    rationale: "Maps to viewing orders and transaction receipts.",
  },
  "payments.verify": {
    legacyId: "payments.verify",
    disposition: "MAP",
    targetCapabilities: ["commerce.payments.verify"],
    safeSplitCapabilities: ["commerce.payments.verify"],
    rationale: "Maps to verifying payment proofs and settling transactions.",
  },
  "payments.reject": {
    legacyId: "payments.reject",
    disposition: "MAP",
    targetCapabilities: ["commerce.payments.reject"],
    safeSplitCapabilities: ["commerce.payments.reject"],
    rationale: "Maps to declining submitted payment slips.",
  },
  "payments.void": {
    legacyId: "payments.void",
    disposition: "MAP",
    targetCapabilities: ["commerce.payments.void"],
    safeSplitCapabilities: ["commerce.payments.void"],
    rationale: "Maps to voiding settled transactions.",
  },
  "payments.refund": {
    legacyId: "payments.refund",
    disposition: "MAP",
    targetCapabilities: ["users.detail.financial.refund_trigger"],
    safeSplitCapabilities: ["users.detail.financial.refund_trigger"],
    rationale: "Maps to triggering customer order refund.",
  },
  "wallet.view": {
    legacyId: "wallet.view",
    disposition: "MAP",
    targetCapabilities: ["users.detail.wallet.view", "users.detail.wallet.ledger.view"],
    safeSplitCapabilities: ["users.detail.wallet.view", "users.detail.wallet.ledger.view"],
    rationale: "Maps to viewing student wallet balances and transaction ledgers.",
  },
  "wallet.verify_topup": {
    legacyId: "wallet.verify_topup",
    disposition: "MAP",
    targetCapabilities: ["users.detail.wallet.verify_topup"],
    safeSplitCapabilities: ["users.detail.wallet.verify_topup"],
    rationale: "Maps to approving wallet top-up bank deposits.",
  },
  "wallet.adjust": {
    legacyId: "wallet.adjust",
    disposition: "MAP",
    targetCapabilities: ["users.detail.wallet.adjust_balance", "users.detail.wallet.freeze"],
    safeSplitCapabilities: ["users.detail.wallet.adjust_balance", "users.detail.wallet.freeze"],
    rationale: "Maps to manual wallet balance adjustment.",
  },
  "orders.view": {
    legacyId: "orders.view",
    disposition: "MAP",
    targetCapabilities: ["commerce.payments.enter", "commerce.payments.view"],
    safeSplitCapabilities: ["commerce.payments.enter", "commerce.payments.view"],
    rationale: "Maps to browsing customer order transactions.",
  },
  "orders.manage": {
    legacyId: "orders.manage",
    disposition: "MAP",
    targetCapabilities: ["commerce.payments.manual_record", "commerce.payments.edit_details"],
    safeSplitCapabilities: ["commerce.payments.manual_record", "commerce.payments.edit_details"],
    rationale: "Maps to manual offline order entry.",
  },
  "subscriptions.view": {
    legacyId: "subscriptions.view",
    disposition: "MAP",
    targetCapabilities: ["commerce.tiers.enter", "commerce.tiers.view"],
    safeSplitCapabilities: ["commerce.tiers.enter", "commerce.tiers.view"],
    rationale: "Maps to browsing active subscription packages.",
  },
  "subscriptions.manage": {
    legacyId: "subscriptions.manage",
    disposition: "MAP",
    targetCapabilities: ["commerce.tiers.create", "commerce.tiers.edit_metadata", "commerce.tiers.comparison_matrix.edit"],
    safeSplitCapabilities: ["commerce.tiers.create", "commerce.tiers.edit_metadata", "commerce.tiers.comparison_matrix.edit"],
    rationale: "Maps to managing tier packages (Pricing changes require commerce.tiers.edit_pricing).",
  },
  "subscriptions.grant": {
    legacyId: "subscriptions.grant",
    disposition: "MAP",
    targetCapabilities: ["users.detail.membership.assign", "users.detail.membership.extend"],
    safeSplitCapabilities: ["users.detail.membership.assign", "users.detail.membership.extend"],
    rationale: "Maps to assigning and extending subscriptions.",
  },
  "membership.tiers.view": {
    legacyId: "membership.tiers.view",
    disposition: "MAP",
    targetCapabilities: ["commerce.tiers.enter", "commerce.tiers.view"],
    safeSplitCapabilities: ["commerce.tiers.enter", "commerce.tiers.view"],
    rationale: "Maps to viewing membership tiers.",
  },
  "membership.tiers.manage": {
    legacyId: "membership.tiers.manage",
    disposition: "SPLIT",
    targetCapabilities: [
      "commerce.tiers.create",
      "commerce.tiers.edit_metadata",
      "commerce.tiers.edit_pricing",
      "commerce.tiers.comparison_matrix.edit",
      "commerce.tiers.deprecate",
    ],
    safeSplitCapabilities: [
      "commerce.tiers.create",
      "commerce.tiers.edit_metadata",
      "commerce.tiers.comparison_matrix.edit",
    ],
    rationale: "SPLIT: Separates feature metadata editing from subscription pricing changes.",
  },
  "membership.access_matrix.view": {
    legacyId: "membership.access_matrix.view",
    disposition: "MAP",
    targetCapabilities: ["commerce.matrix.enter", "commerce.matrix.view", "commerce.matrix.history.view"],
    safeSplitCapabilities: ["commerce.matrix.enter", "commerce.matrix.view", "commerce.matrix.history.view"],
    rationale: "Maps to viewing course entitlement grid.",
  },
  "membership.access_matrix.manage": {
    legacyId: "membership.access_matrix.manage",
    disposition: "SPLIT",
    targetCapabilities: [
      "commerce.matrix.toggle_access",
      "commerce.matrix.bulk_grant",
      "commerce.matrix.bulk_revoke",
    ],
    safeSplitCapabilities: [
      "commerce.matrix.toggle_access",
      // Bulk grant/revoke excluded from safe automatic grant
    ],
    rationale: "SPLIT: Isolates bulk grant/revoke catalog changes from single course toggles.",
  },

  // 7. Staff & Permissions
  "staff.view": {
    legacyId: "staff.view",
    disposition: "MAP",
    targetCapabilities: ["staff.console.enter", "staff.roster.view", "staff.roles.view", "staff.designer.view"],
    safeSplitCapabilities: ["staff.console.enter", "staff.roster.view", "staff.roles.view", "staff.designer.view"],
    rationale: "Maps to entering platform staff console and viewing roster.",
  },
  "staff.invite": {
    legacyId: "staff.invite",
    disposition: "MAP",
    targetCapabilities: ["staff.roster.invite"],
    safeSplitCapabilities: ["staff.roster.invite"],
    rationale: "Maps to sending staff member invitations.",
  },
  "staff.suspend": {
    legacyId: "staff.suspend",
    disposition: "MAP",
    targetCapabilities: ["staff.roster.suspend"],
    safeSplitCapabilities: ["staff.roster.suspend"],
    rationale: "Maps to freezing staff console access.",
  },
  "staff.restore": {
    legacyId: "staff.restore",
    disposition: "MAP",
    targetCapabilities: ["staff.roster.restore"],
    safeSplitCapabilities: ["staff.roster.restore"],
    rationale: "Maps to unfreezing suspended staff members.",
  },
  "staff.remove": {
    legacyId: "staff.remove",
    disposition: "MAP",
    targetCapabilities: ["staff.roster.remove"],
    safeSplitCapabilities: ["staff.roster.remove"],
    rationale: "Maps to removing staff member from platform staff roster.",
  },
  "staff.transfer": {
    legacyId: "staff.transfer",
    disposition: "MAP",
    targetCapabilities: ["staff.security.founder.transfer"],
    safeSplitCapabilities: [],
    rationale: "Maps to Owner-only founder ownership transfer (Founder Only).",
  },
  "staff.permission.edit": {
    legacyId: "staff.permission.edit",
    disposition: "MAP",
    targetCapabilities: ["staff.designer.overrides.edit", "staff.designer.overrides.clear"],
    safeSplitCapabilities: ["staff.designer.overrides.edit", "staff.designer.overrides.clear"],
    rationale: "Maps to configuring personal ALLOW/DENY overrides in the designer.",
  },
  "staff.role.manage": {
    legacyId: "staff.role.manage",
    disposition: "MAP",
    targetCapabilities: ["staff.roles.change_role"],
    safeSplitCapabilities: ["staff.roles.change_role"],
    rationale: "Maps to promoting or demoting staff roles.",
  },
  "staff.team.manage": {
    legacyId: "staff.team.manage",
    disposition: "MAP",
    targetCapabilities: ["staff.teams.view", "staff.teams.create", "staff.teams.edit", "staff.teams.members.manage", "staff.teams.delete"],
    safeSplitCapabilities: ["staff.teams.view", "staff.teams.create", "staff.teams.edit", "staff.teams.members.manage", "staff.teams.delete"],
    rationale: "Maps to managing functional ticket routing teams.",
  },
  "staff.branch.manage": {
    legacyId: "staff.branch.manage",
    disposition: "MAP",
    targetCapabilities: ["staff.branch.manage"],
    safeSplitCapabilities: ["staff.branch.manage"],
    rationale: "Maps to assigning staff branch alignments.",
  },

  // 8. System, Features & Security
  "features.view": {
    legacyId: "features.view",
    disposition: "MAP",
    targetCapabilities: ["system.features.enter", "system.features.view"],
    safeSplitCapabilities: ["system.features.enter", "system.features.view"],
    rationale: "Maps to viewing feature toggles.",
  },
  "features.manage": {
    legacyId: "features.manage",
    disposition: "MAP",
    targetCapabilities: ["system.features.toggle", "system.features.canary_cohorts.manage"],
    safeSplitCapabilities: ["system.features.toggle", "system.features.canary_cohorts.manage"],
    rationale: "Maps to toggling feature flags and managing canary user cohorts.",
  },
  "features.killswitch": {
    legacyId: "features.killswitch",
    disposition: "MAP",
    targetCapabilities: ["system.features.kill_switch"],
    safeSplitCapabilities: ["system.features.kill_switch"],
    rationale: "Maps to emergency platform kill switch.",
  },
  "approvals.view": {
    legacyId: "approvals.view",
    disposition: "MAP",
    targetCapabilities: ["staff.requests.view"],
    safeSplitCapabilities: ["staff.requests.view"],
    rationale: "Maps to viewing permission elevation requests.",
  },
  "approvals.decide": {
    legacyId: "approvals.decide",
    disposition: "MAP",
    targetCapabilities: ["staff.requests.approve", "staff.requests.reject", "staff.security.sensitive_approvals.review"],
    safeSplitCapabilities: ["staff.requests.approve", "staff.requests.reject", "staff.security.sensitive_approvals.review"],
    rationale: "Maps to deciding on elevation requests and four-eyes approvals.",
  },
  "security.view": {
    legacyId: "security.view",
    disposition: "MAP",
    targetCapabilities: ["security.trials.enter", "security.trials.view", "system.settings.video_security.view", "system.settings.auth_sessions.view"],
    safeSplitCapabilities: ["security.trials.enter", "security.trials.view", "system.settings.video_security.view", "system.settings.auth_sessions.view"],
    rationale: "Maps to viewing trial abuse signals and video DRM policies.",
  },
  "security.manage": {
    legacyId: "security.manage",
    disposition: "SPLIT",
    targetCapabilities: [
      "system.settings.video_security.edit",
      "system.settings.auth_sessions.edit",
      "security.trials.suspend",
    ],
    safeSplitCapabilities: [
      "security.trials.suspend",
      // Video DRM and session modification requires explicit capability
    ],
    rationale: "SPLIT: Isolates DRM/session policy modifications from trial queue actions.",
  },
  "security.break_glass": {
    legacyId: "security.break_glass",
    disposition: "MAP",
    targetCapabilities: ["security.break_glass.view", "security.break_glass.initiate"],
    safeSplitCapabilities: ["security.break_glass.view", "security.break_glass.initiate"],
    rationale: "Maps to emergency break-glass sessions.",
  },
  "audit.view": {
    legacyId: "audit.view",
    disposition: "MAP",
    targetCapabilities: ["security.audit.enter", "security.audit.view", "security.audit.filter"],
    safeSplitCapabilities: ["security.audit.enter", "security.audit.view", "security.audit.filter"],
    rationale: "Maps to browsing compliance audit logs (technical headers require security.audit.data.technical).",
  },
  "settings.view": {
    legacyId: "settings.view",
    disposition: "MAP",
    targetCapabilities: ["system.settings.enter", "system.settings.general.view", "system.settings.notifications.view", "system.health.enter", "system.health.view"],
    safeSplitCapabilities: ["system.settings.enter", "system.settings.general.view", "system.settings.notifications.view", "system.health.enter", "system.health.view"],
    rationale: "Maps to viewing platform branding and health metrics.",
  },
  "settings.manage": {
    legacyId: "settings.manage",
    disposition: "SPLIT",
    targetCapabilities: [
      "system.settings.general.edit",
      "system.settings.notifications.edit",
      "system.health.cache.purge",
      "system.health.diagnostics.run",
    ],
    safeSplitCapabilities: [
      "system.settings.general.edit",
      "system.settings.notifications.edit",
      "system.health.diagnostics.run",
      // Cache purge excluded from safe grant
    ],
    rationale: "SPLIT: General site branding separated from cache purging and infrastructure operations.",
  },
  "branch.ceiling.edit": {
    legacyId: "branch.ceiling.edit",
    disposition: "MAP",
    targetCapabilities: ["staff.roles.ceilings.edit"],
    safeSplitCapabilities: ["staff.roles.ceilings.edit"],
    rationale: "Maps to Owner-only branch ceiling editor.",
  },
  "owner.change_email": {
    legacyId: "owner.change_email",
    disposition: "MAP",
    targetCapabilities: ["security.founder.transfer.initiate"],
    safeSplitCapabilities: ["security.founder.transfer.initiate"],
    rationale: "Maps to Owner transfer workflow.",
  },

  // 9. Permanently Disabled Platform Invariants
  "staff.assign_super_admin": {
    legacyId: "staff.assign_super_admin",
    disposition: "INVARIANT",
    targetCapabilities: [],
    safeSplitCapabilities: [],
    rationale: "PERMANENT INVARIANT: Exactly one Founder permitted on platform. Permanently blocked.",
  },
  "security.master_bypass": {
    legacyId: "security.master_bypass",
    disposition: "INVARIANT",
    targetCapabilities: [],
    safeSplitCapabilities: [],
    rationale: "PERMANENT INVARIANT: Master bypasses are prohibited by design. Permanently blocked.",
  },
  "audit.purge": {
    legacyId: "audit.purge",
    disposition: "INVARIANT",
    targetCapabilities: [],
    safeSplitCapabilities: [],
    rationale: "PERMANENT INVARIANT: Audit logs are legally immutable. Permanently blocked.",
  },
};

/**
 * Reverse mapping: 4.0 capability -> closest legacy 3.4 permission
 */
export const CAPABILITY_TO_LEGACY_MAP_4_0 = new Map<string, string>();
for (const [legacyId, entry] of Object.entries(LEGACY_PERMISSION_MAPPINGS_4_0)) {
  for (const capId of entry.targetCapabilities) {
    if (!CAPABILITY_TO_LEGACY_MAP_4_0.has(capId)) {
      CAPABILITY_TO_LEGACY_MAP_4_0.set(capId, legacyId);
    }
  }
}

/**
 * Safely translates legacy 3.4 personal overrides into 4.0 capability overrides
 * without increasing authority on SPLIT capabilities.
 */
export function translateLegacyOverridesTo40(
  legacyOverrides: Record<string, "ALLOW" | "DENY" | "DEFAULT">
): Record<string, "ALLOW" | "DENY"> {
  const result: Record<string, "ALLOW" | "DENY"> = {};

  for (const [legacyId, decision] of Object.entries(legacyOverrides)) {
    if (decision === "DEFAULT") continue;
    const mapping = LEGACY_PERMISSION_MAPPINGS_4_0[legacyId];
    if (!mapping) continue;

    if (decision === "DENY") {
      // DENY is conservative: deny all target capabilities
      for (const cap of mapping.targetCapabilities) {
        result[cap] = "DENY";
      }
    } else if (decision === "ALLOW") {
      // ALLOW is least-privilege: grant only safeSplitCapabilities to prevent escalation
      for (const cap of mapping.safeSplitCapabilities) {
        result[cap] = "ALLOW";
      }
    }
  }

  return result;
}
