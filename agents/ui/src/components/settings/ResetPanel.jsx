import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export default function ResetPanel({ onReset }) {
  const [value, setValue] = useState("");
  const ready = value === "CONFIRM";

  return (
    <div
      className="rounded-md border border-destructive/50 bg-destructive/[0.07] p-4"
      style={{ borderTopWidth: 2, borderTopColor: "#FF0055" }}
    >
      <div className="flex items-center gap-2">
        <TriangleAlert className="h-4 w-4 text-destructive" />
        <h3 className="font-heading text-[15px] font-bold uppercase tracking-[0.08em] text-destructive">
          Reset app
        </h3>
      </div>
      <p className="mt-2 max-w-2xl text-[12.5px] leading-relaxed text-muted-foreground">
        Deletes the workshop store: the extract, the working set, captures, the queue, the log and the remembered
        agent. The next screen is the upload splash. The database repo, the site repo and the card images stay.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Input
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="Type CONFIRM"
          className="h-9 w-48 rounded-sm border-destructive/40 bg-black/30 font-mono text-[12px]"
        />
        <Button
          disabled={!ready}
          onClick={onReset}
          className="h-9 bg-destructive text-[12px] font-semibold text-destructive-foreground hover:bg-destructive/90"
        >
          Reset app
        </Button>
        <span className="mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground/70">
          any other text does nothing
        </span>
      </div>
    </div>
  );
}