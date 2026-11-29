import { useState } from "react";
import { ExternalLink } from "lucide-react";
import Panel from "@/components/common/Panel";
import Chip from "@/components/common/Chip";
import CaptureDialog from "./CaptureDialog";
import { useWork } from "@/components/WorkContext";

export default function SourcesColumn({ item }) {
  const { push } = useWork();
  const [active, setActive] = useState(null);
  const sources = item.sources || [];

  return (
    <Panel
      title="Sources"
      kicker="pages behind the draft"
      accent="#FFD400"
      actions={<Chip tone="muted">{sources.length} pages</Chip>}
      bodyClassName="flex flex-col gap-3"
    >
      {sources.length ? (
        <div className="divide-y divide-border/30">
          {sources.map((source) => (
            <div key={source.id} className="py-2.5 first:pt-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-medium text-foreground">{source.page}</div>
                  <div className="mono mt-0.5 truncate text-[10px] text-muted-foreground">{source.signal}</div>
                </div>
                <button
                  onClick={() => setActive(source)}
                  className="mono shrink-0 rounded-sm border border-signal/45 bg-signal/10 px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-signal transition-colors hover:bg-signal/20"
                >
                  {source.state}
                </button>
              </div>

              {source.scope ? (
                <div className="mono mt-1.5 text-[10px] uppercase tracking-[0.12em] text-muted-foreground/70">
                  scope · {source.scope}
                </div>
              ) : (
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="mono min-w-0 flex-1 truncate text-[10px] text-muted-foreground/70">
                    {source.url}
                  </span>
                  <button
                    onClick={() =>
                      push({ level: "note", text: `${source.page} shared with element · incendiary.` })
                    }
                    className="mono flex shrink-0 items-center gap-1 text-[10px] uppercase tracking-[0.12em] text-primary hover:underline"
                  >
                    <ExternalLink className="h-2.5 w-2.5" /> Share with
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-sm border border-dashed border-border/70 bg-black/20 px-3 py-6 text-center">
          <p className="text-[13px] text-muted-foreground">No pages found yet.</p>
          <p className="mono mt-2 text-[10px] uppercase tracking-[0.12em] text-muted-foreground/60">
            Find pages stores the URLs
          </p>
        </div>
      )}

      <p className="mono mt-auto border-t border-border/40 pt-3 text-[10px] leading-relaxed text-muted-foreground/70">
        A shared capture applies to every item that matches its scope. There is no include or exclude switch.
      </p>

      <CaptureDialog source={active} onClose={() => setActive(null)} />
    </Panel>
  );
}