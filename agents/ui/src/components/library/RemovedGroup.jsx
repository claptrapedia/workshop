import { ChevronRight, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

export default function RemovedGroup({ rows, open, onToggle, onRestore }) {
  return (
    <div id="removed" className="border-t border-border/60">
      <div className="flex items-center gap-3 bg-white/[0.02] px-3 py-2.5">
        <button onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
          <ChevronRight
            className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")}
          />
          <span className="truncate font-heading text-[14px] font-bold uppercase tracking-[0.08em] text-foreground">
            Removed
          </span>
          <span className="mono shrink-0 text-[11px] tabular-nums text-muted-foreground">{rows.length}</span>
        </button>
      </div>

      {open &&
        rows.map((row) => (
          <div
            key={row.id}
            className="flex items-center gap-3 border-b border-border/30 px-3 py-2 pl-9 last:border-0"
          >
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14px] font-semibold text-muted-foreground">{row.name}</div>
              <div className="mono mt-0.5 truncate text-[11px] text-muted-foreground/70">{row.reason}</div>
            </div>
            <button
              onClick={() => onRestore(row)}
              className="mono flex shrink-0 items-center gap-1.5 rounded-sm border border-border/70 px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:border-signal/50 hover:text-signal"
            >
              <RotateCcw className="h-2.5 w-2.5" /> Restore
            </button>
          </div>
        ))}
    </div>
  );
}