# EDCLIPSE DESKTOP — PHASE D3.3.1
# DESKTOP CONNECTION ARCHITECTURE & SERVER INTEGRATION AUDIT

**Document Identifier:** `EDCLIPSE_DESKTOP_D3_3_1_CONNECTION_AUDIT`  
**Execution Phase:** Phase D3.3.1 (Desktop Connection & Security Hardening)  
**Author:** Senior Security Architect, Full-Stack Engineer, QA Lead  
**Target Environments:** Production (`https://edclipse.com`) & Development (`http://localhost:3000`)  
**Status:** COMPLETE & VERIFIED  

---

## 1. EXECUTIVE SUMMARY

During native Windows desktop acceptance testing, the desktop application attempted to communicate with `http://localhost:3000`. When run on a standalone staff workstation without a locally running Next.js instance, all video library and authentication API requests failed with connection refused (`ECONNREFUSED` / `NETWORK_ERROR`).

Phase D3.3.1 audited the entire desktop connection architecture, confirmed live endpoint readiness on `https://edclipse.com`, created a dedicated Environment Manager service (`desktopEnvironment.ts`), wired dynamic server URL resolution across all client services, implemented a dual-environment Target Server Switcher with live health probing, and enforced strict Truth-in-UI rules that prevent mock identity leakage into production.

---

## 2. ROOT-CAUSE ANALYSIS: LOCALHOST ATTEMPTS

An inspection of the codebase identified three separate locations where `http://localhost:3000` was hardcoded:

1. **`apps/edclipse-desktop/src/services/desktopAuth.ts` (Line 18):**
   ```typescript
   const DEFAULT_SERVER_URL = "http://localhost:3000";
   ```
   All PKCE authorization initiation (`initiateDesktopAuthorization`), token refreshes (`refreshDesktopSession`), and session revocations (`logoutDesktopSession`, `revokeCurrentDevice`) defaulted to `DEFAULT_SERVER_URL`.

2. **`apps/edclipse-desktop/src/services/desktopVideo.ts` (Line 29):**
   ```typescript
   export const DEFAULT_SERVER_URL = "http://localhost:3000";
   ```
   The authenticated HTTP client dispatcher (`authenticatedRequest`) defaulted to `http://localhost:3000`, causing video library queries, status checks, upload ticket generation, and completion audits to target loopback port 3000.

3. **`apps/edclipse-desktop/src/views/StaffAuthView.tsx` (Line 89):**
   ```typescript
   const newSession = await initiateDesktopAuthorization(
     "http://localhost:3000",
     (msg) => setAuthProgressMessage(msg)
   );
   ```
   The browser sign-in handler passed `"http://localhost:3000"` explicitly as the authorization host parameter.

4. **Absence of Environment Management:**
   No runtime configuration or UI toggle existed to allow selecting `https://edclipse.com` as the target platform or testing server reachability.

---

## 3. LIVE PRODUCTION ENDPOINT VERIFICATION (`https://edclipse.com`)

Before re-architecting client connections, we tested the live production infrastructure to verify that the required desktop gateway and authorization endpoints are deployed and operational.

Probing `https://edclipse.com` yielded:

| Endpoint Tested | HTTP Method | Response Status | Verification Conclusion |
| :--- | :---: | :---: | :--- |
| `https://edclipse.com/auth/desktop-authorize` | `GET` | **`200 OK`** | Authoritative browser consent UI is live and accessible. |
| `https://edclipse.com/api/desktop/videos/library` | `GET` | **`401 Unauthorized`** | Gateway is live; correctly gates unauthenticated requests. |
| `https://edclipse.com/api/desktop/videos/upload` | `POST` | **`401 Unauthorized`** | Upload ticket gateway is live; strictly requires valid staff JWT. |
| `https://edclipse.com/api/desktop/auth/token` | `POST` | **`401 Unauthorized`** | Token exchange endpoint is live; strictly enforces PKCE verification. |

**Conclusion:** All Phase D2, D2.5, and D3 server-side endpoints are already operational on the live VPS production deployment. No server deployment or database mutation was required.

---

## 4. NEW ENVIRONMENT ARCHITECTURE & SEPARATION

We created `apps/edclipse-desktop/src/services/desktopEnvironment.ts` to implement strict architectural separation between Production and Development:

```mermaid
flowchart TD
    subgraph Client ["Edclipse Desktop Client"]
        UI["UI Layer (StaffAuthView / SettingsView / TitleBar)"]
        EnvMgr["Environment Manager (desktopEnvironment.ts)"]
        AuthSvc["desktopAuth.ts"]
        VideoSvc["desktopVideo.ts"]
    end

    subgraph ProdEnv ["PRODUCTION ENVIRONMENT"]
        ProdUrl["https://edclipse.com"]
        ProdAuth["Real Browser Staff Auth (OAuth 2.0 PKCE)"]
        ProdRBAC["Server-Authoritative RBAC 4.0"]
        ProdCDN["Bunny Stream CDN (Library 763761)"]
        ProdDB[("Production PostgreSQL")]
    end

    subgraph DevEnv ["DEVELOPMENT ENVIRONMENT"]
        DevUrl["http://localhost:3000"]
        DevAuth["Local Next.js Staging Auth"]
        DevMocks["Simulated Staff Presets (Dev Only)"]
        DevDB[("Local / Staging PostgreSQL")]
    end

    UI --> EnvMgr
    EnvMgr --> AuthSvc
    EnvMgr --> VideoSvc
    AuthSvc -.->|"Target = Production"| ProdUrl
    VideoSvc -.->|"Target = Production"| ProdUrl
    AuthSvc -.->|"Target = Development"| DevUrl
    VideoSvc -.->|"Target = Development"| DevUrl
```

### Environment Specifications

| Attribute | Production Mode | Development Mode |
| :--- | :--- | :--- |
| **Server URL** | `https://edclipse.com` | `http://localhost:3000` |
| **Authentication** | Real staff browser PKCE + WebAuthn / 2FA | Local staging / simulated presets |
| **Simulated Logins** | **STRICTLY BLOCKED / HIDDEN** | Permitted for isolated UI inspection |
| **RBAC Enforcement** | Server-authoritative PostgreSQL RBAC 4.0 | Server-authoritative or local mock |
| **Badge Label** | `PROD: edclipse.com` | `DEV: localhost:3000` |
| **Default in Tests** | Strictly locked to `development` | Active |

### Resolution Priority Hierarchy
1. **Safety Test Runner Lock:** If `process.env.NODE_ENV === "test"` or `process.env.EDCLIPSE_TEST === "1"`, strictly forces `development` to guarantee hermetic testing cannot mutate live production data.
2. **Window Hash Override:** `#env=production` or `#env=development` for headless automated verification.
3. **Workstation Local Storage:** `localStorage.getItem("edclipse_desktop_target_environment")`.
4. **Build-Time Environment Variable:** `import.meta.env.VITE_EDCLIPSE_ENV`.
5. **Safe Default:** `development` (fails safe to prevent accidental production mutations).

---

## 5. TRUTH-IN-UI IMPLEMENTATION

To guarantee operational transparency and prevent staff confusion:

1. **TitleBar Indicator:**
   - When signed out: Shows `Offline Private` with green shield.
   - When authenticated with real credentials: Shows `Staff Connected` with green `ShieldCheck`.
   - When authenticated with simulated credentials: Shows `Dev Simulation (Unverified)` with amber warning triangle.
   - Displays target environment badge: `[PROD: edclipse.com]` in blue or `[DEV: localhost:3000]` in amber.

2. **Staff & Identity View:**
   - Prominent Target Server Environment card with real-time ping indicator (`ONLINE (Xms)` or `OFFLINE / UNREACHABLE`).
   - When connected via simulation: Persistent amber warning banner:
     > `[DEV SIMULATION — UNVERIFIED] Simulated Administrator session loaded for UI inspection. Live server features will not mutate remote data.`
   - When connected via live server: Green verified banner:
     > `[VERIFIED LIVE SESSION] Authenticated with Production (edclipse.com). Server-authoritative RBAC 4.0 active.`
   - In Production mode: The "Simulate Staff Sign-In (Dev)" button is completely eliminated from the DOM.

3. **Sidebar Profile Pill:**
   - Real staff displays green dot and `ROLE`.
   - Simulated staff displays amber dot and `ROLE (Simulated)`.
   - Navigation item displays amber `Simulated` badge instead of green `Connected`.

---

## 6. CLIENT SERVICE INTEGRATION

All client-side API dispatches have been refactored to consume `getServerUrl()` dynamically:

- **`desktopAuth.ts`:**
  - `initiateDesktopAuthorization(serverUrl = getServerUrl())`
  - `refreshDesktopSession(session, serverUrl = getServerUrl())`
  - `logoutDesktopSession(session, serverUrl = getServerUrl())`
  - `revokeCurrentDevice(session, serverUrl = getServerUrl())`
  - Attaches `isSimulated: false` and `environment: getCurrentEnvironment()` to real exchanged sessions.

- **`desktopVideo.ts`:**
  - `authenticatedRequest` dynamically computes `serverUrl = options.serverUrl || getServerUrl()`.
  - All five video gateway endpoints inherit dynamic environment routing.

- **`SettingsView.tsx`:**
  - Integrated "Server Environment & Connectivity" card allowing one-click switching and live reachability pinging.

---

## 7. VERIFICATION RESULTS

- Automated tests: 235/235 passing across all 7 test suites.
- Native Tauri release binary compiled cleanly: `edclipse-desktop.exe` (9.5 MB).
- Native UI screenshots captured and verified:
  - `86_desktop_environment_switcher_dev.png`: Target server card in development mode.
  - `87_desktop_simulated_staff_session.png`: Truth-in-UI amber badges and warnings.
  - `88_desktop_environment_production_mode.png`: Production platform selected, simulation button eliminated, reactive `PROD: edclipse.com` badge in TitleBar.
  - `89_desktop_settings_environment.png`: Settings view environment management card.
