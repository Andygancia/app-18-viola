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
const PENDING: string[] = [
  "src/app/host/evenings/[id]/page.tsx",
  "src/app/host/evenings/page.tsx",
  "src/app/host/guests/[id]/page.tsx",
  "src/app/host/guests/page.tsx",
  "src/app/host/info/page.tsx",
  "src/app/host/missions/page.tsx",
  "src/app/host/phases/page.tsx",
  "src/app/host/photos/page.tsx",
  "src/app/host/plan/page.tsx",
  "src/app/host/punti/page.tsx",
  "src/app/host/qr/page.tsx",
  "src/app/host/review/page.tsx",
  "src/app/host/settings/page.tsx",
  "src/app/host/songs/page.tsx",
  "src/components/host/AudiencePicker.tsx",
  "src/components/host/BonusPointsTextForm.tsx",
  "src/components/host/CommandField.tsx",
  "src/components/host/DeleteMissionButton.tsx",
  "src/components/host/EveningAdmin.tsx",
  "src/components/host/GuestAdmin.tsx",
  "src/components/host/InfoSectionForm.tsx",
  "src/components/host/MalusTypesAdmin.tsx",
  "src/components/host/MissionForm.tsx",
  "src/components/host/MissionsTable.tsx",
  "src/components/host/NewMissionDialog.tsx",
  "src/components/host/PhotoGallery.tsx",
  "src/components/host/PlanAdmin.tsx",
  "src/components/host/PointsAdmin.tsx",
  "src/components/host/ResetEvening.tsx",
  "src/components/host/ReviewCount.tsx",
  "src/components/host/SettingsForm.tsx",
  "src/components/host/ShuttleAdmin.tsx",
  "src/components/host/WelcomeTextForm.tsx",
  "src/components/host/guest-detail/Actions.tsx",
  "src/components/host/guest-detail/PhotoGrid.tsx",
  "src/components/host/guest-detail/Section.tsx",
  "src/components/host/guest-detail/Sections.tsx",
  "src/components/host/shell/HostContent.tsx",
  "src/components/host/shell/HostNav.tsx",
];

/**
 * Skipped on purpose. The leaderboard page holds the projector overlay
 * (`?proiettore=1`, `fixed inset-0 z-50`), which must stay exactly as it is.
 */
const EXEMPT: string[] = ["src/app/host/leaderboard/page.tsx"];

function hostFiles(): string[] {
  return DIRS.flatMap((dir) =>
    (readdirSync(path.join(ROOT, dir), { recursive: true }) as string[])
      .filter((f) => f.endsWith(".tsx"))
      .map((f) => path.posix.join(dir, f.split(path.sep).join("/"))),
  ).sort();
}

function lightTokens(source: string): string[] {
  return source.replace(PRINT_TOKEN, "").match(LIGHT) ?? [];
}

describe("host area has no light palette classes", () => {
  it("converted files use only VV18 classes", () => {
    const offenders = hostFiles()
      .filter((f) => !PENDING.includes(f) && !EXEMPT.includes(f))
      .flatMap((f) => lightTokens(readFileSync(path.join(ROOT, f), "utf8")).map((t) => `${f}: ${t}`));
    expect(offenders).toEqual([]);
  });

  it("every PENDING and EXEMPT path exists", () => {
    const missing = [...PENDING, ...EXEMPT].filter((f) => !existsSync(path.join(ROOT, f)));
    expect(missing).toEqual([]);
  });
});
