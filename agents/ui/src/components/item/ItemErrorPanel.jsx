import { Copy } from "lucide-react";
import Panel from "@/components/common/Panel";
import Chip from "@/components/common/Chip";
import { useWork } from "@/components/WorkContext";

export default function ItemErrorPanel({ item }) {
  const { push } = useWork();
  const error = item.error;

  const copy = () => {
    navigator.clipboard?.writeText(error.detail).catch(() => {});
    push({ level: "success", text: "CLI output copied." });
  };

  return (
    <Panel
      title="Needs attention"
      kicker="the full error, not a summary"
      accent="#FF0055"
      actions={<Chip tone="danger">failed</Chip>}
      bodyClassName="flex flex-col gap-3"
    >
      <dl className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-sm border border-border/60 bg-black/25 px-3 py-2">
          <dt className="mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">step</dt>
          <dd className="mt-1 text-[13px] text-foreground">{error.step}</dd>
        </div>
        <div className="rounded-sm border border-border/60 bg-black/25 px-3 py-2">
          <dt className="mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">url</dt>
          <dd className="mono mt-1 text-[12px] text-muted-foreground">{error.url || "—"}</dd>
        </div>
      </dl>

      <div className="rounded-sm border border-border/70 bg-black/45">
        <div className="flex items-center justify-between gap-2 border-b border-border/50 px-3 py-2">
          <span className="mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            {item.name} · cli output
          </span>
          <button
            onClick={copy}
            className="mono flex items-center gap-1.5 text-[10px] uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:text-primary"
          >
            <Copy className="h-2.5 w-2.5" /> Copy
          </button>
        </div>
        <pre className="mono max-h-64 overflow-auto whitespace-pre-wrap break-words px-3 py-2.5 text-[11px] leading-[1.85] text-foreground/85">
          {error.detail}
        </pre>
      </div>
    </Panel>
  );
}