"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { errorMessage } from "@/lib/query";

type Service = {
  id: string;
  name: string;
  category: string;
  description: string;
  active: boolean;
};

type ServiceResponse = {
  service: Service;
};

export default function ServiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);

  const router = useRouter();
  const queryClient = useQueryClient();
  const queryKey = ["services", "detail", id];
  const query = useQuery({
    queryKey,
    queryFn: async () => (await apiFetch<ServiceResponse>(`/api/services/${id}`)).service,
  });
  const service = query.data ?? null;
  const loading = query.isPending;
  const error = query.error ? errorMessage(query.error, "Unable to load service.") : "";
  const loadService = () => void query.refetch();

  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [active, setActive] = useState(true);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [formError, setFormError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  // Reset the form whenever a new copy of the service arrives (initial load, refetch or save).
  // Adjusting state during render is React's recommended alternative to a syncing effect.
  const [formSource, setFormSource] = useState<Service | null>(null);
  if (service && service !== formSource) {
    setFormSource(service);
    setName(service.name);
    setCategory(service.category);
    setDescription(service.description ?? "");
    setActive(service.active);
  }

  async function handleUpdate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!name.trim() || !category.trim()) {
      setFormError("Name and category are required.");

      return;
    }

    try {
      setSaving(true);
      setFormError("");
      setSuccessMessage("");

      const data = await apiFetch<ServiceResponse>(`/api/services/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: name.trim(),
          category: category.trim(),
          description: description.trim(),
          active,
        }),
      });

      queryClient.setQueryData(queryKey, data.service);

      setSuccessMessage("Service updated successfully.");
    } catch (error) {
      console.error(error);

      setFormError(error instanceof Error ? error.message : "Failed to update service.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    const confirmed = window.confirm(`Are you sure you want to delete "${service?.name}"?`);

    if (!confirmed) {
      return;
    }

    try {
      setDeleting(true);
      setFormError("");

      await apiFetch(`/api/services/${id}`, {
        method: "DELETE",
      });

      await queryClient.invalidateQueries({ queryKey: ["services"] });
      router.push("/services");
    } catch (error) {
      console.error(error);

      setFormError(error instanceof Error ? error.message : "Failed to delete service.");

      setDeleting(false);
    }
  }

  return (
    <div>
      <div>
        <section className="flex-1">
          <header className="px-4 pt-6 md:px-8 md:pt-8">
            <div className="flex items-center justify-between gap-4">
              <div>
                <Link href="/services" className="text-sm text-fg-muted transition hover:text-fg">
                  ← Back to Services
                </Link>

                <h1 className="mt-2 text-2xl font-bold">
                  {loading ? "Service" : service?.name || "Service"}
                </h1>

                <p className="mt-1 text-sm text-fg-muted">View and manage this service.</p>
              </div>
            </div>
          </header>

          <div className="p-4 md:p-8">
            {loading ? (
              <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-10 text-center">
                <p className="text-sm text-fg-muted">Loading service...</p>
              </div>
            ) : error ? (
              <div className="rounded-xl border border-danger/20 bg-danger/10 p-6">
                <p className="text-sm text-danger">{error}</p>

                <button
                  type="button"
                  onClick={loadService}
                  className="mt-4 rounded-lg border border-danger/30 px-4 py-2 text-sm font-medium text-danger transition hover:bg-danger/10"
                >
                  Try Again
                </button>
              </div>
            ) : !service ? (
              <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-10 text-center">
                <p className="text-sm text-fg-muted">Service not found.</p>
              </div>
            ) : (
              <div className="max-w-3xl">
                <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-6 md:p-8">
                  <div className="mb-8 flex items-start justify-between gap-4">
                    <div>
                      <h2 className="text-lg font-semibold">Service Details</h2>

                      <p className="mt-1 text-sm text-fg-muted">
                        Update the service information below.
                      </p>
                    </div>

                    {active ? (
                      <span className="rounded-full border border-success/20 bg-success/10 px-3 py-1 text-xs font-medium text-success">
                        Active
                      </span>
                    ) : (
                      <span className="rounded-full border border-line-strong bg-surface-2 px-3 py-1 text-xs font-medium text-fg-muted">
                        Inactive
                      </span>
                    )}
                  </div>

                  {formError && (
                    <div className="mb-5 rounded-lg border border-danger/20 bg-danger/10 p-4 text-sm text-danger">
                      {formError}
                    </div>
                  )}

                  {successMessage && (
                    <div className="mb-5 rounded-lg border border-success/20 bg-success/10 p-4 text-sm text-success">
                      {successMessage}
                    </div>
                  )}

                  <form onSubmit={handleUpdate} className="space-y-6">
                    <div>
                      <label
                        htmlFor="service-name"
                        className="mb-2 block text-sm font-medium text-fg-soft"
                      >
                        Service Name
                      </label>

                      <input
                        id="service-name"
                        type="text"
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        className="w-full rounded-xl border border-line-strong bg-surface px-4 py-3 text-sm text-fg outline-none transition focus:border-brand"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="service-category"
                        className="mb-2 block text-sm font-medium text-fg-soft"
                      >
                        Category
                      </label>

                      <input
                        id="service-category"
                        type="text"
                        value={category}
                        onChange={(event) => setCategory(event.target.value)}
                        className="w-full rounded-xl border border-line-strong bg-surface px-4 py-3 text-sm text-fg outline-none transition focus:border-brand"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="service-description"
                        className="mb-2 block text-sm font-medium text-fg-soft"
                      >
                        Description
                      </label>

                      <textarea
                        id="service-description"
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                        rows={5}
                        className="w-full resize-none rounded-xl border border-line-strong bg-surface px-4 py-3 text-sm text-fg outline-none transition focus:border-brand"
                      />
                    </div>

                    <div className="rounded-lg border border-line bg-bg p-4">
                      <label className="flex cursor-pointer items-center gap-3">
                        <input
                          type="checkbox"
                          checked={active}
                          onChange={(event) => setActive(event.target.checked)}
                          className="h-4 w-4 rounded border-line-strong bg-bg"
                        />

                        <div>
                          <p className="text-sm font-medium text-fg">Active service</p>

                          <p className="text-xs text-fg-subtle">
                            Active services can be used by automation and sales workflows.
                          </p>
                        </div>
                      </label>
                    </div>

                    <div className="flex flex-col-reverse gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
                      <button
                        type="button"
                        onClick={handleDelete}
                        disabled={deleting || saving}
                        className="rounded-lg border border-danger/30 px-4 py-2.5 text-sm font-medium text-danger transition hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {deleting ? "Deleting..." : "Delete Service"}
                      </button>

                      <div className="flex gap-3">
                        <Link
                          href="/services"
                          className="rounded-lg border border-line-strong px-4 py-2.5 text-sm font-medium text-fg-soft transition hover:bg-surface-2"
                        >
                          Cancel
                        </Link>

                        <button
                          type="submit"
                          disabled={saving || deleting}
                          className="rounded-lg bg-brand px-5 py-2.5 text-sm font-medium text-brand-fg transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {saving ? "Saving..." : "Save Changes"}
                        </button>
                      </div>
                    </div>
                  </form>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
