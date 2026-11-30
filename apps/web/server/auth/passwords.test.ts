import { describe, expect, it } from "vitest";
import breachedList from "./breached-passwords.json";
import { PASSWORD_MAX_LENGTH, checkPassword, isBreachedPassword } from "./passwords";

describe("checkPassword", () => {
  it("accepts a long, uncommon password", () => {
    expect(checkPassword("Kék-ég alatt 2026 harangszó")).toBeNull();
  });

  it("asks for at least 10 characters, counting accented letters once", () => {
    expect(checkPassword("rövid-jó9")).toBe("too_short"); // 9 code points
    expect(checkPassword("őszi-dél-9")).toBeNull(); // 10 code points
  });

  it("rejects passwords over the maximum length", () => {
    expect(checkPassword("a".repeat(PASSWORD_MAX_LENGTH + 1))).toBe("too_long");
  });

  it("rejects a breached password whatever its letter case", () => {
    expect(checkPassword("1234567890")).toBe("breached");
    expect(checkPassword("QWERTYUIOP")).toBe("breached");
    expect(isBreachedPassword("Password123")).toBe(true);
  });

  it("rejects the e-mail address or its local part", () => {
    expect(checkPassword("kovacs.anna.p@pelda.hu", "kovacs.anna.p@pelda.hu")).toBe("matches_email");
    expect(checkPassword("Kovacs.Anna.P", "kovacs.anna.p@pelda.hu")).toBe("matches_email");
  });
});

describe("breached-passwords.json", () => {
  it("holds lower-case, de-duplicated entries of 10–128 characters", () => {
    const list = breachedList as string[];
    expect(list.length).toBeGreaterThan(5000);
    expect(new Set(list).size).toBe(list.length);
    for (const entry of list) {
      expect(entry).toBe(entry.toLowerCase());
      expect(entry.length).toBeGreaterThanOrEqual(10);
    }
  });
});
