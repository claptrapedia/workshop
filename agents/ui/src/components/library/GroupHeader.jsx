import { ChevronRight, Play } from "lucide-react";
import { cn } from "@/lib/utils";

export default function GroupHeader({ group, depth = 0, open, onToggle, onStart }) {
  return (
    <div
      className={cn(
        "flex items-center gap-3 border-b border-border/50 px-3 py-2.5",
        depth === 0 ? "bg-white/[0.025]" : "bg-transparent"
      )}
    >
      <button onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
        <ChevronRight
          className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")}
        />
        <span
          className={cn(
            "truncate font-heading font-bold uppercase tracking-[0.08em] text-foreground",
            depth === 0 ? "text-[14px]" : "text-[13px] text-foreground/85"
          )}
        >
          {group.label}
        </span>
        {group.total != null && (
          <span className="mono shrink-0 text-[11px] tabular-nums">
            <span className="text-signal">{group.done}</span>
            <span className="text-muted-foreground/40"> / </span>
            <span className="text-amber-300">{group.needs}</span>
            <span className="text-muted-foreground/40"> / </span>
            <span className="text-muted-foreground">{group.total}</span>
          </span>
        )}
      </button>
      <button
        onClick={onStart}
        className="mono flex shrink-0 items-center gap-1 rounded-sm border border-border/70 px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
      >
        <Play className="h-2.5 w-2.5" /> Start from here
      </button>
    </div>
  );
}