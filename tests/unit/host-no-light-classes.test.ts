import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/*
 * Guard for the VV18 restyle of the host area: no light Tailwind palette classes
 * (zinc/white/black, red-/green-/amber-/blue-...) may remain in host .tsx files.
 * `print:` tokens are ignored (printed pages stay black on white).
 */

const ROOT = path.resolve(import.meta.dirname, "../..");
const DIRS = ["src/app/host", "src/components/host"];

const LIGHT =
  /\b(?:bg|text|border|ring|divide|outline|accent|from|to)-(?:zinc|gray|neutral|slate|stone|red|green|amber|yellow|blue|white|black)(?:-\d{2,3})?(?:\/\d+)?\b/g;
const PRINT_TOKEN = /[^\s"'`{}]*print:[^\s"'`{}]*/g;

/** Files not converted yet. Each later task removes its files from this list. */
const PENDING: string[] = [];

/**
 * Skipped on purpose. Currently empty: the leaderboard page no longer has matches.
 */
const EXEMPT: string[] = [];

const EXTRA_FILES = ["src/components/LeaderboardView.tsx"];

function hostFiles(): string[] {
  return [
    ...EXTRA_FILES,
    ...DIRS.flatMap((dir) =>
      (readdirSync(path.join(ROOT, dir), { recursive: true }) as string[])
        .filter((f) => f.endsWith(".tsx"))
        .map((f) => path.posix.join(dir, f.split(path.sep).join("/"))),
    ),
  ].sort();
}

function lightTokens(source: string): string[] {
  return source.replace(PRINT_TOKEN, "").match(LIGHT) ?? [];
}

describe("host area has no light palette classes", () => {
  it("converted files use only VV18 classes", () => {
    const offenders = hostFiles()
      .filter((f) => !PENDING.includes(f) && !EXEMPT.includes(f))
      .flatMap((f) =>
        lightTokens(readFileSync(path.join(ROOT, f), "utf8")).map(
          (t) => `${f}: ${t}`,
        ),
      );
    expect(offenders).toEqual([]);
  });

  it("every PENDING and EXEMPT path exists", () => {
    const missing = [...PENDING, ...EXEMPT].filter(
      (f) => !existsSync(path.join(ROOT, f)),
    );
    expect(missing).toEqual([]);
  });
});
