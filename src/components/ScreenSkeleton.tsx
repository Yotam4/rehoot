import { BottomNav } from "@/components/BottomNav";

/** The loading shell every screen shares: it is prefetched, so a tab tap shows it at once, nav included. */
export function ScreenSkeleton({ label }: { label: string }) {
  return (
    <>
      <main className="app" aria-busy="true" aria-label={label}>
        <div className="top" style={{ paddingBottom: 12 }}>
          <div className="brand">
            <h1>מציאות לדירה</h1>
          </div>
        </div>
        <div className="feed">
          <div className="skel" />
          <div className="skel" />
        </div>
      </main>
      <BottomNav />
    </>
  );
}
