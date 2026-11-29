import { cn } from "@/lib/utils";
import { STATUS } from "@/data/workshop";

const CHIPS = ["Not started", "Drafted", "Exported", "Needs attention"];

export default function StatusChips({ value, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {CHIPS.map((chip) => {
        const active = value === chip;
        const hue = STATUS[chip];
        return (
          <button
            key={chip}
            onClick={() => onChange(active ? null : chip)}
            className={cn(
              "inline-flex items-center gap-2 rounded-sm border px-2.5 py-1.5 text-[12px] font-medium transition-colors",
              active
                ? "text-foreground"
                : "border-border/70 text-muted-foreground hover:border-border hover:text-foreground"
            )}
            style={active ? { borderColor: `${hue}88`, background: `${hue}18` } : undefined}
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: hue }} />
            {chip}
          </button>
        );
      })}
    </div>
  );
}