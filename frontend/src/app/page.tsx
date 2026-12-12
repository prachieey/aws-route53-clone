export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center px-6 py-16">
      <div className="rounded-lg border border-[#d5dbdb] bg-white p-8 shadow-sm">
        <div className="mb-3 inline-flex items-center rounded bg-[#232f3e] px-2.5 py-1 text-xs font-semibold tracking-wide text-white">
          AWS Route 53 Clone
        </div>
        <h1 className="text-2xl font-bold text-[#16191f]">
          DNS Management Console — Workspace Ready
        </h1>
        <p className="mt-2 text-sm text-[#545b64]">
          Milestone 1 foundation is configured with Next.js (App Router, strict TypeScript),
          FastAPI, and SQLite. Authentication, Hosted Zones, and DNS Records modules will be
          delivered in subsequent milestones.
        </p>
      </div>
    </main>
  );
}
