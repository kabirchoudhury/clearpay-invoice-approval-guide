<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- **Rules decide, AI only reads and explains.** All approval logic lives in `src/lib/ap/rules.ts` as pure functions with no model or database calls; tests in `src/test/ap-rules.test.ts`. Why: every decision must be reproducible and auditable.
- **Server functions, not edge functions.** The build guide's "extract-invoice" and "evaluate-invoice" are `extractInvoice` / `evaluateInvoice` in `src/lib/ap/runs.functions.ts`, backed by `src/lib/ap/pipeline.server.ts`. Why: this stack does not use edge functions.
- **No sign-in; the browser only reads.** Tables are read-only to the browser and all writes go through server functions with the service client. Why: the user chose an open demo, and writes must still pass through the rules engine.
- **AI models:** extraction uses the current Gemini Flash model and the explanation uses the workspace default text model, set in `src/lib/ap/extraction-schema.ts`. Why: the guide's `google/gemini-2.5-flash` is deprecated on the gateway.
