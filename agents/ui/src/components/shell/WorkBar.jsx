import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Link } from "@tanstack/react-router";
import { ChevronDown, Crosshair, Pause, Play, Square } from "lucide-react";
import { cn } from "@/lib/utils";
import { useWork } from "@/components/WorkContext";

const LEVEL = {
  success: "#A5FF00",
  note: "#9FABBC",
  warning: "#FFD400",
  error: "#FF0055",
};

const RAINBOW = "linear-gradient(90deg,#00F0FF 0%,#A5FF00 26%,#FFD400 46%,#FF8A1F 64%,#FF3DBE 82%,#A855F7 100%)";
const PAUSED_GRADIENT = "linear-gradient(90deg,#FFD400 0%,#FF8A1F 100%)";

const IDLE = { mode: "idle", label: "Idle", counts: null, current: null, progress: 0 };

function BarButton({ children, onClick, className }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "mono flex items-center gap-1.5 rounded-sm border border-border/70 px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground",
        className
      )}
    >
      {children}
    </button>
  );
}

export default function WorkBar() {
  const { bar, setBar, line, recent } = useWork();
  const [open, setOpen] = useState(false);
  const paused = bar.mode === "paused";
  const running = bar.mode === "working" || paused;
  const hue = LEVEL[line.level] || LEVEL.note;
  const pct = Math.round((bar.progress || 0) * 100);

  return (
    <div className="relative z-30 shrink-0 border-b border-border/70 bg-card/35 backdrop-blur-sm">
      <div className="flex h-11 items-center gap-3 px-5 md:px-8 xl:px-10">
        <span className="mono hidden text-[10px] uppercase tracking-[0.18em] text-muted-foreground sm:block">Work</span>
        <span className="hidden h-3 w-px bg-border sm:block" />
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">
          {bar.mode === "idle" ? (
            <span className="text-muted-foreground">Idle</span>
          ) : paused ? (
            <span className="text-amber-300">Paused · {bar.label}</span>
          ) : (
            bar.label
          )}
        </span>

        {running && (
          <div className="flex shrink-0 items-center gap-1.5">
            {bar.current && (
              <Link
                to="/items/$itemId"
                params={{ itemId: bar.current }}
                className="mono flex items-center gap-1.5 rounded-sm border border-border/70 px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
              >
                <Crosshair className="h-2.5 w-2.5" /> Current
              </Link>
            )}
            {paused ? (
              <BarButton onClick={() => setBar({ ...bar, mode: "working" })}>
                <Play className="h-2.5 w-2.5" /> Resume
              </BarButton>
            ) : (
              <BarButton onClick={() => setBar({ ...bar, mode: "paused" })}>
                <Pause className="h-2.5 w-2.5" /> Pause
              </BarButton>
            )}
            <BarButton onClick={() => setBar(IDLE)}>
              <Square className="h-2.5 w-2.5" /> Cancel
            </BarButton>
          </div>
        )}
      </div>

      <div className="px-5 pb-3 md:px-8 xl:px-10">
        <div className="mb-1.5 flex items-end justify-between gap-4">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="kicker text-foreground/80">Progress</span>
            <span
              className={cn(
                "mono rounded-sm border px-1.5 py-0.5 text-[9px] uppercase tracking-[0.12em]",
                paused
                  ? "border-amber-400/40 text-amber-300"
                  : bar.mode === "idle"
                    ? "border-border/70 text-muted-foreground"
                    : "border-signal/40 text-signal"
              )}
            >
              {bar.mode === "idle" ? "idle" : paused ? "paused" : "running"}
            </span>
            {bar.counts && (
              <span className="mono truncate text-[10px] tabular-nums text-muted-foreground">{bar.counts}</span>
            )}
          </div>
          <span className="font-heading text-[18px] font-extrabold leading-none tabular-nums text-foreground">
            {pct}
            <span className="ml-0.5 text-[11px] font-bold text-muted-foreground">%</span>
          </span>
        </div>

        <div className="relative h-3 overflow-hidden rounded-full border border-white/10 bg-black/60 shadow-[inset_0_1px_6px_rgba(0,0,0,0.85)]">
          <motion.div
            className="relative h-full rounded-full"
            style={{
              backgroundImage: paused ? PAUSED_GRADIENT : RAINBOW,
              boxShadow: "0 0 18px -2px rgba(0,240,255,0.55)",
            }}
            initial={false}
            animate={{ width: `${pct}%` }}
            transition={{ duration: 0.55, ease: [0.19, 1, 0.22, 1] }}
          />
          <div className="pointer-events-none absolute inset-0 flex opacity-70">
            {Array.from({ length: 10 }).map((_, i) => (
              <span key={i} className="flex-1 border-r border-black/50 last:border-0" />
            ))}
          </div>
        </div>
      </div>

      <div className="flex h-9 items-center gap-2 px-5 md:px-8 xl:px-10">
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ background: hue, boxShadow: `0 0 8px ${hue}` }}
        />
        <span className="min-w-0 flex-1 truncate text-[12px]" style={{ color: hue }}>
          {line.text}
        </span>
        <button
          onClick={() => setOpen((v) => !v)}
          className="mono flex shrink-0 items-center gap-1 text-[10px] uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:text-foreground"
        >
          recent
          <ChevronDown className={cn("h-3 w-3 transition-transform", open && "rotate-180")} />
        </button>
        <span className="h-3 w-px bg-border" />
        <Link
          to="/log"
          className="mono shrink-0 text-[10px] uppercase tracking-[0.12em] text-primary hover:underline"
        >
          Open log
        </Link>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.26, ease: [0.19, 1, 0.22, 1] }}
            className="overflow-hidden"
          >
            <div className="max-h-56 overflow-y-auto border-t border-border/40 bg-black/25 px-5 md:px-8 xl:px-10">
              {recent.map((row, i) => (
                <div
                  key={`${row.time}-${i}`}
                  className="flex items-start gap-3 border-b border-border/25 py-2 last:border-0"
                >
                  <span className="mono w-14 shrink-0 text-[10px] tabular-nums text-muted-foreground/70">
                    {row.time}
                  </span>
                  <span
                    className="mono w-16 shrink-0 text-[10px] uppercase tracking-[0.12em]"
                    style={{ color: LEVEL[row.level] || LEVEL.note }}
                  >
                    {row.level}
                  </span>
                  <span className="min-w-0 flex-1 text-[12px] leading-relaxed text-foreground/85">{row.text}</span>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}