import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import ItemHeader from "@/components/item/ItemHeader";
import ItemErrorPanel from "@/components/item/ItemErrorPanel";
import DraftColumn from "@/components/item/DraftColumn";
import GameDataColumn from "@/components/item/GameDataColumn";
import SourcesColumn from "@/components/item/SourcesColumn";
import { getRow } from "@/data/workshop";

export const Route = createFileRoute("/_workshop/items/$itemId")({
  head: () => ({ meta: [{ title: "Item · Claptrapedia Workshop" }] }),
  component: ItemPage,
});

function ItemPage() {
  const { itemId } = Route.useParams();
  const item = getRow(itemId);

  if (!item) {
    return (
      <div className="space-y-4">
        <Link
          to="/"
          className="mono inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.14em] text-muted-foreground hover:text-primary"
        >
          <ArrowLeft className="h-3 w-3" /> Library
        </Link>
        <p className="text-[15px] text-muted-foreground">No candidate with that id in the working set.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <ItemHeader item={item} />
      {item.error && <ItemErrorPanel item={item} />}
      <div className="grid gap-4 xl:grid-cols-3">
        <DraftColumn key={`draft-${item.id}`} item={item} />
        <GameDataColumn key={`data-${item.id}`} item={item} />
        <SourcesColumn key={`sources-${item.id}`} item={item} />
      </div>
    </div>
  );
}