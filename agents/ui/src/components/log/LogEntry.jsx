import { useState } from "react";
import { Copy } from "lucide-react";
import { useWork } from "@/components/WorkContext";

const LEVEL = {
  success: "#A5FF00",
  note: "#9FABBC",
  warning: "#FFD400",
  error: "#FF0055",
};

export default function LogEntry({ entry }) {
  const { push } = useWork();
  const [open, setOpen] = useState(!!entry.detail);
  const hue = LEVEL[entry.level] || LEVEL.note;

  const copy = () => {
    navigator.clipboard?.writeText(entry.detail).catch(() => {});
    push({ level: "success", text: "CLI output copied." });
  };

  return (
    <div className="border-b border-border/40 px-4 py-3 last:border-0">
      <div className="flex items-start gap-3">
        <span className="mono w-16 shrink-0 text-[11px] tabular-nums text-muted-foreground">{entry.time}</span>
        <span
          className="mono w-16 shrink-0 text-[10px] uppercase tracking-[0.12em]"
          style={{ color: hue }}
        >
          {entry.level}
        </span>
        <span className="min-w-0 flex-1 text-[13px] leading-relaxed text-foreground/90">{entry.text}</span>
        {entry.detail && (
          <button
            onClick={() => setOpen((value) => !value)}
            className="mono shrink-0 text-[10px] uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:text-primary"
          >
            {open ? "hide detail" : "detail"}
          </button>
        )}
      </div>

      {entry.detail && open && (
        <div className="mt-2.5 rounded-sm border border-border/70 bg-black/45">
          <div className="flex items-center justify-between gap-2 border-b border-border/50 px-3 py-1.5">
            <span className="mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">cli output</span>
            <button
              onClick={copy}
              className="mono flex items-center gap-1.5 text-[10px] uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:text-primary"
            >
              <Copy className="h-2.5 w-2.5" /> Copy
            </button>
          </div>
          <pre className="mono max-h-56 overflow-auto whitespace-pre-wrap break-words px-3 py-2.5 text-[11px] leading-[1.85] text-foreground/85">
            {entry.detail}
          </pre>
        </div>
      )}
    </div>
  );
}