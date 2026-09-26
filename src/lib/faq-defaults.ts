export interface DefaultFAQ {
  question: string;
  answer: string;
  category: "GETTING_STARTED" | "FREE_TRIAL" | "MEMBERSHIPS" | "COURSES" | "WALLET_AND_PAYMENTS" | "LOYALTY_AND_REFERRALS" | "ACCOUNT_AND_SECURITY" | "SUPPORT";
  displayOrder: number;
}

export const DEFAULT_FAQS: DefaultFAQ[] = [
  // 1. GETTING_STARTED
  {
    category: "GETTING_STARTED",
    question: "What is Edclipse?",
    answer: "Edclipse is a private, curated premium learning platform delivering high-value technical courses with forensic anti-piracy protections, flexible access tiers, and focused curriculum delivery.",
    displayOrder: 1,
  },
  {
    category: "GETTING_STARTED",
    question: "What happens after my account is approved?",
    answer: "When an administrator approves your verified registration, your account enters the Free Tier. You gain full dashboard and catalog access, an Edclipse Wallet, and an available 1-time 24-hour course trial.",
    displayOrder: 2,
  },
  {
    category: "GETTING_STARTED",
    question: "What is the Free Tier?",
    answer: "The Free Tier is our foundational platform membership with zero recurring charges. It allows you to explore course syllabi, sample lessons with a 24-hour free trial, maintain your wallet, and purchase individual courses or membership plans whenever you are ready.",
    displayOrder: 3,
  },
  {
    category: "GETTING_STARTED",
    question: "Can I browse courses without a membership?",
    answer: "Yes. Free Tier students can browse the complete course catalog, view curriculum outlines, preview course materials, and inspect course details at any time without an active subscription.",
    displayOrder: 4,
  },

  // 2. FREE_TRIAL
  {
    category: "FREE_TRIAL",
    question: "How does the 24-hour free trial work?",
    answer: "Every learner is entitled to exactly one lifetime 24-hour trial on a course of their choice. During the 24-hour window, you have full streaming access to all lectures in that selected course.",
    displayOrder: 5,
  },
  {
    category: "FREE_TRIAL",
    question: "When does my trial timer begin?",
    answer: "Your 24-hour trial timer begins strictly when you click 'Activate 24-Hour Free Trial' on a specific course page. It does NOT start upon registration, email verification, admin approval, or login.",
    displayOrder: 6,
  },
  {
    category: "FREE_TRIAL",
    question: "Can I choose another trial course?",
    answer: "No. The 24-hour trial is strictly one-time per account across all courses. Once activated, your trial allowance is consumed (1 of 1 used) and cannot be transferred to another course.",
    displayOrder: 7,
  },
  {
    category: "FREE_TRIAL",
    question: "What happens when my trial expires?",
    answer: "After 24 hours, lecture streaming for the trial course locks, prompting you to enroll or purchase. Your course status updates to Expired, but all your learning progress, notes, and bookmarks are 100% preserved.",
    displayOrder: 8,
  },
  {
    category: "FREE_TRIAL",
    question: "Will I lose my course progress?",
    answer: "Never. All your lecture completion records, video watch positions, notes, and bookmarks are permanently preserved in the database even if a trial or subscription expires.",
    displayOrder: 9,
  },

  // 3. MEMBERSHIPS
  {
    category: "MEMBERSHIPS",
    question: "What is a course allowance?",
    answer: "A course allowance is the total number of included courses you can select and unlock during an active membership period (for example, 4 or 5 courses under the Welcome Offer).",
    displayOrder: 10,
  },
  {
    category: "MEMBERSHIPS",
    question: "How do membership course selections work?",
    answer: "While your membership is active, visit any eligible course and click 'Select with Allowance'. This unlocks the course for the full duration of your subscription and decrements your remaining allowance by 1.",
    displayOrder: 11,
  },
  {
    category: "MEMBERSHIPS",
    question: "What happens to subscription courses when membership expires?",
    answer: "When your membership period ends, access to courses unlocked via your subscription allowance pauses until you renew your membership. All your progress and bookmarks remain safe.",
    displayOrder: 12,
  },
  {
    category: "MEMBERSHIPS",
    question: "What happens to unused course selections?",
    answer: "Unused course selections expire along with your subscription period. When you renew or purchase a new membership, a fresh allowance grant is provisioned.",
    displayOrder: 13,
  },
  {
    category: "MEMBERSHIPS",
    question: "Can I purchase another membership before mine expires?",
    answer: "No. Edclipse enforces a strict anti-stacking rule. You cannot stack overlapping subscriptions. You can renew once your current subscription period concludes.",
    displayOrder: 14,
  },
  {
    category: "MEMBERSHIPS",
    question: "What is the Welcome Offer?",
    answer: "The Welcome Offer is a special discounted membership (e.g., $5.99 for 45 days with 4 course selections and bonus loyalty points) available exclusively for your very first subscription.",
    displayOrder: 15,
  },
  {
    category: "MEMBERSHIPS",
    question: "Why can I only use the Welcome Offer once?",
    answer: "The Welcome Offer is reserved exclusively for first-time subscribers. Once you have held a subscription, subsequent renewals use standard membership plans or returning subscriber offers.",
    displayOrder: 16,
  },

  // 4. COURSES
  {
    category: "COURSES",
    question: "Can I buy a course without membership?",
    answer: "Yes! You can purchase standalone courses directly using your stored Edclipse Wallet balance. Standalone course purchases unlock permanent access and never consume your membership course allowance.",
    displayOrder: 17,
  },
  {
    category: "COURSES",
    question: "Do standalone course purchases expire when a subscription ends?",
    answer: "No. Independent paid course purchases are decoupled from membership subscriptions and remain active permanently.",
    displayOrder: 18,
  },

  // 5. WALLET_AND_PAYMENTS
  {
    category: "WALLET_AND_PAYMENTS",
    question: "What is the Edclipse Wallet?",
    answer: "The Edclipse Wallet is a stored-balance digital ledger linked to your account. You can use wallet funds to purchase courses or activate membership subscriptions instantly with zero delay.",
    displayOrder: 19,
  },
  {
    category: "WALLET_AND_PAYMENTS",
    question: "How do I get money added to my Wallet?",
    answer: "Wallet funds can be credited through administrative deposits or verified external payment requests. Contact administration or submit a Discord support ticket to add funds.",
    displayOrder: 20,
  },
  {
    category: "WALLET_AND_PAYMENTS",
    question: "How do I buy a membership using Wallet balance?",
    answer: "Navigate to your Account or click 'Subscribe' in the navbar, select an eligible plan, and click 'Pay with Wallet'. If your wallet has sufficient funds, the purchase completes immediately with an instant verified receipt.",
    displayOrder: 21,
  },
  {
    category: "WALLET_AND_PAYMENTS",
    question: "What is Quick Purchase?",
    answer: "Quick Purchase is our external payment request workflow. It allows you to order a membership without pre-loading wallet balance by generating an official payment request and Order ID.",
    displayOrder: 22,
  },
  {
    category: "WALLET_AND_PAYMENTS",
    question: "What is an Order ID?",
    answer: "An Order ID (e.g., EDC-SUB-7K29P4) is a unique, secure reference generated when you create a Quick Purchase request. You provide this ID when submitting your external payment.",
    displayOrder: 23,
  },
  {
    category: "WALLET_AND_PAYMENTS",
    question: "How do I submit an external payment?",
    answer: "1. Choose Quick Purchase to generate an Order ID. 2. Complete payment via the supported external method. 3. Open an Edclipse Discord payment ticket. 4. Provide your Order ID and payment receipt. 5. Await admin verification.",
    displayOrder: 24,
  },
  {
    category: "WALLET_AND_PAYMENTS",
    question: "Why do I need to send my Order ID?",
    answer: "Your Order ID allows administrators to immediately match your payment with your account and activate your membership with 100% accuracy.",
    displayOrder: 25,
  },
  {
    category: "WALLET_AND_PAYMENTS",
    question: "Does creating an Order activate my membership?",
    answer: "No. Creating an order generates an Awaiting Payment request. Your membership does NOT activate until an administrator verifies your payment.",
    displayOrder: 26,
  },
  {
    category: "WALLET_AND_PAYMENTS",
    question: "When does my externally paid membership activate?",
    answer: "Your membership activates immediately once an administrator verifies your external payment in the Admin Console. You will receive an on-platform notification when activated.",
    displayOrder: 27,
  },
  {
    category: "WALLET_AND_PAYMENTS",
    question: "Where can I check my payment status?",
    answer: "You can view the real-time status of all your orders and receipts under the 'Payment & Order History' section on your Account page.",
    displayOrder: 28,
  },
  {
    category: "WALLET_AND_PAYMENTS",
    question: "What happens if my payment is rejected?",
    answer: "If a payment cannot be verified, the order status changes to Rejected with an administrative note. No funds are charged, and you can submit a new request or contact support.",
    displayOrder: 29,
  },

  // 6. LOYALTY_AND_REFERRALS
  {
    category: "LOYALTY_AND_REFERRALS",
    question: "How do referrals work?",
    answer: "Every student receives a unique referral link on their Account page. Share your link with friends. When a friend registers and completes their first paid subscription purchase, you qualify for referral rewards.",
    displayOrder: 30,
  },
  {
    category: "LOYALTY_AND_REFERRALS",
    question: "When do referral points become qualified?",
    answer: "Referral points (+50 points) qualify only after your referred friend completes a verified paid subscription purchase. Free Tier registrations alone do not qualify.",
    displayOrder: 31,
  },
  {
    category: "LOYALTY_AND_REFERRALS",
    question: "How do Loyalty Points work?",
    answer: "Loyalty points are earned through qualified referrals and promotional purchase bonuses. Points accumulate in your loyalty balance and can be redeemed for valuable rewards.",
    displayOrder: 32,
  },
  {
    category: "LOYALTY_AND_REFERRALS",
    question: "How do I redeem Rewards?",
    answer: "Visit the Loyalty & Rewards section on your Account page. If you have enough points and no conflicting active subscription, click 'Redeem Reward' to claim a free 45-day membership.",
    displayOrder: 33,
  },

  // 7. ACCOUNT_AND_SECURITY & 8. SUPPORT
  {
    category: "ACCOUNT_AND_SECURITY",
    question: "Why does video playback display my email address?",
    answer: "Edclipse utilizes a dynamic, moving forensic watermark displaying your masked email and student ID over video playback. This protects our proprietary course media against unauthorized screen scraping and piracy.",
    displayOrder: 34,
  },
  {
    category: "ACCOUNT_AND_SECURITY",
    question: "Can I share my account with others?",
    answer: "No. Edclipse enforces single-device concurrent session security. Logging in on a new device automatically terminates active sessions on previous devices.",
    displayOrder: 35,
  },
  {
    category: "SUPPORT",
    question: "How do I contact Edclipse support?",
    answer: "You can contact our support team anytime by opening a ticket on our official Edclipse Discord server via the 'Open Edclipse Discord' button in our Help Center or on your Account page.",
    displayOrder: 36,
  },
];
