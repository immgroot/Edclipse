/**
 * Edclipse Audit Log Explorer — Desktop Forensic & Redaction Helpers
 * Phase 2.7 Read-Only Governance Engine
 */

import { AuditLogSeverity, AuditLogTargetResourceDTO } from "@edclipse/contracts/audit";
import { redactAuditMetadata, redactTechnicalMetadata } from "./formatter";

/**
 * Masks IPv4 and IPv6 addresses to prevent leaking exact host locations while
 * preserving forensic subnet correlation.
 *
 * Examples:
 * - 192.168.1.50 -> 192.168.***.***
 * - 10.0.4.12 -> 10.0.***.***
 * - 2001:0db8:85a3::7334 -> 2001:0db8:***
 */
export function maskIpAddress(ip?: string | null): string {
  if (!ip || typeof ip !== "string") return "[INTERNAL_OR_UNKNOWN]";
  const trimmed = ip.trim();
  if (!trimmed || trimmed === "::1" || trimmed === "127.0.0.1" || trimmed === "localhost") {
    return "127.0.***.***";
  }

  // IPv4 format
  const ipv4Parts = trimmed.split(".");
  if (ipv4Parts.length === 4) {
    return `${ipv4Parts[0]}.${ipv4Parts[1]}.***.***`;
  }

  // IPv6 format
  const ipv6Parts = trimmed.split(":");
  if (ipv6Parts.length > 2) {
    return `${ipv6Parts[0]}:${ipv6Parts[1]}:***`;
  }

  return "[MASKED_IP]";
}

/**
 * Masks student email addresses unless explicitly permitted by staff capability.
 * Example: 'alex.smith@example.com' -> 'a***@example.com'
 */
export function maskStudentEmail(email?: string | null): string | null {
  if (!email || typeof email !== "string") return null;
  const atIndex = email.indexOf("@");
  if (atIndex <= 1) {
    return `*${email.slice(atIndex)}`;
  }
  const localPart = email.slice(0, atIndex);
  const domainPart = email.slice(atIndex);
  return `${localPart[0]}***${domainPart}`;
}

/**
 * Masks student full names unless explicitly permitted by staff capability.
 * Example: 'John Doe' -> 'J*** D***'
 * Example: 'Alexander' -> 'A***'
 * Missing or empty -> 'Student'
 */
export function maskStudentName(name?: string | null): string {
  if (!name || typeof name !== "string" || !name.trim()) {
    return "Student";
  }
  const parts = name.trim().split(/\s+/);
  return parts
    .map((part) => {
      const firstChar = part[0]?.toUpperCase() || "";
      return firstChar ? `${firstChar}***` : "***";
    })
    .join(" ");
}

const EMAIL_PATTERN = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

/**
 * Exact, authoritative staff identity fields.
 * Governed strictly by staff/security audit access (security.audit.view), NOT student PII.
 * Note: Unrestricted staff-key regex exemptions are avoided to prevent masking escapes in free-text fields.
 */
const STAFF_IDENTITY_EMAIL_EXACT_KEYS = new Set([
  "actingadminemail",
  "deletedbyadminemail",
  "adminemail",
  "staffemail",
  "actoremail",
  "inviteremail",
  "performedbyadminemail",
]);

const STAFF_IDENTITY_NAME_EXACT_KEYS = new Set([
  "actingadminname",
  "actingadminfirstname",
  "actingadminlastname",
  "deletedbyadminname",
  "deletedbyadminfirstname",
  "deletedbyadminlastname",
  "adminname",
  "adminfirstname",
  "adminlastname",
  "staffname",
  "stafffirstname",
  "stafflastname",
  "actorname",
  "actorfirstname",
  "actorlastname",
  "invitername",
  "performedbyadminname",
]);

/**
 * Legitimate non-person entities that must remain unmasked for forensic audit integrity.
 * Covers courses, roles, permissions, capabilities, commercial tiers, and system tokens.
 */
const NON_PERSON_ENTITY_REGEX = /^(course(name|title|slug)?|role(name)?|deleteduserrole|plan(name)?|tier(name)?|offer(name)?|capability(name)?|permission(name)?|branch(name)?|team(name)?|action(name|type)?|resourcename|filename|assetname|feature(name)?|category(name)?|fieldname|tablename|modelname|ticket(title)?|currency|oldcurrency|newcurrency|region|oldregion|newregion|order(number|id)?|paymentid|receiptnumber|id|codeid|deviceid|clientdeviceid|devicelabel)$/i;

/**
 * Redacts student PII (email, name, and embedded free-text identifiers) from structured metadata
 * if the event/target represents a student or staff action and the caller lacks students.pii.view.
 * Recursively processes nested objects, arrays, and serialized JSON while preserving response types.
 *
 * @param meta The metadata object, array, or primitive.
 * @param knownStudentNames Candidate student name(s) (e.g. from user profile or target user) to mask in free-text fields.
 */
export function redactStudentPiiInMetadata(
  meta: any,
  knownStudentNames?: string | string[] | null
): any {
  if (meta === null || meta === undefined) return meta;

  // Build normalized list of candidate student names (length > 1) to scrub from free text
  const candidateNames = new Set<string>();
  if (Array.isArray(knownStudentNames)) {
    for (const n of knownStudentNames) {
      if (typeof n === "string" && n.trim().length > 1) {
        candidateNames.add(n.trim());
      }
    }
  } else if (typeof knownStudentNames === "string" && knownStudentNames.trim().length > 1) {
    candidateNames.add(knownStudentNames.trim());
  }

  // Helper to mask both embedded emails and known student names in free-text strings
  const maskFreeText = (str: string, names: string[]): string => {
    let result = str.replace(EMAIL_PATTERN, (m) => maskStudentEmail(m) ?? m);
    for (const name of names) {
      if (!name || name.trim().length <= 1) continue;
      const escaped = name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      result = result.replace(new RegExp(`\\b${escaped}\\b`, "gi"), maskStudentName(name));
    }
    return result;
  };

  // Handle root string input
  if (typeof meta === "string") {
    try {
      const parsed = JSON.parse(meta);
      if (typeof parsed === "object" && parsed !== null) {
        // Safe handling for serialized JSON: redact and re-serialize to preserve string type
        const redacted = redactStudentPiiInMetadata(parsed, Array.from(candidateNames));
        return JSON.stringify(redacted);
      }
    } catch {
      // Free-text string fallback at root
      return maskFreeText(meta, Array.from(candidateNames));
    }
    return meta;
  }

  // Handle arrays recursively
  if (Array.isArray(meta)) {
    return meta.map((item) => redactStudentPiiInMetadata(item, Array.from(candidateNames)));
  }

  // Handle objects recursively
  if (typeof meta === "object") {
    // Collect any explicit student/customer name fields from this object into candidateNames
    for (const [k, v] of Object.entries(meta)) {
      if (typeof v === "string" && v.trim().length > 1) {
        const lowerKey = k.toLowerCase();
        if (
          !STAFF_IDENTITY_NAME_EXACT_KEYS.has(lowerKey) &&
          !STAFF_IDENTITY_EMAIL_EXACT_KEYS.has(lowerKey) &&
          !NON_PERSON_ENTITY_REGEX.test(k)
        ) {
          if (
            /^(student|customer|payer|recipient|target|deleteduser)?(name|fullname|firstname|lastname|givenname|familyname|surname|displayname)$/i.test(k) ||
            /(student|customer|payer|recipient|target|deleteduser|full|first|last|given|family|display)name$/i.test(k) ||
            /(student|customer|payer|recipient|target|deleteduser)?surname$/i.test(k)
          ) {
            candidateNames.add(v.trim());
          }

          // Discover candidate student names embedded with emails: e.g. email (Student Name) or Student Name <email>
          if (v.includes("@")) {
            const emailParenPattern = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\s*[\(\[]\s*([^()\[\]\r\n]+?)\s*[\)\]]/g;
            for (const match of v.matchAll(emailParenPattern)) {
              const capturedName = match[1]?.trim();
              if (
                capturedName &&
                capturedName.length > 1 &&
                !capturedName.includes("@") &&
                !STAFF_IDENTITY_NAME_EXACT_KEYS.has(capturedName.toLowerCase())
              ) {
                candidateNames.add(capturedName);
              }
            }
            const nameEmailAnglePattern = /([a-zA-Z][a-zA-Z\s.'-]+?)\s*<[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}>/g;
            for (const match of v.matchAll(nameEmailAnglePattern)) {
              const capturedName = match[1]?.trim();
              if (
                capturedName &&
                capturedName.length > 1 &&
                !capturedName.includes("@") &&
                !STAFF_IDENTITY_NAME_EXACT_KEYS.has(capturedName.toLowerCase())
              ) {
                candidateNames.add(capturedName);
              }
            }
          }
        }
      }
    }

    const sortedNames = Array.from(candidateNames).sort((a, b) => b.length - a.length);
    const copy: Record<string, any> = {};

    for (const [k, v] of Object.entries(meta)) {
      const lowerKey = k.toLowerCase();

      if (typeof v === "string") {
        // 1. Authoritative staff identity fields: preserve as-is
        if (STAFF_IDENTITY_EMAIL_EXACT_KEYS.has(lowerKey) || STAFF_IDENTITY_NAME_EXACT_KEYS.has(lowerKey)) {
          copy[k] = v;
        }
        // 2. Non-person entity names (courseName, roleName, planName, etc.): preserve entity names while scrubbing any embedded student emails/names
        else if (NON_PERSON_ENTITY_REGEX.test(k)) {
          copy[k] = maskFreeText(v, sortedNames);
        }
        // 3. Known or compound student/target email keys
        else if (
          (/email$/i.test(k) || /^(student|customer|payer|recipient|target|user|deleteduser)?email$/i.test(k)) &&
          v.includes("@")
        ) {
          copy[k] = maskStudentEmail(v);
        }
        // 4. Known or compound student/target name keys
        else if (
          /^(student|customer|payer|recipient|target|user|deleteduser)?(name|fullname|firstname|lastname|givenname|familyname|surname|displayname)$/i.test(k) ||
          /(student|customer|payer|recipient|target|deleteduser|full|first|last|given|family|display)name$/i.test(k) ||
          /(student|customer|payer|recipient|target|user|deleteduser)?surname$/i.test(k)
        ) {
          copy[k] = maskStudentName(v);
        }
        // 5. Revocation actor key (may contain student email)
        else if (lowerKey === "revokedby") {
          copy[k] = v.includes("@") ? maskStudentEmail(v) : v;
        }
        // 6. Serialized JSON inside a string property: redact and re-serialize preserving string type
        else if ((v.startsWith("{") && v.endsWith("}")) || (v.startsWith("[") && v.endsWith("]"))) {
          try {
            const parsed = JSON.parse(v);
            if (typeof parsed === "object" && parsed !== null) {
              copy[k] = JSON.stringify(redactStudentPiiInMetadata(parsed, sortedNames));
            } else {
              copy[k] = maskFreeText(v, sortedNames);
            }
          } catch {
            copy[k] = maskFreeText(v, sortedNames);
          }
        }
        // 7. Free-text string fallback: mask any embedded email addresses and known student names
        else {
          copy[k] = maskFreeText(v, sortedNames);
        }
      } else {
        // Recursive traversal for nested objects, arrays, or primitive values
        copy[k] = redactStudentPiiInMetadata(v, sortedNames);
      }
    }
    return copy;
  }

  return meta;
}

export const CRITICAL_SEVERITY_KEYWORDS: readonly string[] = [
  "DELETE",
  "REVOK",
  "SUSPEND",
  "RESET_ALL",
  "BREAK_GLASS",
  "EMERGENCY",
  "SECURITY_BREACH",
  "PURGE",
  "KILL_SWITCH",
  "SUPER_ADMIN_CLAIM",
  "DEVICE_REVOKED",
  "STAFF_REMOVED",
];

export const WARN_SEVERITY_KEYWORDS: readonly string[] = [
  "FAIL",
  "REJECT",
  "DEMOTE",
  "OVERRIDE",
  "PERMISSION_CHANGED",
  "VOID",
  "LIMIT",
  "UNTRUST",
  "DENIED",
  "ESCALAT",
  "ABUSE",
  "BLOCKED",
];

/**
 * Classifies an audit action into severity tier (INFO, WARN, CRITICAL).
 */
export function determineAuditSeverity(action: string): AuditLogSeverity {
  const upper = (action || "").toUpperCase();

  for (const kw of CRITICAL_SEVERITY_KEYWORDS) {
    if (upper.includes(kw)) {
      return "CRITICAL";
    }
  }

  for (const kw of WARN_SEVERITY_KEYWORDS) {
    if (upper.includes(kw)) {
      return "WARN";
    }
  }

  return "INFO";
}

/**
 * Builds an exact, authoritative database-level `where` condition for Prisma queries
 * that is semantically equivalent to `determineAuditSeverity(action)`.
 */
export function buildSeverityFilterWhere(severity: AuditLogSeverity): any {
  const critConditions = CRITICAL_SEVERITY_KEYWORDS.map((kw) => ({
    action: { contains: kw, mode: "insensitive" },
  }));
  const warnConditions = WARN_SEVERITY_KEYWORDS.map((kw) => ({
    action: { contains: kw, mode: "insensitive" },
  }));

  if (severity === "CRITICAL") {
    return { OR: critConditions };
  }
  if (severity === "WARN") {
    return {
      AND: [
        { OR: warnConditions },
        { NOT: { OR: critConditions } },
      ],
    };
  }
  if (severity === "INFO") {
    return {
      NOT: {
        OR: [...critConditions, ...warnConditions],
      },
    };
  }
  return {};
}

/**
 * Extracts a target resource descriptor from an audit log and its metadata.
 */
export function extractTargetResource(log: {
  courseId?: string | null;
  userId?: string | null;
  user?: { id: string; name?: string | null; email?: string | null; [key: string]: any } | null;
  metadata?: any;
}): AuditLogTargetResourceDTO | null {
  const meta = typeof log.metadata === "object" && log.metadata !== null ? log.metadata : {};

  if (meta.ticketId) {
    return {
      type: "SupportTicket",
      id: String(meta.ticketId),
      label: meta.ticketTitle ? String(meta.ticketTitle) : `Ticket #${meta.ticketId}`,
    };
  }

  if (meta.orderNumber || meta.paymentId || meta.orderId) {
    const id = String(meta.orderNumber || meta.paymentId || meta.orderId);
    return {
      type: "PaymentOrder",
      id,
      label: `Order #${id}`,
    };
  }

  if (meta.deviceId || meta.clientDeviceId) {
    const devId = String(meta.deviceId || meta.clientDeviceId);
    return {
      type: "DesktopDevice",
      id: devId,
      label: meta.deviceLabel ? String(meta.deviceLabel) : `Device ${devId.slice(0, 8)}...`,
    };
  }

  if (log.courseId) {
    return {
      type: "Course",
      id: log.courseId,
      label: meta.courseTitle ? String(meta.courseTitle) : `Course ${log.courseId}`,
    };
  }

  if (log.userId && log.user) {
    return {
      type: "User",
      id: log.userId,
      label: log.user.name || log.user.email || `User ${log.userId}`,
    };
  }

  if (log.userId) {
    return {
      type: "User",
      id: log.userId,
      label: `User ${log.userId}`,
    };
  }

  if (meta.deletedUserId) {
    const deletedLabel = meta.deletedUserName || meta.deletedUserEmail || `Deleted User ${meta.deletedUserId}`;
    return {
      type: "User",
      id: String(meta.deletedUserId),
      label: deletedLabel,
    };
  }

  return null;
}

/**
 * Extracts previousState vs newState diff from metadata if present.
 */
export function extractStateDiff(metadata: any): {
  previousState: Record<string, any> | null;
  newState: Record<string, any> | null;
} {
  if (!metadata || typeof metadata !== "object") {
    return { previousState: null, newState: null };
  }

  if (metadata.previousState || metadata.newState) {
    return {
      previousState: metadata.previousState || null,
      newState: metadata.newState || null,
    };
  }

  if (metadata.before || metadata.after) {
    return {
      previousState: metadata.before || null,
      newState: metadata.after || null,
    };
  }

  if (metadata.oldValues || metadata.newValues) {
    return {
      previousState: metadata.oldValues || null,
      newState: metadata.newValues || null,
    };
  }

  if (metadata.diff && typeof metadata.diff === "object") {
    return {
      previousState: metadata.diff.from || metadata.diff.old || null,
      newState: metadata.diff.to || metadata.diff.new || null,
    };
  }

  if (metadata.from !== undefined || metadata.to !== undefined) {
    return {
      previousState: metadata.from !== undefined ? { value: metadata.from } : null,
      newState: metadata.to !== undefined ? { value: metadata.to } : null,
    };
  }

  return { previousState: null, newState: null };
}
