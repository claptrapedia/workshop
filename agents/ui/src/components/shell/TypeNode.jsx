import { Link } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

function Count({ node }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      {node.needs > 0 && (
        <span className="h-1.5 w-1.5 rounded-full bg-amber-300 shadow-[0_0_6px_rgba(255,212,0,0.8)]" />
      )}
      <span className="mono text-[10px] tabular-nums text-muted-foreground">{node.total}</span>
    </span>
  );
}

export default function TypeNode({ node, icon: Icon, open, onToggle }) {
  const kids = node.children || node.characters || [];
  const hue = node.hue || "#00F0FF";

  return (
    <div className="mb-0.5">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={cn(
          "flex w-full items-center gap-2.5 rounded-sm px-2 py-2 text-left transition-colors",
          open ? "bg-white/[0.055]" : "hover:bg-white/[0.035]"
        )}
      >
        <span
          className="grid h-7 w-7 shrink-0 place-items-center rounded-sm border"
          style={{ borderColor: `${hue}66`, background: `${hue}18`, color: hue }}
        >
          <Icon className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-foreground">{node.label}</span>
        <Count node={node} />
        <ChevronRight
          className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")}
        />
      </button>

      <AnimatePresence initial={false}>
        {open && kids.length > 0 && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.19, 1, 0.22, 1] }}
            className="overflow-hidden"
          >
            <div className="ml-[22px] border-l border-border/60 py-1 pl-2">
              {kids.map((kid) => (
                <Link
                  key={kid.id}
                  to="/"
                  search={{ type: kid.id }}
                  className="group flex items-center gap-2 rounded-sm px-2 py-1.5 transition-colors hover:bg-white/[0.05]"
                >
                  <span className="h-1 w-1 shrink-0 rounded-full" style={{ background: hue }} />
                  <span className="min-w-0 flex-1 truncate text-[12px] text-muted-foreground group-hover:text-foreground">
                    {kid.label}
                  </span>
                  <Count node={kid} />
                </Link>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}