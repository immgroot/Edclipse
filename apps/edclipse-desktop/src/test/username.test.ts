import { describe, it, expect, vi } from "vitest";
import {
  isValidUsername,
  sanitizeUsername,
  generateBaseSlug,
  generateUniqueUsername,
  formatWatermarkText,
  RESERVED_USERNAMES,
  MAX_USERNAME_LENGTH,
} from "../../../../src/lib/username";

describe("Phase 3.1: Student Unique Username & Watermark Strategy (OPEN-DEC-06 / Gate B)", () => {
  describe("1. isValidUsername Validation", () => {
    it("accepts valid alphanumeric usernames with single underscores and hyphens", () => {
      expect(isValidUsername("omar").valid).toBe(true);
      expect(isValidUsername("learner_01").valid).toBe(true);
      expect(isValidUsername("cyber-student").valid).toBe(true);
      expect(isValidUsername("john_doe_99").valid).toBe(true);
      expect(isValidUsername("abc").valid).toBe(true);
      expect(isValidUsername("a".repeat(30)).valid).toBe(true);
    });

    it("rejects usernames shorter than 3 characters or longer than 30 characters", () => {
      expect(isValidUsername("").valid).toBe(false);
      expect(isValidUsername("a").valid).toBe(false);
      expect(isValidUsername("ab").valid).toBe(false);
      expect(isValidUsername("a".repeat(31)).valid).toBe(false);
    });

    it("rejects leading or trailing hyphens and underscores", () => {
      expect(isValidUsername("-omar").valid).toBe(false);
      expect(isValidUsername("_omar").valid).toBe(false);
      expect(isValidUsername("omar-").valid).toBe(false);
      expect(isValidUsername("omar_").valid).toBe(false);
    });

    it("rejects consecutive hyphens or underscores", () => {
      expect(isValidUsername("omar--doe").valid).toBe(false);
      expect(isValidUsername("omar__doe").valid).toBe(false);
      expect(isValidUsername("omar-_doe").valid).toBe(false);
      expect(isValidUsername("omar_-doe").valid).toBe(false);
    });

    it("rejects special characters, spaces, and punctuation", () => {
      expect(isValidUsername("omar m").valid).toBe(false);
      expect(isValidUsername("omar@edclipse").valid).toBe(false);
      expect(isValidUsername("omar.doe").valid).toBe(false);
      expect(isValidUsername("omar!").valid).toBe(false);
    });

    it("rejects reserved system and administrative usernames", () => {
      for (const reserved of Array.from(RESERVED_USERNAMES).slice(0, 10)) {
        const res = isValidUsername(reserved);
        expect(res.valid).toBe(false);
        expect(res.error).toContain("reserved");
      }
    });
  });

  describe("2. sanitizeUsername & Privacy Base Slug Generation", () => {
    it("sanitizes noisy inputs into valid lowercase identifiers", () => {
      expect(sanitizeUsername("Dr. Omar M.")).toBe("dr_omar_m");
      expect(sanitizeUsername("Student   Test!!")).toBe("student_test");
      expect(sanitizeUsername("Élève Français")).toBe("eleve_francais");
      expect(sanitizeUsername("")).toBe("learner");
      expect(sanitizeUsername("---")).toBe("learner");
      expect(sanitizeUsername("a")).toBe("a_user");
      expect(sanitizeUsername("admin")).toBe("admin_user");
    });

    it("generates privacy-preserving base slugs without leaking email domain, legal name, or email local-parts", () => {
      expect(generateBaseSlug("Omar Mukhtar")).toBe("omar");
      expect(generateBaseSlug("Al Smith")).toBe("learner"); // Privacy invariant: never expose full legal name
      expect(generateBaseSlug("Élève Français")).toBe("eleve");
      expect(generateBaseSlug("محمد أحمد")).toBe("learner"); // Non-latin fallback to neutral
      expect(generateBaseSlug("   ")).toBe("learner");
      expect(generateBaseSlug("SuperLongNameThatExceedsThirtyCharacters Alexander")).toBe("superlongnamethatexceeds"); // Truncated to 24
      expect(generateBaseSlug(null, "student.learning@gmail.com")).toBe("learner"); // Privacy invariant: emails never leak
      expect(generateBaseSlug(null, null)).toBe("learner");
    });
  });

  describe("3. Collision-Resistant Unique Username Generation", () => {
    it("returns clean base slug if not taken", async () => {
      const isTaken = vi.fn().mockResolvedValue(false);
      const username = await generateUniqueUsername({
        name: "Omar Mukhtar",
        email: "omar@edclipse.com",
        userId: "usr_12345",
        isTaken,
      });

      expect(username).toBe("omar");
      expect(isTaken).toHaveBeenCalledWith("omar");
    });

    it("resolves collision by appending deterministic userId suffix if base slug is taken", async () => {
      const isTaken = vi.fn().mockImplementation((candidate: string) => {
        return candidate === "omar";
      });

      const username = await generateUniqueUsername({
        name: "Omar Mukhtar",
        email: "omar@edclipse.com",
        userId: "usr_abcdef123456",
        isTaken,
      });

      expect(username).toMatch(/^omar_[a-f0-9]{3}$/);
      expect(isValidUsername(username).valid).toBe(true);
    });

    it("resolves multiple collisions using incrementing sequence", async () => {
      const takenSet = new Set(["omar", "omar_01", "omar_02"]);
      const isTaken = vi.fn().mockImplementation((candidate: string) => {
        return takenSet.has(candidate);
      });

      const username = await generateUniqueUsername({
        name: "Omar Mukhtar",
        userId: null,
        isTaken,
      });

      expect(username).toBe("omar_03");
      expect(isValidUsername(username).valid).toBe(true);
    });

    it("preserves maximum 30 character length on long names with collisions", async () => {
      const longName = "SuperLongNameThatExceedsThirtyCharacters Alexander";
      const isTaken = vi.fn().mockImplementation((c: string) => c === "superlongnamethatexceeds");

      const username = await generateUniqueUsername({
        name: longName,
        userId: "usr_collision_id_999",
        isTaken,
      });

      expect(username.length).toBeLessThanOrEqual(MAX_USERNAME_LENGTH);
      expect(isValidUsername(username).valid).toBe(true);
    });
  });

  describe("4. Watermark Formatting Invariant (Rule 12)", () => {
    it("formats dynamic watermark strictly as EDCLIPSE@<username>", () => {
      expect(formatWatermarkText("omar")).toBe("EDCLIPSE@omar");
      expect(formatWatermarkText("learner_99")).toBe("EDCLIPSE@learner_99");
    });

    it("falls back to obfuscated user ID if username is not yet populated", () => {
      expect(formatWatermarkText(null, "usr_cm123456789xyz")).toBe("EDCLIPSE@user_789xyz");
      expect(formatWatermarkText(null, null)).toBe("EDCLIPSE@LEARNER");
    });
  });
});
