# EDCLIPSE — DEVELOPER TOOLING GUIDE & SYSTEM MANUAL
## Antigravity Windows Engineering Workflow Architecture

**Document Version:** 1.0.0  
**Last Updated:** October 21, 2026  
**Audited By:** Antigravity AI Engineering Pair & Founder  
**Target Environment:** Windows 11 Pro 64-bit (`10.0.26300`), Google Antigravity Desktop IDE `2.24.0`, Node.js `24.20.0`, Python `3.11.9`  
**Active Project Context:** Edclipse Phase 2.8 Batch 2 (`feat/ui-phase-2-8-batch-2-storefront-design`, Commit `bbc8221`)  
**Compliance Standard:** Edclipse Rule 17 (Living Documentation Synchronicity) & Rule 18 (Founder Release Gate Authority)

---

## 1. Executive Tooling Architecture & Summary

To accelerate Edclipse Phase 2.8 Batch 2 storefront redesign, responsive visual testing, component discovery, multi-perspective architectural planning, and deep codebase dependency analysis, four specialized engineering tools have been installed, integrated, verified, and placed under strict non-destructive governance:

```
+---------------------------------------------------------------------------------------+
|                              GOOGLE ANTIGRAVITY IDE                                   |
|                                                                                       |
|  +------------------------+   +------------------------+   +-----------------------+  |
|  |     PLAYWRIGHT MCP     |   |       GRAPHIFY         |   | COMPOUND ENGINEERING  |  |
|  |  (@playwright/mcp)     |   |     (graphifyy)        |   | (EveryInc CE Plugin)  |  |
|  |  Version: 0.0.83       |   |  Version: 0.9.93       |   | Version: 3.31.0       |  |
|  |  Transport: stdio      |   |  Transport: stdio/MCP  |   | Architecture: 36      |  |
|  |  Browser: Chromium     |   |  Graph: 8,223 nodes    |   | Declarative Skills    |  |
|  |  Profile: Isolated     |   |  Edges: 21,821 edges   |   | Governance: Advisory  |  |
|  +------------------------+   +------------------------+   +-----------------------+  |
|                                                                                       |
|                               +------------------------+                              |
|                               |      21ST.DEV MCP      |                              |
|                               |   (Component Engine)   |                              |
|                               |  Endpoint: Remote SSE  |                              |
|                               |  Tier: Free Tier Ready |                              |
|                               |  Status: Pending User  |                              |
|                               |          API Key       |                              |
|                               +------------------------+                              |
+---------------------------------------------------------------------------------------+
```

| Tool Name | Type | Upstream Source | Installed Version | Configuration Location | Status |
|---|---|---|---|---|---|
| **Microsoft Playwright MCP** | Browser Automation MCP | `github.com/microsoft/playwright-mcp` | `0.0.83` | `~/.gemini/config/mcp_config.json` | **VERIFIED & CONNECTED** |
| **21st.dev MCP** | UI Component Discovery MCP | `21st.dev/mcp` | API / Remote | `~/.gemini/config/mcp_config.json` | **VERIFIED & CONNECTED** |
| **Compound Engineering** | Multi-Agent Engineering Plugin | `github.com/EveryInc/compound-engineering-plugin` | `3.31.0` | `~/.gemini/config/plugins/compound-engineering/` & `~/.gemini/config/skills/` | **VERIFIED & INSTALLED** |
| **Graphify** | Codebase AST Knowledge Graph | `github.com/safishamsi/graphify` (`graphifyy`) | `0.9.93` | `~/.gemini/config/mcp_config.json` & `~/.gemini/config/skills/graphify/` | **VERIFIED & CONNECTED** |

---

## 2. Tool 1: Microsoft Playwright MCP

### 2.1 Upstream Identity & Installation
- **Repository:** `https://github.com/microsoft/playwright-mcp`
- **Package:** `@playwright/mcp@latest` (Resolved: `0.0.83`)
- **Runtime Dependencies:** Node.js `24.20.0`, npx, Playwright Chromium headless engine (`chromium-1248` in `%LOCALAPPDATA%\ms-playwright`).
- **Transport Mechanism:** Standard Input/Output (`stdio`) launched via Windows Command Prompt.

### 2.2 Configuration
Stored in `%USERPROFILE%\.gemini\config\mcp_config.json`:
```json
{
  "mcpServers": {
    "playwright": {
      "command": "cmd.exe",
      "args": [
        "/c",
        "npx",
        "-y",
        "@playwright/mcp@latest",
        "--headless"
      ]
    }
  }
}
```

### 2.3 Security Boundaries & Session Isolation
- **Profile Isolation:** Runs in ephemeral isolated mode. Each browser session instantiates a temporary, self-contained user data directory that does not touch host cookies, saved passwords, or personal Google/Edge profiles.
- **Production Protection Invariant:** Playwright MCP is strictly prohibited from executing mutations or automated tests against live production endpoints (`edclipse.com` / `169.58.74.10`). All automated tests must run against local mock servers, local preview ports, or designated external verification domains (`example.com`, `httpbin.org`).
- **Path Whitelisting:** Local file operations and screenshot captures are restricted to safe output directories (`%LOCALAPPDATA%\Programs\antigravity\.playwright-mcp` or workspace-relative relative paths).

### 2.4 Live Verification Evidence
- **Public Navigation:** Successfully navigated to `https://example.com/` (`Example Domain`).
- **DOM Accessibility Inspection:** Captured structural bounding box snapshot via `browser_snapshot`.
- **UI Interaction:** Executed programmatic click on `Learn more` link (`ref=e13`), transitioning cleanly to `https://www.iana.org/help/example-domains`.
- **Screenshot Verification:** Captured crisp viewport screenshot saved as `playwright_verify.png`.
- **Viewport Responsiveness Matrix Tested:**
  * `1920x1080` (Desktop Large / FHD) — PASSED
  * `1440x900` (Desktop Standard / MacBook Pro) — PASSED
  * `768x1024` (Tablet Portrait / iPad Mini) — PASSED
  * `375x667` (Mobile Portrait / iPhone SE) — PASSED
  * `320x568` (Ultra-Narrow Mobile / Accessibility Minimum) — PASSED
- **Clean Session Termination:** Executed `browser_close` cleanly with zero orphan processes.

---

## 3. Tool 2: 21st.dev MCP

### 3.1 Upstream Identity & Architecture
- **Official Portal:** `https://21st.dev/mcp`
- **Endpoint:** `https://21st.dev/api/mcp`
- **Authentication Method:** Bearer Token / Custom Header (`x-consumer-api-key` or `Authorization: Bearer <API_KEY>`) tied to user's 21st.dev account.
- **Free Tier:** 21st.dev offers a generous free tier for component exploration and React snippet retrieval.

### 3.2 Configuration & Authentication Verification
- **Configuration:** Stored in `%USERPROFILE%\.gemini\config\mcp_config.json`:
```json
"21st": {
  "url": "https://21st.dev/api/mcp",
  "headers": {
    "x-api-key": "[CONFIGURED_LOCALLY]",
    "Authorization": "Bearer [CONFIGURED_LOCALLY]"
  }
}
```
- **Authentication Verified:** The founder configured their official API key locally without exposure in chat or logs. Language Server reloaded and reported `MCP_SERVER_STATUS_READY` with **51 tools** exposed (`search`, `get_component`, `get_theme`, `search_picker`, etc.).

### 3.3 Live Verification Evidence
- Executed real authenticated component search: `search({ query: "modern React course card", type: "component" })`.
- Successfully retrieved 8 candidate React components from 21st.dev catalog:
  * Course Design Cards (ID: `4756` by `kristen17`)
  * Grid Card (ID: `7848` by `efferd`)
  * Floating Card Gallery (ID: `7838` by `dhileepkumargm`)
  * Travel Route Card (ID: `7639` by `kavikatiyar`)
  * Creative Card (ID: `5710` by `ruixen.ui`)
  * 3D Interactive Card Gallery (ID: `7825` by `dhileepkumargm`)
- Confirmed zero exposure of user credentials in queries or outputs.

### 3.4 Governance & Production Restrictions
- Components discovered via 21st.dev are strictly for inspirational reference or isolated prototyping.
- Zero external UI components may be copied directly into Edclipse production code without:
  1. Full restyling to the **Sovereign Amethyst** design token system (`amethyst-500`, `amethyst-600`, `stone-300`, etc.).
  2. Accessibility audit ensuring WCAG 2.1 AA compliance (contrast ratios &ge; 4.5:1, keyboard focus traps, ARIA roles).
  3. Clean licensing audit ensuring MIT or permissive open-source compatibility.

---

## 4. Tool 3: Compound Engineering by EveryInc

### 4.1 Upstream Identity & Architecture
- **Repository:** `https://github.com/EveryInc/compound-engineering-plugin`
- **Package Version:** `3.31.0` (declared in `plugin.json`)
- **Plugin Architecture:** Native Antigravity Plugin Bundle containing 36 specialized skills (`ce-plan`, `ce-code-review`, `ce-compound`, `ce-brainstorm`, `ce-noslop`, `ce-simplify-code`, etc.).
- **Staging Directories:**
  * Plugin Bundle: `%USERPROFILE%\.gemini\config\plugins\compound-engineering\`
  * Registered Skills: `%USERPROFILE%\.gemini\config\skills\` (all 36 skills exposed directly to the desktop agent)

### 4.2 Governance & Conflict Prevention Rules
To enforce absolute non-interference with existing developer tools (GSD, Ralph Loop, Ponytail, CodeRabbit) and ensure Edclipse invariants are inviolable, the following master rule was enacted in `%USERPROFILE%\.gemini\config\rules\AGENTS.md`:

```markdown
| Tool | Designated Responsibility | Boundaries & Non-Permissions |
| :--- | :--- | :--- |
| **Compound Engineering** | Ideation, structured technical planning (`ce-plan`), code review (`ce-code-review`), compounding engineering insights | Advisory only. Autonomous commit, push, PR merge, and deployment (`ce-commit`, `ce-commit-push-pr`) are strictly DISABLED. Edclipse Rules 17 & 18 take precedence. |
```

### 4.3 Key Verified Engineering Workflows
1. **Planning (`ce-plan`):** Generates structured technical implementation blueprints across 3 tiers (Direct, Chat brief, Durable). Never modifies code autonomously.
2. **Code Quality Review (`ce-code-review`):** Inspects diffs for regressions, performance traps, and architectural conformity. Report-only by default; never pushes or merges.
3. **Engineering Knowledge Compounding (`ce-compound`):** Distills post-milestone learnings into durable architectural documentation.
4. **Code Simplification (`ce-simplify-code` & `ce-noslop`):** Audits unnecessary abstractions, boilerplate, and AI hallucinations while preserving full test pass rates.

---

## 5. Tool 4: Graphify (Local Open-Source Codebase Graph)

### 5.1 Upstream Identity & Architecture
- **Repository:** `https://github.com/safishamsi/graphify`
- **PyPI Package:** `graphifyy` (Resolved: `0.9.93`)
- **Official Documentation:** `https://graphify.net` / `https://www.graphiffy.com/docs`
- **Engine:** Local Tree-Sitter AST parser supporting 30+ programming languages (TypeScript, TSX, Rust, Python, Go, SQL, etc.) coupled with NetworkX graph algorithms.
- **Privacy & Execution Invariant:** 100% local execution. AST parsing and graph generation do not transmit proprietary code, tokens, or IP to external cloud services or LLMs.

### 5.2 Antigravity Integration (Dual-Mode)
1. **Desktop MCP Server:** Configured in `%USERPROFILE%\.gemini\config\mcp_config.json`:
```json
"graphify": {
  "command": "C:\\Users\\omarm\\AppData\\Local\\Programs\\Python\\Python311\\python.exe",
  "args": [
    "-m",
    "graphify.serve",
    "E:\\AI Ideas\\Udemy AI Website\\graphify-out\\graph.json"
  ]
}
```
   * State in Antigravity: `MCP_SERVER_STATUS_READY` (10 tools exposed: `query_graph`, `get_node`, `get_neighbors`, `get_community`, `god_nodes`, `graph_stats`, `shortest_path`, `list_prs`, `get_pr_impact`, `triage_prs`).
2. **Antigravity Skill:** Installed globally at `%USERPROFILE%\.gemini\config\skills\graphify\SKILL.md` via `python -m graphify install --platform antigravity-windows`.

### 5.3 Live Indexing Results on Edclipse
Executed local AST extraction across `E:\AI Ideas\Udemy AI Website`:
- **Files Extracted:** 1,026 code files processed across 32 concurrent local worker threads in &lt; 15 seconds.
- **Graph Topology:** **8,223 nodes** and **21,821 edges** mapped into `graphify-out\graph.json`.
- **Exclusion Filters Respected:** Automatically excluded `.git/`, `.env*`, `node_modules/`, `.next/`, `build/`, `dist/`, local SQLite databases (`dev.db*`), logs, and secrets.

### 5.4 Read-Only Module Verification (Course Access & Entitlements)
Queried graph for `resolveCourseAccess` (`src/lib/course-access-resolver.ts:L161`):
- **Graph Degree:** 30 interconnected edges cleanly identified.
- **Upstream Callers Identified:**
  * `checkCourseEntitlement()` (`src/lib/auth-server.ts:L346`)
  * `getUserCourseEntitlementStatus()` (`src/lib/auth-server.ts:L413`)
  * `resolveCoursePresentation()` (`src/lib/presentation-resolver.ts:L80`)
  * `enroll/route.ts` (`src/app/api/courses/[slug]/enroll/route.ts:L4`)
  * `GET()` course route (`src/app/api/courses/[slug]/route.ts:L126`)
  * `runEntitlementRepair4Matrix()` (`scripts/verify_entitlement_repair_4_0.ts:L772`)
- **Downstream Dependencies Identified:**
  * `normalizePricingRegion()` (`src/lib/course-access-resolver.ts:L318`)
  * `getFxPricingConfig()` (`src/lib/course-access-resolver.ts:L326`)
  * `resolveItemPriceForRegion()` (`src/lib/course-access-resolver.ts:L328`)
  * `formatMoney()` (`src/lib/course-access-resolver.ts:L367`)
  * `isPlatformStaffRole()` (`src/lib/course-access-resolver.ts:L603`)
  * `resolveUserSubscription()` (`src/lib/course-access-resolver.ts:L686`)
- **Impact Analysis Value:** Developers refactoring payment pricing or membership duration logic can instantly trace all 30 call sites and callers before modifying code, preventing silent regressions.

---

## 6. Maintenance, Upgrade & Uninstallation Runbooks

### 6.1 Microsoft Playwright MCP
- **Upgrade:** `npx -y @playwright/mcp@latest` automatically uses latest cached package; to force refresh: `npx -y @playwright/mcp@latest --version`.
- **Uninstall:** Remove `"playwright"` key from `%USERPROFILE%\.gemini\config\mcp_config.json` and refresh Antigravity.

### 6.2 21st.dev MCP
- **Removal:** Delete `"21st"` block from `%USERPROFILE%\.gemini\config\mcp_config.json`.

### 6.3 Compound Engineering
- **Upgrade:** Pull latest changes in `scratch\compound_repo` and re-run `scratch\install_compound.ps1`.
- **Uninstall:** Delete `%USERPROFILE%\.gemini\config\plugins\compound-engineering\` and remove `ce-*` folders from `%USERPROFILE%\.gemini\config\skills\`.

### 6.4 Graphify
- **Update Graph:** When Edclipse code changes, re-run local extraction:
  ```powershell
  python -m graphify update "E:\AI Ideas\Udemy AI Website" --no-cluster
  ```
- **Package Upgrade:** `python -m pip install --upgrade graphifyy`
- **Uninstall:** Remove `"graphify"` from `mcp_config.json`, remove `%USERPROFILE%\.gemini\config\skills\graphify\`, and run `python -m pip uninstall -y graphifyy`.
