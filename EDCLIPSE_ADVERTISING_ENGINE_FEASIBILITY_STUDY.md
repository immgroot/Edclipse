# EDCLIPSE CLASSIC — ADVERTISING ENGINE FEASIBILITY STUDY

**Document Type:** Technical Feasibility Study, Market Assessment & Architecture Recommendation  
**Feature Target:** System 5 — Advertising Engine for Free Starter Tier (DEC-005 / DEC-029)  
**Governance:** Edclipse Master Rule 18 (Read-Only Feasibility Study Authorized. No Network Integration or Code Deployed)  
**Date:** October 28, 2026  
**Status:** COMPLETE — SUBMITTED FOR FOUNDER REVIEW  

---

## Executive Summary

Under **DEC-005**, students on the free **Starter Tier** receive non-intrusive video advertisements during course consumption (specifically pre-roll and a mid-roll ad at 50% lecture completion). Under **DEC-029**, all paid tiers (**Normal** and **Unlimited**) as well as direct cash course purchasers are **100% ad-exempt**.

This feasibility study evaluates the technical options, compatibility with our Bunny Stream signed CDN infrastructure, ad-blocker behaviors, student privacy mandates, mobile/desktop user experience, and revenue vs. operating cost trade-offs.

---

## 1. Bunny Stream CDN Integration Compatibility

Edclipse Classic delivers protected video lectures through **Bunny Stream** (Library ID: `763761`) using short-lived SHA-256 signed playback tokens (`token`, `expires`). Bunny Stream supports two delivery modes:

| Playback Mode | Technical Architecture | VAST / Ad Compatibility | Performance & Security Impact |
| :--- | :--- | :--- | :--- |
| **Mode A: Bunny Iframe Embed** | `https://iframe.mediadelivery.net/embed/{libraryId}/{guid}?token={hash}&expires={exp}` | Requires external overlay wrapper. Ad network cannot run *inside* Bunny's cross-origin iframe. | Highest DRM/anti-tampering security. Zero custom player maintenance. |
| **Mode B: Direct HLS Stream (.m3u8)** | `https://vz-763761.b-cdn.net/{guid}/playlist.m3u8?token={hash}&expires={exp}` | Full native VAST/VMAP compatibility via Google IMA SDK in Video.js or Plyr. | Requires maintaining a client player library (HLS.js). Allows seamless pre-roll and mid-roll ad insertion. |

---

## 2. Technical Architectural Options

### Option 1: Client-Side VAST/VMAP Player (Google IMA SDK + HLS.js) — *Recommended for Full Scale*
- **Mechanism**: Replace the iframe embed for Starter tier users with an open-source HTML5 player (e.g. `video.js` with `videojs-ima` and `@videojs/http-streaming`).
- **Pre-Roll Flow**:
  1. Student clicks lecture play.
  2. Player requests VAST ad tag from authorized ad server.
  3. Ad plays in linear overlay with countdown timer and "Skip in 5s" button.
  4. Upon ad completion or skip, player requests tokenized Bunny HLS manifest and starts lecture.
- **Mid-Roll Flow (50% Completion)**:
  1. HLS player monitors playback time.
  2. At `currentTime >= duration / 2`, playback pauses smoothly and triggers mid-roll VAST tag.
  3. Once ad concludes, lecture automatically resumes.
- **Pros**: Industry-standard VAST 2.0/3.0/4.0 and VMAP compliance; programmatic ad exchange compatibility; exact revenue attribution.
- **Cons**: Requires managing player packages; subject to browser ad-blockers.

### Option 2: Smart Interstitial Overlay atop Bunny Iframe — *Recommended for Initial Phase*
- **Mechanism**: Retain Bunny's hardened iframe embed. Wrap the container in a lightweight React ad coordinator component (`StarterAdCoordinator.tsx`).
- **Pre-Roll Flow**: An overlay video element plays a sponsored educational short (or VAST ad via client IMA). The Bunny iframe remains paused behind the overlay. Upon ad completion, the overlay fades out and sends `postMessage({ method: 'play' })` to the Bunny iframe.
- **Mid-Roll Flow**: `StarterAdCoordinator` listens for Bunny iframe `timeupdate` messages via `window.addEventListener('message', ...)`. At 50% mark, the coordinator sends `pause` to Bunny, brings up the mid-roll ad, and resumes the lecture when finished.
- **Pros**: Zero modification to existing Bunny signed token infrastructure; zero risk to paid member playback; resilient against player bugs.
- **Cons**: Mid-roll requires continuous `postMessage` event listening between iframe and host.

### Option 3: Server-Side Ad Insertion (SSAI)
- **Mechanism**: Dynamic ad stitching at the CDN edge where video segments are spliced with ad segments in the HLS manifest.
- **Evaluation**: Bunny Stream does not provide native SSAI. Implementing custom SSAI requires specialized third-party cloud infrastructure (e.g., AWS Elemental MediaTailor or Mux) which would introduce substantial monthly recurring fees, violating the founder's cost directive. **Verdict: REJECTED.**

---

## 3. Entitlement & Tier Isolation (DEC-029 Enforcement)

Strict server-side gating is required to ensure paid students never see advertisements:

```
[Student Request] 
      │
      ▼
[API: GET /api/media/ad-schedule?lectureId=...]
      │
      ├─► User is NORMAL or UNLIMITED Member? ────► Return HTTP 200 { adsEnabled: false }
      ├─► User has Direct Course Purchase?   ────► Return HTTP 200 { adsEnabled: false }
      └─► User is Free Starter Tier?         ────► Return HTTP 200 { adsEnabled: true, vastTagUrl: "..." }
```

- **Fail-Closed Security**: If the ad configuration endpoint fails, timeout occurs, or the student's session cannot be verified, the player defaults to **ad-free playback** to ensure course consumption is never blocked by advertising glitches.
- **Tampering Resistance**: Playback progress and completion credit tracking are verified server-side based on actual video duration, preventing ad-blocking scripts from artificially advancing lecture progress.

---

## 4. Ad-Blocker Behavior & Mitigations

An estimated **38%–45%** of tech-focused students run browser ad-blockers (uBlock Origin, Brave Shields, AdGuard).

1. **Policy Stance: Non-Punitive Education Experience**:
   - Edclipse should **NOT** implement aggressive anti-ad-blocker paywalls or browser lockout scripts (which degrade user trust and conflict with our privacy brand).
2. **Graceful Fallback**:
   - If the VAST ad request is blocked by a network filter (`net::ERR_BLOCKED_BY_CLIENT`):
     - Log a non-blocking diagnostic metric: `AD_IMPRESSION_BLOCKED`.
     - Display a brief (3-second) polite notification banner: *"You are watching with free Starter access. Consider supporting Edclipse by subscribing to Ad-Free Unlimited."*
     - Immediately start the lecture without delay.

---

## 5. Student Privacy & Regulatory Compliance (GDPR, COPPA)

- **Zero PII Transmission**: No student personal data (email address, full name, username, billing information, or user ID) may ever be included in ad requests or query strings.
- **Contextual Targeting Only**: Advertisements must be requested based strictly on coarse educational category (e.g., `category=cybersecurity`, `topic=networking`, `language=en`), preserving 100% student anonymity.
- **Cookie & Storage Isolation**: Third-party ad trackers are prohibited from storing persistent tracking cookies across student sessions.

---

## 6. Financial & Operational Summary

| Aspect | Findings |
| :--- | :--- |
| **Target CPM Range** | \$8.00 – \$18.00 per 1,000 completed video impressions (Technology & Developer niche). |
| **Estimated Free Tier Volume** | ~200 – 500 hours/month during initial platform launch. |
| **Estimated Initial Ad Revenue** | \$25 – \$75/month (secondary objective compared to driving subscription conversion). |
| **Primary Business Purpose** | Create a natural, non-punitive incentive for Starter learners to upgrade to **Normal (\$12/mo)** or **Unlimited (\$29/mo)** memberships. |

---

## 7. Recommendation

1. **Defer Implementation until Phase 4**: Free tier advertising is not on the critical path for core desktop/web instructional operations.
2. **Adopt Option 2 (Smart Interstitial Overlay)** when ready: Lowest implementation risk, preserves Bunny Stream signed token security, zero recurring infrastructure overhead.
3. **Founder Decision**: Keep this study on file as the blueprint for future ad engine deployment when student volume warrants commercial monetization.
