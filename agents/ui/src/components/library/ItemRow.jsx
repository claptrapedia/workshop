import { Link } from "@tanstack/react-router";
import { CornerDownRight } from "lucide-react";
import { ELEMENT, RARITY, STATUS } from "@/data/workshop";

function Tag({ label, hue }) {
  return (
    <span
      className="rounded-sm border px-1.5 py-[1px] font-mono text-[9px] uppercase tracking-[0.14em]"
      style={{ color: hue, borderColor: `${hue}55`, background: `${hue}14` }}
    >
      {label}
    </span>
  );
}

export default function ItemRow({ row, onDuplicate }) {
  const statusHue = STATUS[row.status] || STATUS["Not started"];

  return (
    <div className="group flex items-center gap-3 border-b border-border/30 px-3 py-2 transition-colors hover:bg-white/[0.03]">
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-sm border border-border/60 bg-black/40">
        <span className="mono text-[12px] leading-none text-muted-foreground/40">–</span>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {row.duplicate ? (
            <span className="truncate text-[14px] font-semibold text-foreground">{row.name}</span>
          ) : (
            <Link
              to="/items/$itemId"
              params={{ itemId: row.id }}
              className="truncate text-[14px] font-semibold text-foreground transition-colors group-hover:text-primary"
            >
              {row.name}
            </Link>
          )}
          {row.rarity && <Tag label={row.rarity} hue={RARITY[row.rarity]} />}
          {row.element && <Tag label={row.element} hue={ELEMENT[row.element]} />}
          {row.duplicate && (
            <button
              onClick={onDuplicate}
              className="mono inline-flex items-center gap-1 rounded-sm border border-destructive/40 bg-destructive/10 px-1.5 py-[1px] text-[9px] uppercase tracking-[0.14em] text-destructive transition-colors hover:bg-destructive/20"
            >
              <CornerDownRight className="h-2.5 w-2.5" /> Duplicate · {row.duplicate}
            </button>
          )}
        </div>
        <div className="mono mt-0.5 truncate text-[11px] text-muted-foreground">{row.meta}</div>
      </div>

      <span
        className="shrink-0 rounded-sm border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.14em]"
        style={{ color: statusHue, borderColor: `${statusHue}55`, background: `${statusHue}14` }}
      >
        {row.status}
      </span>
    </div>
  );
}