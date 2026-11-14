export type LeaderboardRow = {
  user_id: string;
  display_name: string;
  nickname: string | null;
  avatar_path: string | null;
  avatar_url?: string | null;
  points: number;
  completed: number;
};

/** The name guests see: the nickname, or the real name when none is set. */
export function publicName(row: { display_name: string; nickname: string | null }): string {
  return row.nickname ?? row.display_name;
}
