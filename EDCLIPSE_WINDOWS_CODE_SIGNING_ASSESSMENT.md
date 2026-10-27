# EDCLIPSE CLASSIC — WINDOWS CODE SIGNING ASSESSMENT

**Document Type:** Security Architecture Assessment & Certificate Procurement Analysis  
**Target:** Desktop Standalone Installer & Gate 6 Readiness (Edclipse Desktop v1.2.3+)  
**Governance:** Edclipse Master Rule 18 (Planning & Analysis ONLY. Zero Purchases, Zero Installer Builds, Gate 6 Locked)  
**Date:** October 28, 2026  
**Status:** COMPLETE — SUBMITTED FOR FOUNDER REVIEW  

---

## Executive Summary

To release a production-grade Windows standalone installer (`.exe` or `.msi`) for the **Edclipse Desktop Control Center**, the executable and NSIS installer bundle must be digitally signed with a trusted Authenticode certificate. Unsigned binaries trigger severe **Microsoft Defender SmartScreen warnings** ("Windows protected your PC — Unknown Publisher"), destroying student trust and blocking installation.

Since the CA/Browser Forum mandate of June 1, 2023, **all code-signing private keys** (both Standard OV and Extended Validation EV) must be stored in hardware security modules (HSM) certified to FIPS 140-2 Level 2 or Common Criteria EAL 4+. Software `.pfx` files stored on developer laptops are permanently obsolete.

This assessment analyzes signing options, certificate authorities, cloud HSM architectures, SmartScreen reputation mechanics, and CI/CD security to establish the procurement roadmap.

---

## 1. Comparative Analysis: Signing Approaches

| Assessment Pillar | Standard Organization Validation (OV) | Extended Validation (EV) | Microsoft Azure Trusted Signing (MACS) |
| :--- | :--- | :--- | :--- |
| **Windows SmartScreen Trust** | **Delayed Reputation**. Triggers SmartScreen warnings until hundreds of unique downloads are observed by Microsoft telemetry. | **Instant Reputation**. SmartScreen warnings eliminated immediately upon release. | **Instant Reputation**. Directly backed by Microsoft Identity Verification. Zero warnings. |
| **Private Key Storage** | Hardware USB Dongle (SafeNet) or Cloud HSM. | Hardware USB Dongle or Cloud HSM. | Native Cloud HSM within Microsoft Azure. Zero physical dongles. |
| **Annual Operating Cost** | \$250 – \$350 / year | \$450 – \$650 / year | **~\$120 / year** (\$9.99/mo subscription + \$0.01/signature). |
| **Verification Requirements** | Standard business registration & phone verification. | In-depth legal vetting, D-U-N-S number, and identity verification. | Azure Subscription, Microsoft Entra ID tenant, Organization Identity Vetting. |
| **CI/CD Automation** | Difficult with physical USB token; requires costly Cloud HSM add-on (\$200+/yr). | Difficult with physical USB; requires Cloud HSM add-on. | **Seamless Native GitHub Actions & Azure DevOps** via federated OpenID Connect (OIDC). |
| **Tauri / NSIS Compatibility** | Compatible via `signtool.exe`. | Compatible via `signtool.exe`. | Compatible via `Azure SignTool` CLI wrapper. |

---

## 2. Windows SmartScreen Reputation Mechanics

SmartScreen operates as a reputation-based gatekeeper:
1. **Unsigned Executables**: Blocked by default with red/yellow warning. Requires clicking *"More info"* → *"Run anyway"*.
2. **OV Signed Executables**: Avoids the "Unknown Publisher" flag, but still displays SmartScreen warnings until Microsoft's telemetry records several hundred clean, incident-free downloads across diverse IP addresses.
3. **EV / Azure Trusted Signed Executables**: Inherit instant trust. The installer launches immediately without warning dialogues.

**Verdict**: Releasing with standard OV would generate significant student friction and support desk tickets during initial rollout. **EV or Azure Trusted Signing is strictly required for a commercial platform.**

---

## 3. Recommended Solution: Microsoft Azure Trusted Signing

**Azure Trusted Signing** (formerly Microsoft Azure Code Signing / MACS) is Microsoft's first-party cloud signing service:

### Why Azure Trusted Signing is Optimal for Edclipse:
1. **Lowest Total Cost of Ownership**: Approximately **\$120/year** (\$9.99/month), compared to \$500–\$700/year for traditional DigiCert or Sectigo EV certificates.
2. **Zero Physical Dongles**: Eliminates the operational hazard of physical USB security dongles (which cannot be easily shared or used in remote CI/CD).
3. **Instant SmartScreen Reputation**: Because signatures originate from Microsoft's vetted cloud PKI, executables receive immediate reputation.
4. **CI/CD Security via OIDC**: GitHub Actions authenticates to Azure using short-lived federated tokens. No long-lived certificate passwords or private keys are stored in GitHub Secrets.

---

## 4. Tauri 2.0 & NSIS Signing Workflow Integration

In `apps/edclipse-desktop/src-tauri/tauri.conf.json`, Tauri supports external signing hooks:

```json
{
  "bundle": {
    "windows": {
      "signCommand": "AzureSignTool sign -kvu https://edclipse-kv.vault.azure.net -kvi $AZURE_CLIENT_ID -kvs $AZURE_CLIENT_SECRET -kvc edclipse-codesign-cert -tr http://timestamp.digicert.com -td sha256 %1"
    }
  }
}
```

The signing workflow executes deterministically:
1. Compile Rust Tauri application binary (`edclipse-desktop.exe`).
2. Sign the inner `.exe` with Authenticode SHA-256 and RFC 3161 timestamping.
3. Pack the signed binary into the NSIS setup installer (`Edclipse_Setup_v1.2.3.exe`).
4. Sign the outer NSIS setup installer with Authenticode SHA-256 and timestamping.
5. Generate SHA-256 checksum for distribution manifest.

---

## 5. Prerequisites for Organization Procurement

Before purchasing or registering for Azure Trusted Signing or an EV certificate, Edclipse must assemble the following organizational assets:

1. **Active Legal Entity**: Certificate of Incorporation / Registered Business Name matching the Edclipse brand.
2. **Dun & Bradstreet (D-U-N-S) Number**: Verified business listing with matching legal name and address.
3. **Public Directory Listing**: Verifiable business phone number and website domain (`edclipse.com`).
4. **Domain Ownership Verification**: DNS verification for `edclipse.com`.

---

## 6. Gate 6 Status & Recommendation

- **Gate 6 Governance**: Gate 6 (Desktop Standalone Installer & Code Signing) remains **LOCKED** under Edclipse Master Rule 18.
- **Action Plan**:
  1. Founder confirms availability of legal business entity documentation.
  2. When Gate 6 is authorized, provision an Azure Trusted Signing profile under the Edclipse Azure tenant.
  3. Integrate `AzureSignTool` into the local/staging packaging pipeline.
  4. Perform initial signed build verification on clean Windows 11 workstation.
