import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Page, PageHeader } from "@/components/ap/app-shell";
import { RunsTable } from "@/components/ap/runs-table";
import { openExceptionsQuery } from "@/lib/ap/queries";
import { cn } from "@/lib/utils";

const QUEUES = ["AP Clerk", "Doc Specialist", "Controller", "Vendor Management"] as const;

export const Route = createFileRoute("/review-queue")({
  validateSearch: (search: Record<string, unknown>): { queue?: string } => {
    const queue = search["queue"];
    return typeof queue === "string" ? { queue } : {};
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(openExceptionsQuery),
  head: () => ({
    meta: [
      { title: "Review Queue — ClearPay AP" },
      { name: "description", content: "Invoices waiting for a person, grouped by the team that owns the exception." },
      { property: "og:title", content: "Review Queue — ClearPay AP" },
      { property: "og:description", content: "Invoices that need a human decision, by queue." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ReviewQueue,
  errorComponent: () => (
    <Page>
      <PageHeader title="Review Queue" description="The queue could not be loaded. Refresh the page to try again." />
    </Page>
  ),
  notFoundComponent: () => null,
});

function ReviewQueue() {
  const { data: runs } = useSuspenseQuery(openExceptionsQuery);
  const { queue } = Route.useSearch();
  const active = QUEUES.find((q) => q === queue) ?? QUEUES[0];
  const rows = runs.filter((r) => r.assigned_queue === active);

  return (
    <Page>
      <PageHeader
        title="Review Queue"
        description="Invoices the rules could not release on their own, grouped by who needs to look at them."
      />
      <nav aria-label="Queues" className="flex gap-1 overflow-x-auto border-b border-border">
        {QUEUES.map((q) => {
          const count = runs.filter((r) => r.assigned_queue === q).length;
          return (
            <Link
              key={q}
              to="/review-queue"
              search={{ queue: q }}
              aria-current={q === active ? "page" : undefined}
              className={cn(
                "-mb-px flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium",
                q === active
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {q}
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums">{count}</span>
            </Link>
          );
        })}
      </nav>
      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-6 py-14 text-center text-sm text-muted-foreground">
          Nothing is waiting for {active}.
        </p>
      ) : (
        <RunsTable runs={rows} />
      )}
    </Page>
  );
}
