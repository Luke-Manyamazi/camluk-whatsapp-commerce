"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Pencil, RotateCcw, Square, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";
import type { ObjectiveAction } from "@/lib/engine";
import { errorMessage } from "@/lib/query";

type Props = {
  objective: { id: string; text: string; actions?: ObjectiveAction[] };
};

/**
 * Retry, start over (with optional new wording), stop and delete for one objective. The API
 * says which actions are allowed; only those buttons are shown.
 */
export default function ObjectiveActions({ objective }: Props) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(objective.text);
  const actions = objective.actions ?? [];

  const run = useMutation({
    mutationFn: async (action: ObjectiveAction) => {
      const base = `/api/engine/objectives/${objective.id}`;
      if (action === "delete") {
        await apiFetch(base, { method: "DELETE" });
        return { action, id: null };
      }
      const body = action === "restart" && editing ? { text: text.trim() } : {};
      const data = await apiFetch<{ objective: { id: string } }>(`${base}/${action}`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      return { action, id: data.objective.id };
    },
    onSuccess: async ({ action, id }) => {
      setEditing(false);
      await queryClient.invalidateQueries({ queryKey: ["engine"] });
      if (action === "delete") router.push("/engine");
      else if (id && id !== objective.id) router.push(`/engine/objectives/${id}`);
    },
  });

  if (actions.length === 0) return null;
  const busy = run.isPending;
  const confirmThen = (message: string, action: ObjectiveAction) => {
    if (window.confirm(message)) run.mutate(action);
  };

  return (
    <div className="mt-4 space-y-3 border-t border-line pt-4">
      {editing && (
        <div className="space-y-2">
          <label htmlFor="objective-edit" className="text-xs font-medium text-fg-muted">
            New wording
          </label>
          <textarea
            id="objective-edit"
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={3}
            maxLength={4000}
            className="w-full resize-none rounded-xl border border-line bg-bg/60 p-3 text-sm text-fg outline-none focus:border-brand/50"
          />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {editing ? (
          <>
            <Button
              size="sm"
              disabled={busy || text.trim().length < 10}
              onClick={() => run.mutate("restart")}
            >
              <RotateCcw className="size-3.5" /> {busy ? "Starting…" : "Save and start over"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setEditing(false);
                setText(objective.text);
              }}
            >
              Cancel
            </Button>
          </>
        ) : (
          <>
            {actions.includes("retry") && (
              <Button size="sm" disabled={busy} onClick={() => run.mutate("retry")}>
                <RotateCcw className="size-3.5" /> Retry failed steps
              </Button>
            )}
            {actions.includes("restart") && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    confirmThen(
                      "Start this objective over? The current run is replaced by a fresh one.",
                      "restart",
                    )
                  }
                >
                  <RotateCcw className="size-3.5" /> Start over
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setEditing(true)}
                >
                  <Pencil className="size-3.5" /> Edit and start over
                </Button>
              </>
            )}
            {actions.includes("cancel") && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  confirmThen("Stop this objective? Steps still waiting won't run.", "cancel")
                }
              >
                <Square className="size-3.5" /> Stop
              </Button>
            )}
            {actions.includes("delete") && (
              <Button
                size="sm"
                variant="danger"
                disabled={busy}
                onClick={() =>
                  confirmThen(
                    "Delete this objective? It leaves your list; prospects it found stay in Prospects.",
                    "delete",
                  )
                }
              >
                <Trash2 className="size-3.5" /> Delete
              </Button>
            )}
          </>
        )}
      </div>
      {run.error && (
        <p className="text-sm text-danger">{errorMessage(run.error, "That didn't work.")}</p>
      )}
    </div>
  );
}
