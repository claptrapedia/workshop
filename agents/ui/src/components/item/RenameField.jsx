import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useWork } from "@/components/WorkContext";

export default function RenameField({ item }) {
  const { push } = useWork();
  const [value, setValue] = useState(item.name);

  const save = (event) => {
    event.preventDefault();
    push({ level: "success", text: `${value || item.name} renamed.` });
  };

  return (
    <form onSubmit={save} className="max-w-md">
      <span className="mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Name</span>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <Input
          value={value}
          onChange={(event) => setValue(event.target.value)}
          className="h-9 w-full max-w-[16rem] rounded-sm border-border/70 bg-black/25 text-[13px]"
        />
        <Button type="submit" size="sm" className="h-9 text-[12px] font-semibold">
          Save
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-9 text-[12px] text-muted-foreground hover:text-foreground"
          onClick={() => setValue(item.name)}
        >
          Cancel
        </Button>
      </div>
      <p className="mono mt-1.5 text-[10px] leading-relaxed text-muted-foreground/70">
        The id stays {item.id}. A later run will not put the old name back.
      </p>
    </form>
  );
}