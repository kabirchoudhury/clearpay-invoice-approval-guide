import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Page, PageHeader } from "@/components/ap/app-shell";
import { EmptyRuns, RunsTable } from "@/components/ap/runs-table";
import { recentRunsQuery } from "@/lib/ap/queries";

export const Route = createFileRoute("/dashboard")({
  loader: ({ context }) => context.queryClient.ensureQueryData(recentRunsQuery),
  head: () => ({
    meta: [
      { title: "Dashboard — ClearPay AP" },
      { name: "description", content: "The most recent invoices processed by ClearPay AP and their decisions." },
      { property: "og:title", content: "Dashboard — ClearPay AP" },
      { property: "og:description", content: "Recent invoice runs and the decision reached on each." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Dashboard,
  errorComponent: () => (
    <Page>
      <PageHeader title="Dashboard" description="The runs could not be loaded. Refresh the page to try again." />
    </Page>
  ),
  notFoundComponent: () => null,
});

function Dashboard() {
  const { data: runs } = useSuspenseQuery(recentRunsQuery);
  return (
    <Page>
      <PageHeader
        title="Dashboard"
        description="The 50 most recent invoices and the decision on each. Open one to replay how it was checked."
      />
      {runs.length === 0 ? (
        <EmptyRuns title="No invoices processed yet" text="Runs appear here as soon as the first invoice is processed." />
      ) : (
        <RunsTable runs={runs} />
      )}
    </Page>
  );
}
