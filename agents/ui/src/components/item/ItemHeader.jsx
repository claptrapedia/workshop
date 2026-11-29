import { Link } from "@tanstack/react-router";
import { ArrowLeft, Check, PenLine, Play, Search, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import ItemCard from "./ItemCard";
import RenameField from "./RenameField";
import { useWork } from "@/components/WorkContext";
import { ELEMENT, RARITY } from "@/data/workshop";

function ChipTag({ label }) {
  const hue = RARITY[label] || ELEMENT[label];
  if (!hue) {
    return (
      <span className="rounded-sm border border-border bg-white/[0.03] px-2 py-[3px] font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </span>
    );
  }
  return (
    <span
      className="rounded-sm border px-2 py-[3px] font-mono text-[10px] uppercase tracking-[0.14em]"
      style={{ color: hue, borderColor: `${hue}55`, background: `${hue}14` }}
    >
      {label}
    </span>
  );
}

export default function ItemHeader({ item }) {
  const { push } = useWork();
  const name = item.name;

  return (
    <div className="space-y-4">
      <Link
        to="/"
        className="mono inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.14em] text-muted-foreground hover:text-primary"
      >
        <ArrowLeft className="h-3 w-3" /> Library
      </Link>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="font-heading text-[30px] font-extrabold uppercase leading-none tracking-[-0.01em] text-foreground md:text-[40px]">
            {name}
          </h1>
          <div className="mono mt-2 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
            extract name · {item.extractName || name}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="gap-2 text-[12px]"
            onClick={() => push({ level: "note", text: `${name} · finding pages` })}
          >
            <Search className="h-3.5 w-3.5" /> Find pages
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-2 text-[12px]"
            onClick={() => push({ level: "note", text: `${name} · writing the draft` })}
          >
            <PenLine className="h-3.5 w-3.5" /> Write draft
          </Button>
          <Button
            size="sm"
            className="gap-2 bg-primary text-[12px] font-semibold text-primary-foreground hover:bg-primary/90"
            onClick={() => push({ level: "success", text: `${name} approved. It is ready for the queue.` })}
          >
            <Check className="h-3.5 w-3.5" /> Approve
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="gap-2 text-[12px] text-muted-foreground hover:text-foreground"
            onClick={() => push({ level: "note", text: `${name} unapproved. Write draft is allowed again.` })}
          >
            <Undo2 className="h-3.5 w-3.5" /> Unapprove
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="gap-2 text-[12px]"
            onClick={() => push({ level: "note", text: `Run started at ${name}.` })}
          >
            <Play className="h-3.5 w-3.5" /> Run {name}
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-[168px_1fr]">
        <ItemCard item={item} />
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(item.chips || []).map((chip) => (
              <ChipTag key={chip} label={chip} />
            ))}
          </div>
          <RenameField item={item} />
        </div>
      </div>
    </div>
  );
}