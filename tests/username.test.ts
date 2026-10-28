/**
 * Phase 3.1: Student Unique Username & Watermark Strategy Verification (OPEN-DEC-06 / Gate B)
 * Native standalone test battery using node:assert
 */

import assert from "node:assert";
import {
  isValidUsername,
  sanitizeUsername,
  generateBaseSlug,
  generateUniqueUsername,
  formatWatermarkText,
  RESERVED_USERNAMES,
  MIN_USERNAME_LENGTH,
  MAX_USERNAME_LENGTH,
} from "../src/lib/username";

async function runTests() {
  console.log("Starting Student Unique Username & Watermark Verification...");

  // 1. isValidUsername Validation
  assert.strictEqual(isValidUsername("omar").valid, true);
  assert.strictEqual(isValidUsername("learner_01").valid, true);
  assert.strictEqual(isValidUsername("cyber-student").valid, true);
  assert.strictEqual(isValidUsername("john_doe_99").valid, true);
  assert.strictEqual(isValidUsername("abc").valid, true);
  assert.strictEqual(isValidUsername("a".repeat(30)).valid, true);

  assert.strictEqual(isValidUsername("").valid, false);
  assert.strictEqual(isValidUsername("a").valid, false);
  assert.strictEqual(isValidUsername("ab").valid, false);
  assert.strictEqual(isValidUsername("a".repeat(31)).valid, false);

  assert.strictEqual(isValidUsername("-omar").valid, false);
  assert.strictEqual(isValidUsername("_omar").valid, false);
  assert.strictEqual(isValidUsername("omar-").valid, false);
  assert.strictEqual(isValidUsername("omar_").valid, false);

  assert.strictEqual(isValidUsername("omar--doe").valid, false);
  assert.strictEqual(isValidUsername("omar__doe").valid, false);
  assert.strictEqual(isValidUsername("omar-_doe").valid, false);
  assert.strictEqual(isValidUsername("omar_-doe").valid, false);

  assert.strictEqual(isValidUsername("omar m").valid, false);
  assert.strictEqual(isValidUsername("omar@edclipse").valid, false);
  assert.strictEqual(isValidUsername("omar.doe").valid, false);
  assert.strictEqual(isValidUsername("omar!").valid, false);

  for (const reserved of Array.from(RESERVED_USERNAMES).slice(0, 5)) {
    const res = isValidUsername(reserved);
    assert.strictEqual(res.valid, false);
    assert.ok(res.error?.includes("reserved"));
  }
  console.log("✔ 1. isValidUsername tests passed.");

  // 2. sanitizeUsername & Privacy Base Slug Generation
  assert.strictEqual(sanitizeUsername("Dr. Omar M."), "dr_omar_m");
  assert.strictEqual(sanitizeUsername("Student   Test!!"), "student_test");
  assert.strictEqual(sanitizeUsername("Élève Français"), "eleve_francais");
  assert.strictEqual(sanitizeUsername(""), "learner");
  assert.strictEqual(sanitizeUsername("---"), "learner");
  assert.strictEqual(sanitizeUsername("a"), "a_user");
  assert.strictEqual(sanitizeUsername("admin"), "admin_user");

  assert.strictEqual(generateBaseSlug("Omar Mukhtar"), "omar");
  assert.strictEqual(generateBaseSlug("Al Smith"), "learner"); // Privacy invariant: never expose full legal name
  assert.strictEqual(generateBaseSlug("Élève Français"), "eleve");
  assert.strictEqual(generateBaseSlug("محمد أحمد"), "learner"); // Non-latin fallback to neutral
  assert.strictEqual(generateBaseSlug("   "), "learner");
  assert.strictEqual(generateBaseSlug("SuperLongNameThatExceedsThirtyCharacters Alexander"), "superlongnamethatexceeds"); // Truncated to 24
  assert.strictEqual(generateBaseSlug(null, "student.learning@gmail.com"), "learner"); // Privacy invariant: emails never leak into usernames
  assert.strictEqual(generateBaseSlug(null, null), "learner");
  console.log("✔ 2. sanitizeUsername & Privacy Base Slug tests passed.");

  // 3. Collision-Resistant Unique Username Generation
  const availableCheck = async (candidate: string) => false;
  const username1 = await generateUniqueUsername({
    name: "Omar Mukhtar",
    email: "omar@edclipse.com",
    userId: "usr_12345",
    isTaken: availableCheck,
  });
  assert.strictEqual(username1, "omar");

  const collisionCheck = async (candidate: string) => candidate === "omar";
  const username2 = await generateUniqueUsername({
    name: "Omar Mukhtar",
    email: "omar@edclipse.com",
    userId: "usr_abcdef123456",
    isTaken: collisionCheck,
  });
  assert.match(username2, /^omar_[a-f0-9]{3}$/);
  assert.strictEqual(isValidUsername(username2).valid, true);

  const multiCollision = async (candidate: string) => ["omar", "omar_01", "omar_02"].includes(candidate);
  const username3 = await generateUniqueUsername({
    name: "Omar Mukhtar",
    userId: null,
    isTaken: multiCollision,
  });
  assert.strictEqual(username3, "omar_03");
  assert.strictEqual(isValidUsername(username3).valid, true);

  // Test collision with long name: total length must NEVER exceed 30
  const longName = "SuperLongNameThatExceedsThirtyCharacters Alexander";
  const longCollisionCheck = async (candidate: string) => candidate === "superlongnamethatexceeds";
  const usernameLong = await generateUniqueUsername({
    name: longName,
    userId: "usr_long_id_test_123456",
    isTaken: longCollisionCheck,
  });
  assert.ok(usernameLong.length <= MAX_USERNAME_LENGTH, `Length ${usernameLong.length} must be <= 30`);
  assert.strictEqual(isValidUsername(usernameLong).valid, true);

  console.log("✔ 3. Collision-Resistant Unique Username Generation tests passed.");

  // 4. Watermark Formatting Invariant (Rule 12)
  assert.strictEqual(formatWatermarkText("omar"), "EDCLIPSE@omar");
  assert.strictEqual(formatWatermarkText("learner_99"), "EDCLIPSE@learner_99");
  assert.strictEqual(formatWatermarkText(null, "usr_cm123456789xyz"), "EDCLIPSE@user_789xyz");
  assert.strictEqual(formatWatermarkText(null, null), "EDCLIPSE@LEARNER");
  console.log("✔ 4. Watermark Formatting Invariant tests passed.");

  console.log("\nALL USERNAME VERIFICATION ASSERTIONS PASSED (100% GREEN).");
}

runTests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
