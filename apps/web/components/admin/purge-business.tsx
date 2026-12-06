"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Trash2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { errorMessage } from "@/lib/query";
import { Button } from "@/components/ui/button";

/**
 * Permanent deletion of an archived business. Super admins only; the slug must be typed to
 * confirm. The API refuses anything else, so this is a convenience, not the safeguard.
 */
export default function PurgeBusiness({
  business,
}: {
  business: { id: string; name: string; slug: string };
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const me = useQuery({
    queryKey: ["platform", "me"],
    queryFn: () => apiFetch<{ role?: string }>("/api/platform/me"),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  if (me.data?.role !== "super_admin")
    return (
      <p className="text-sm text-fg-muted">
        This business is archived. Only a super admin can delete it permanently.
      </p>
    );

  async function purge(event: FormEvent) {
    event.preventDefault();
    setDeleting(true);
    setError("");
    try {
      await apiFetch(`/api/platform/businesses/${business.id}`, {
        method: "DELETE",
        body: JSON.stringify({ confirmSlug: typed }),
      });
      queryClient.removeQueries({ queryKey: ["platform", "business", business.id] });
      await queryClient.invalidateQueries({ queryKey: ["platform", "overview"] });
      router.replace("/admin/businesses");
    } catch (err) {
      setError(errorMessage(err, "Unable to delete the business."));
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-fg-muted">
        This business is archived. You can delete it permanently: its customers, leads,
        conversations, automation, AI engine history and member access are removed for good. A
        record of the deletion is kept in the platform audit log.
      </p>
      {!open ? (
        <Button variant="danger" onClick={() => setOpen(true)}>
          <Trash2 className="size-4" /> Delete permanently
        </Button>
      ) : (
        <AnimatePresence>
          <motion.form
            onSubmit={purge}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-3 rounded-xl border border-danger/30 bg-danger/5 p-4"
          >
            <label className="block text-sm text-fg-soft">
              Type <span className="font-mono font-semibold text-danger">{business.slug}</span> to
              confirm. This cannot be undone.
              <input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoFocus
                autoComplete="off"
                spellCheck={false}
                className="mt-2 w-full rounded-xl border border-danger/30 bg-bg px-3 py-2.5 font-mono text-sm text-fg outline-none focus:ring-4 focus:ring-danger/15"
              />
            </label>
            {error && <p className="text-sm text-danger">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setOpen(false);
                  setTyped("");
                  setError("");
                }}
                disabled={deleting}
              >
                Cancel
              </Button>
              <Button type="submit" variant="danger" disabled={deleting || typed !== business.slug}>
                <Trash2 className="size-4" />
                {deleting ? "Deleting…" : `Delete ${business.name}`}
              </Button>
            </div>
          </motion.form>
        </AnimatePresence>
      )}
    </div>
  );
}
