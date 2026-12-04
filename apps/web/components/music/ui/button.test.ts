import { describe, expect, it } from "vitest";
import { buttonVariants } from "./button";

const has = (classes: string, name: string) => classes.split(/\s+/).includes(name);

// Churchy's `cn()` joins class names without merging them, so the wrapper itself drops the base
// classes that a caller's class replaces (otherwise the later rule in the stylesheet wins).
describe("buttonVariants", () => {
  it("keeps the base classes without a conflicting class", () => {
    const classes = buttonVariants({ variant: "outline" });
    expect(has(classes, "inline-flex")).toBe(true);
    expect(has(classes, "relative")).toBe(true);
    expect(has(classes, "rounded-button")).toBe(true);
  });

  it("lets `hidden` hide a button that is shown again from a breakpoint", () => {
    const classes = buttonVariants({ className: "hidden lg:inline-flex" });
    expect(has(classes, "hidden")).toBe(true);
    expect(has(classes, "lg:inline-flex")).toBe(true);
    expect(has(classes, "inline-flex")).toBe(false);
  });

  it("lets `absolute`, `fixed` and `sticky` replace `relative`", () => {
    for (const position of ["absolute", "fixed", "sticky"]) {
      const classes = buttonVariants({ size: "icon-sm", className: `${position} top-1 right-1` });
      expect(has(classes, position)).toBe(true);
      expect(has(classes, "relative")).toBe(false);
    }
  });

  it("lets a `rounded-*` class replace the button radius", () => {
    const classes = buttonVariants({ className: "rounded-card" });
    expect(has(classes, "rounded-card")).toBe(true);
    expect(has(classes, "rounded-button")).toBe(false);
  });

  it("does not take a variant-prefixed class for a replacement", () => {
    const classes = buttonVariants({ className: "lg:rounded-card sm:absolute" });
    expect(has(classes, "rounded-button")).toBe(true);
    expect(has(classes, "relative")).toBe(true);
  });
});
