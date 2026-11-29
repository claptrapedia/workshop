import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import Panel from "@/components/common/Panel";
import Chip from "@/components/common/Chip";
import { cn } from "@/lib/utils";

export default function GameDataColumn({ item }) {
  const [open, setOpen] = useState(false);
  const fields = item.fields || [];

  return (
    <Panel
      title="Game data"
      kicker="read-only · from the extract"
      accent="#A855F7"
      actions={<Chip tone="muted">extract</Chip>}
      bodyClassName="flex flex-col gap-3"
    >
      {fields.length ? (
        <dl className="divide-y divide-border/30">
          {fields.map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-4 py-2">
              <dt className="mono shrink-0 text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                {label}
              </dt>
              <dd className="mono min-w-0 break-all text-right text-[11px] text-foreground/90">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-[13px] text-muted-foreground">No extracted fields on this candidate.</p>
      )}

      {item.raw && item.raw.length > 0 && (
        <>
          <button
            onClick={() => setOpen((value) => !value)}
            className="mono flex w-full items-center justify-between rounded-sm border border-border/60 px-2.5 py-2 text-[10px] uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:border-border hover:text-foreground"
          >
            Original fields
            <ChevronDown className={cn("h-3 w-3 transition-transform", open && "rotate-180")} />
          </button>

          <AnimatePresence initial={false}>
            {open && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.26, ease: [0.19, 1, 0.22, 1] }}
                className="overflow-hidden"
              >
                <div className="space-y-2">
                  {item.raw.map((record) => (
                    <div key={record.path} className="rounded-sm border border-border/60 bg-black/30">
                      <div className="flex items-center justify-between gap-2 border-b border-border/50 px-2.5 py-1.5">
                        <span className="mono truncate text-[10px] text-foreground/85">{record.path}</span>
                        <Chip tone="muted">{record.kind}</Chip>
                      </div>
                      <dl className="divide-y divide-border/25">
                        {record.fields.map(([key, value]) => (
                          <div key={key} className="flex items-baseline justify-between gap-3 px-2.5 py-1.5">
                            <dt className="mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
                              {key}
                            </dt>
                            <dd className="mono min-w-0 break-all text-right text-[11px] text-foreground/85">
                              {value}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}
    </Panel>
  );
}