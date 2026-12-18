import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { Page, PageHeader } from "@/components/ap/app-shell";
import { RunView, useRunRealtime } from "@/components/ap/run-view";
import { Button } from "@/components/ui/button";
import { runQuery, stagesQuery } from "@/lib/ap/queries";

export const Route = createFileRoute("/runs/$runId")({
  loader: async ({ context, params }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(runQuery(params.runId)),
      context.queryClient.ensureQueryData(stagesQuery(params.runId)),
    ]);
  },
  head: () => ({
    meta: [
      { title: "Invoice run — ClearPay AP" },
      { name: "description", content: "Step-by-step checks and the decision for one invoice." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RunPage,
  notFoundComponent: () => (
    <Page>
      <PageHeader title="Run not found" description="This invoice run doesn't exist or was removed." />
      <Button asChild>
        <Link to="/">Process an invoice</Link>
      </Button>
    </Page>
  ),
  errorComponent: RunError,
});

function RunError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <Page>
      <PageHeader title="This run didn't load" description="Something went wrong while loading the run." />
      <Button
        onClick={() => {
          void router.invalidate();
          reset();
        }}
      >
        Try again
      </Button>
    </Page>
  );
}

function RunPage() {
  const { runId } = Route.useParams();
  const live = (status: string | undefined) => (status === "processing" ? 1500 : false);
  const { data: run } = useSuspenseQuery({
    ...runQuery(runId),
    refetchInterval: (q) => live(q.state.data?.status),
  });
  const { data: stages } = useSuspenseQuery({
    ...stagesQuery(runId),
    refetchInterval: () => live(run.status),
  });
  useRunRealtime(runId, run.status === "processing");

  const title = run.invoice_number ? `Invoice ${run.invoice_number}` : run.file_name;
  return (
    <Page>
      <PageHeader
        title={title}
        description={[run.vendor_id, run.po_number ? `PO ${run.po_number}` : null, run.file_name]
          .filter(Boolean)
          .join(" · ")}
      />
      <RunView run={run} stages={stages} />
    </Page>
  );
}
