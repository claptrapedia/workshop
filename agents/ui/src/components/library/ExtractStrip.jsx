import { CheckCircle2, FileArchive } from "lucide-react";
import { EXTRACT, GAME } from "@/data/workshop";

export default function ExtractStrip() {
  const facts = [
    { label: "Created", value: EXTRACT.created },
    { label: "Extractor", value: `v${EXTRACT.extractor}` },
    { label: "Format", value: `v${EXTRACT.formatVersion}` },
    { label: "Game", value: `${GAME.name} · ${GAME.releaseLabel}` },
    { label: "Candidates", value: EXTRACT.candidates },
  ];

  return (
    <div className="flex flex-wrap items-center gap-x-7 gap-y-3 rounded-sm border border-border/70 bg-card/40 px-4 py-3">
      <div className="flex items-center gap-2.5">
        <span className="grid h-8 w-8 place-items-center rounded-sm border border-signal/40 bg-signal/10 text-signal">
          <FileArchive className="h-4 w-4" />
        </span>
        <span>
          <span className="kicker block">Extract</span>
          <span className="mono block text-[11px] text-foreground">{EXTRACT.short}</span>
        </span>
      </div>

      {facts.map((fact) => (
        <div key={fact.label} className="hidden sm:block">
          <span className="kicker block">{fact.label}</span>
          <span className="mono mt-1 block text-[11px] text-foreground/90">{fact.value}</span>
        </div>
      ))}

      <span className="mono ml-auto flex items-center gap-1.5 text-[10px] uppercase tracking-[0.12em] text-signal">
        <CheckCircle2 className="h-3.5 w-3.5" />
        {EXTRACT.status}
      </span>
    </div>
  );
}