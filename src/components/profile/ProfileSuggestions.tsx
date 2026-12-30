import { useState, useEffect } from "react";
import { Sparkles, Check, X, Loader2, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ProfileIcon } from "./ProfileIcon";
import { supabase } from "@/integrations/supabase/client";
import { showToast } from "@/lib/toast";
import type { ProfileCategory } from "@/hooks/useProfile";
import { userErrorMessage } from "@/lib/function-error";

interface Suggestion {
  category_slug: string;
  label: string;
  value: string;
  confidence: "high" | "medium" | "low";
  reason: string;
}

interface ProfileSuggestionsProps {
  categories: ProfileCategory[];
  factCount: number;
  noteCount: number;
  /**
   * Adds the fact (write_fact files it under the section slug). Resolves once
   * it is saved and rejects when it was not (the caller reports why).
   */
  onAccept: (data: { category_slug: string; label: string; value: string }) => Promise<unknown>;
}

const STORAGE_KEY = "menerio-dismissed-profile-suggestions";
const LAST_RUN_KEY = "menerio-profile-suggestions-last-run";
const LAST_RUN_NOTE_COUNT_KEY = "menerio-profile-suggestions-last-run-note-count";
const NEW_NOTES_THRESHOLD = 5;

function getDismissed(): string[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  } catch { return []; }
}

function dismissSuggestion(key: string) {
  const dismissed = getDismissed();
  dismissed.push(key);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(dismissed));
}

function suggestionKey(s: Suggestion) {
  return `${s.category_slug}:${s.label}:${s.value}`;
}

function getLastRun(): number {
  return parseInt(localStorage.getItem(LAST_RUN_KEY) || "0", 10);
}

function getLastRunNoteCount(): number {
  return parseInt(localStorage.getItem(LAST_RUN_NOTE_COUNT_KEY) || "0", 10);
}

const CONFIDENCE_COLORS: Record<string, string> = {
  high: "bg-green-500",
  medium: "bg-yellow-500",
  low: "bg-muted-foreground/50",
};

export function ProfileSuggestions({ categories, factCount, noteCount, onAccept }: ProfileSuggestionsProps) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [dismissed, setDismissed] = useState<string[]>(getDismissed());
  const [lastRun, setLastRun] = useState(getLastRun());
  const [lastRunNoteCount, setLastRunNoteCount] = useState(getLastRunNoteCount());
  const [showNudge, setShowNudge] = useState(false);

  // Show nudge if sparse profile + many notes
  useEffect(() => {
    if (factCount < 3 && noteCount > 10 && suggestions.length === 0 && !loading) {
      setShowNudge(true);
    } else {
      setShowNudge(false);
    }
  }, [factCount, noteCount, suggestions.length, loading]);

  const newNotesSinceRun = Math.max(0, noteCount - lastRunNoteCount);
  const hasEverRun = lastRun > 0;
  const canRunAgain = !hasEverRun || newNotesSinceRun >= NEW_NOTES_THRESHOLD;
  const timeSinceRun = lastRun ? formatTimeAgo(lastRun) : null;

  async function runAnalysis() {
    if (!canRunAgain && suggestions.length > 0) {
      showToast.error(`Add at least ${NEW_NOTES_THRESHOLD} new notes before re-analyzing`);
      return;
    }
    setLoading(true);
    setShowNudge(false);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Not authenticated");

      const resp = await supabase.functions.invoke("generate-profile-suggestions", {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });

      if (resp.error) throw resp.error;
      const body = resp.data;

      if (body.error) throw new Error(body.error);

      const filtered = (body.suggestions || []).filter(
        (s: Suggestion) => !dismissed.includes(suggestionKey(s))
      );
      setSuggestions(filtered);
      const now = Date.now();
      localStorage.setItem(LAST_RUN_KEY, String(now));
      localStorage.setItem(LAST_RUN_NOTE_COUNT_KEY, String(noteCount));
      setLastRun(now);
      setLastRunNoteCount(noteCount);

      if (filtered.length === 0) {
        showToast.info("No new suggestions found.");
      } else {
        showToast.success(`Found ${filtered.length} suggestion${filtered.length > 1 ? "s" : ""}`);
      }
    } catch (err: any) {
      console.error(err);
      showToast.error(userErrorMessage(err, "Failed to generate suggestions"));
    } finally {
      setLoading(false);
    }
  }

  async function handleAccept(s: Suggestion) {
    // The section needs no row of its own: the fact is filed by slug and
    // shows under the taxonomy's section name until one exists.
    try {
      await onAccept({ category_slug: s.category_slug, label: s.label, value: s.value });
    } catch {
      // Not saved (the hook said why): the suggestion stays, so it can be
      // accepted again. It used to be dismissed for good either way.
      return;
    }
    handleDismiss(s);
  }

  function handleDismiss(s: Suggestion) {
    const key = suggestionKey(s);
    dismissSuggestion(key);
    setDismissed((prev) => [...prev, key]);
    setSuggestions((prev) => prev.filter((x) => suggestionKey(x) !== key));
  }

  const visibleSuggestions = suggestions.filter((s) => !dismissed.includes(suggestionKey(s)));

  return (
    <div className="space-y-3">
      {/* Nudge banner */}
      {showNudge && (
        <Card className="border-primary/30 bg-primary/5">
          <CardContent className="p-4 flex items-center gap-3">
            <Sparkles className="h-5 w-5 text-primary shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium">You have {noteCount} notes but a sparse profile.</p>
              <p className="text-xs text-muted-foreground">Want me to suggest some entries based on what I see in your notes?</p>
            </div>
            <Button size="sm" onClick={runAnalysis} disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4 mr-1" />}
              Suggest
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Suggestion cards */}
      {visibleSuggestions.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-primary" />
              AI Suggestions
            </h3>
            {timeSinceRun && (
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <Clock className="h-3 w-3" /> Last analyzed {timeSinceRun}
              </span>
            )}
          </div>
          {visibleSuggestions.map((s) => {
            const cat = categories.find((c) => c.slug === s.category_slug);
            return (
              <Card key={suggestionKey(s)} className="border-dashed">
                <CardContent className="p-3 flex items-start gap-3">
                  <div className="shrink-0 mt-0.5">
                    {cat && <ProfileIcon name={cat.icon || "folder"} className="h-4 w-4 text-muted-foreground" />}
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">{s.label}</span>
                      <span className={`inline-block h-2 w-2 rounded-full ${CONFIDENCE_COLORS[s.confidence]}`} />
                      {cat && <Badge variant="outline" className="text-[10px] px-1.5 py-0">{cat.name}</Badge>}
                    </div>
                    <p className="text-sm text-foreground">{s.value}</p>
                    <p className="text-xs text-muted-foreground">{s.reason}</p>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => handleAccept(s)} title="Add to profile">
                      <Check className="h-3.5 w-3.5 text-green-600" />
                    </Button>
                    <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => handleDismiss(s)} title="Dismiss">
                      <X className="h-3.5 w-3.5 text-muted-foreground" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* FAB / trigger button when no nudge and no suggestions visible */}
      {!showNudge && visibleSuggestions.length === 0 && (
        <Button
          variant="outline"
          className="w-full"
          onClick={runAnalysis}
          disabled={loading || !canRunAgain}
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
              Analyzing your notes for profile suggestions…
            </>
          ) : !canRunAgain ? (
            <>
              <Clock className="h-4 w-4 mr-2" />
              {newNotesSinceRun === 0
                ? `Add new notes to refresh suggestions`
                : `${NEW_NOTES_THRESHOLD - newNotesSinceRun} more note${NEW_NOTES_THRESHOLD - newNotesSinceRun === 1 ? "" : "s"} until next analysis`}
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4 mr-2" />
              {hasEverRun
                ? `Re-analyze (${newNotesSinceRun} new note${newNotesSinceRun === 1 ? "" : "s"})`
                : "Suggest entries from my notes"}
            </>
          )}
        </Button>
      )}
    </div>
  );
}

function formatTimeAgo(ts: number): string {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}
