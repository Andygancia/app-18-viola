export type MissionRowInput = {
  kind: string;
  title: string;
  points: number;
  active: boolean;
  target_user_id: string | null;
};

export type MissionRowSummary = {
  title: string;
  target: string | null;
  points: string;
  inactive: boolean;
};

export function missionRowSummary(
  m: MissionRowInput,
  guests: { id: string; display_name: string }[],
): MissionRowSummary {
  const title = m.title.trim() || "Missione";
  const target =
    m.kind === "specific" && m.target_user_id
      ? (guests.find((g) => g.id === m.target_user_id)?.display_name ?? null)
      : null;
  return {
    title,
    target,
    points: `${m.points} pt`,
    inactive: !m.active,
  };
}
