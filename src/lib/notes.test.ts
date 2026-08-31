import { describe, expect, it } from "vitest";
import { cleanNote, isLinkedToSavings, savingsRuleTag } from "./notes";

describe("notes helpers", () => {
  it("cleans notes containing savings metadata tags", () => {
    expect(cleanNote("RD instalment: Post Office RD [savings:abc-123]")).toBe(
      "RD instalment: Post Office RD",
    );
    expect(cleanNote("Fixed deposit: SBI [savings:uuid-456]")).toBe(
      "Fixed deposit: SBI",
    );
    expect(cleanNote("Regular grocery expense")).toBe("Regular grocery expense");
    expect(cleanNote(null)).toBe("");
    expect(cleanNote(undefined)).toBe("");
  });

  it("generates correct savings rule tag", () => {
    expect(savingsRuleTag("acc-789")).toBe("[savings:acc-789]");
  });

  it("checks if note is linked to a savings account", () => {
    const note = "RD instalment: SBI [savings:acc-123]";
    expect(isLinkedToSavings(note, "acc-123")).toBe(true);
    expect(isLinkedToSavings(note, "acc-999")).toBe(false);
    expect(isLinkedToSavings(null, "acc-123")).toBe(false);
    expect(isLinkedToSavings(note, undefined)).toBe(false);
  });
});
