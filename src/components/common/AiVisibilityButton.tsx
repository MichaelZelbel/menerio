import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { fetchAiFootprint } from "@/hooks/useAiFootprint";
import {
  useToggleAiVisibility,
  useToggleSensitivePerson,
  type AiKind,
} from "@/hooks/useAiVisibility";

import { AiFootprintDialog } from "@/components/common/AiFootprintDialog";

export type AiEntityKind = "person" | "note" | "moment" | "collection_item" | "action_item";

const kindToTable: Record<Exclude<AiEntityKind, "person">, AiKind> = {
  note: "notes",
  moment: "moments",
  collection_item: "collection_items",
  action_item: "action_items",
};

interface Props {
  kind: AiEntityKind;
  id: string;
  hidden: boolean;
  className?: string;
  /** Render as icon-only (no label). Defaults to false. */
  iconOnly?: boolean;
}

/**
 * Unified visibility toggle for any AI-touched entity.
 *  - Eye + "AI"     = visible to AI (Lexicon, People, Graph, AI Chat, MCP)
 *  - EyeOff + "Hidden" = hidden from all AI surfaces
 *
 * For `kind="person"` this flips `is_sensitive` (which also cascades to
 * linked notes/moments/actions). For all other kinds it flips
 * `ai_visibility` on the row itself.
 */
export function AiVisibilityButton({ kind, id, hidden, className, iconOnly = false }: Props) {
  const togglePerson = useToggleSensitivePerson();
  const toggleItem = useToggleAiVisibility(
    kind === "person" ? "contacts" : kindToTable[kind],
  );

  const [optimistic, setOptimistic] = useState(hidden);
  const [footprintOpen, setFootprintOpen] = useState(false);
  useEffect(() => setOptimistic(hidden), [hidden]);

  // A note about a person marked sensitive is closed to AI whatever its own
  // setting says. The database answers that as `ai_readable`; the button must
  // not claim "visible to AI" for such a note.
  const { data: readable } = useQuery({
    queryKey: ["note-ai-readable", id],
    enabled: kind === "note" && !hidden,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("notes").select("ai_readable").eq("id", id).maybeSingle();
      if (error) throw error;
      return data?.ai_readable !== false;
    },
    staleTime: 30_000,
  });
  const closedBySensitivePerson = kind === "note" && !hidden && readable === false;

  const pending = kind === "person" ? togglePerson.isPending : toggleItem.isPending;

  const onClick = () => {
    const next = !optimistic;
    setOptimistic(next);
    if (kind === "person") {
      togglePerson.mutate(
        { id, isSensitive: next },
        { onError: () => setOptimistic(hidden) },
      );
    } else {
      toggleItem.mutate(
        { id, visibility: next ? "hidden" : "visible" },
        {
          onError: () => setOptimistic(hidden),
          onSuccess: async () => {
            if (next && kind === "note") {
              try {
                const fp = await fetchAiFootprint(id);
                const total =
                  fp.wikiPages.length +
                  fp.profileEntries.length +
                  fp.connections.length;
                if (total > 0) setFootprintOpen(true);
              } catch {
                // Silent: if the footprint check fails, skip the dialog
                // rather than showing a misleading "nothing to clean up".
              }
            }
          },
        },
      );
    }
  };

  const tooltip = closedBySensitivePerson
    ? "Hidden from AI because this note is about someone you marked sensitive. Take the mark off that person to open it again."
    : optimistic
    ? kind === "person"
      ? "Hidden from AI. Linked notes & moments are hidden too. Click to make visible."
      : "Hidden from AI: excluded from Lexicon, People, Knowledge Graph, AI Chat and MCP. Local search still finds it. Click to make visible."
    : kind === "person"
      ? "Visible to AI. Click to hide this person and everything linked to them from all AI features."
      : "Visible to AI: used in Lexicon, People profiles, Knowledge Graph, AI Chat, and MCP clients. Click to hide.";

  const shownHidden = optimistic || closedBySensitivePerson;
  const Icon = pending ? Loader2 : shownHidden ? EyeOff : Eye;
  const label = shownHidden ? "Hidden" : "AI";

  return (
    <>
      <TooltipProvider delayDuration={200}>
        <Tooltip>
          <TooltipTrigger asChild>
            <span tabIndex={closedBySensitivePerson ? 0 : undefined} className="inline-flex">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClick}
              disabled={pending || closedBySensitivePerson}
              aria-pressed={shownHidden}
              className={cn(
                "h-7 gap-1.5 px-2 text-xs font-normal",
                shownHidden
                  ? "text-muted-foreground border-dashed"
                  : "text-foreground",
                className,
              )}
            >
              <Icon className={cn("h-3.5 w-3.5", pending && "animate-spin")} />
              {!iconOnly && <span>{label}</span>}
            </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="max-w-xs">
            {tooltip}
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
      {kind === "note" && (
        <AiFootprintDialog
          noteId={id}
          open={footprintOpen}
          onOpenChange={setFootprintOpen}
        />
      )}
    </>
  );
}
