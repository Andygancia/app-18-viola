import { PageSkeleton } from "@/components/vv/PageSkeleton";

export default function Loading() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col px-4">
      <PageSkeleton variant="leaderboard" />
    </main>
  );
}
