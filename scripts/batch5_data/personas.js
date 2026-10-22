// Staff Personas and RBAC 4.0 Capability definitions
module.exports = {
  PERSONAS: {
    OWNER: {
      name: "Omar Hameed",
      role: "Platform Owner & Founder",
      badge: "OWNER (Master)",
      avatar: "OH",
      capabilities: [
        "console.dashboard.enter", "learning.progress.enter", "content.courses.enter", "content.curriculum.enter",
        "content.homepage.enter", "content.faq.enter", "content.tracks.enter", "commerce.payments.enter",
        "commerce.tiers.enter", "commerce.matrix.enter", "commerce.offers.enter", "commerce.loyalty.enter",
        "users.directory.enter", "users.detail.enter", "staff.console.enter", "support.desk.enter",
        "security.audit.enter", "security.trials.enter", "security.founder.enter", "system.health.enter",
        "system.settings.enter", "system.features.enter"
      ],
      breakGlass: true
    },
    CONTENT_LEAD: {
      name: "Zainab Tariq",
      role: "Curriculum & Media Lead",
      badge: "CONTENT_MANAGER",
      avatar: "ZT",
      capabilities: [
        "console.dashboard.enter", "learning.progress.enter", "content.courses.enter", "content.curriculum.enter",
        "content.homepage.enter", "content.faq.enter", "content.tracks.enter"
      ],
      breakGlass: false
    },
    SUPPORT_AGENT: {
      name: "Hamza Ali",
      role: "Student Support Specialist",
      badge: "SUPPORT_AGENT",
      avatar: "HA",
      capabilities: [
        "console.dashboard.enter", "learning.progress.enter", "users.directory.enter", "users.detail.enter",
        "support.desk.enter", "security.trials.enter"
      ],
      breakGlass: false
    },
    FINANCE_ADMIN: {
      name: "Ayesha Malik",
      role: "Billing & Financial Controller",
      badge: "FINANCE_ADMIN",
      avatar: "AM",
      capabilities: [
        "console.dashboard.enter", "commerce.payments.enter", "commerce.tiers.enter", "commerce.matrix.enter",
        "commerce.offers.enter", "commerce.loyalty.enter", "users.directory.enter", "system.settings.enter"
      ],
      breakGlass: false
    }
  },

  // Route Capability Mapping (Mirroring canonical navigation.ts)
  ROUTE_CAPABILITIES: {
    dashboard: "console.dashboard.enter",
    progress: "learning.progress.enter",
    courses: "content.courses.enter",
    content: "content.curriculum.enter",
    homepage: "content.homepage.enter",
    faq: "content.faq.enter",
    tracks: "content.tracks.enter",
    payments: "commerce.payments.enter",
    "membership-tiers": "commerce.tiers.enter",
    "access-matrix": "commerce.matrix.enter",
    offers: "commerce.offers.enter",
    rewards: "commerce.loyalty.enter",
    users: "users.directory.enter",
    "user-detail": "users.detail.enter",
    "platform-team": "staff.console.enter",
    support: "support.desk.enter",
    audit: "security.audit.enter",
    "trial-reviews": "security.trials.enter",
    "claim-owner": "security.founder.enter",
    health: "system.health.enter",
    settings: "system.settings.enter",
    features: "system.features.enter"
  }
};
