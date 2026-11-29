import { ImagePlus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useWork } from "@/components/WorkContext";

export default function ItemCard({ item }) {
  const { push } = useWork();

  return (
    <div className="space-y-2">
      <div className="relative grid h-[168px] w-[168px] place-items-center overflow-hidden rounded-md border border-border/70 bg-black/40">
        <span className="mono text-[26px] leading-none text-muted-foreground/30">–</span>
        {item.imagePath && (
          <span className="mono absolute inset-x-2 bottom-2 truncate text-center text-[9px] text-muted-foreground/60">
            {item.imagePath}
          </span>
        )}
      </div>
      <div className="flex w-[168px] flex-col gap-1.5">
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-2 text-[11px]"
          onClick={() => push({ level: "note", text: `${item.name} · image file chosen` })}
        >
          <ImagePlus className="h-3 w-3" /> Change image
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 gap-2 text-[11px] text-muted-foreground hover:text-foreground"
          onClick={() => push({ level: "note", text: "Image folder reloaded." })}
        >
          <RefreshCw className="h-3 w-3" /> Refresh images
        </Button>
      </div>
    </div>
  );
}