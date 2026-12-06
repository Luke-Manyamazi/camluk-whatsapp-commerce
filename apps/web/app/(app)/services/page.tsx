"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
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

type ServicesResponse = {
  services: Service[];
};

type ServiceResponse = {
  service: Service;
};

function formatCategory(category: string) {
  return category.replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function ServicesPage() {
  const queryClient = useQueryClient();
  const queryKey = ["services", "list"];
  const query = useQuery({
    queryKey,
    queryFn: async () => (await apiFetch<ServicesResponse>("/api/services")).services ?? [],
  });
  const services = query.data ?? [];
  const loading = query.isPending;
  const error = query.error
    ? errorMessage(query.error, "Unable to load services. Please try again.")
    : "";
  const loadServices = () => query.refetch();
  const setServices = (update: (items: Service[]) => Service[]) =>
    queryClient.setQueryData<Service[]>(queryKey, (items) => update(items ?? []));

  const [showAddForm, setShowAddForm] = useState(false);

  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [formError, setFormError] = useState("");
  const [actionError, setActionError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");

  async function handleAddService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!name.trim() || !category.trim()) {
      setFormError("Name and category are required.");

      return;
    }

    try {
      setSaving(true);
      setFormError("");
      setActionError("");
      setSuccessMessage("");

      const data = await apiFetch<ServiceResponse>("/api/services", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          category: category.trim(),
          description: description.trim(),
          active: true,
        }),
      });

      setName("");
      setCategory("");
      setDescription("");
      setShowAddForm(false);

      setSuccessMessage(`"${data.service.name}" was created successfully.`);

      await loadServices();
    } catch (error) {
      console.error(error);

      setFormError(error instanceof Error ? error.message : "Failed to create service.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteService(service: Service) {
    const confirmed = window.confirm(`Are you sure you want to delete "${service.name}"?`);

    if (!confirmed) {
      return;
    }

    try {
      setDeletingId(service.id);
      setActionError("");
      setSuccessMessage("");

      await apiFetch(`/api/services/${service.id}`, {
        method: "DELETE",
      });

      setServices((current) => current.filter((item) => item.id !== service.id));

      setSuccessMessage(`"${service.name}" was deleted successfully.`);
    } catch (error) {
      console.error(error);

      setActionError(error instanceof Error ? error.message : "Failed to delete service.");
    } finally {
      setDeletingId(null);
    }
  }

  const activeServices = services.filter((service) => service.active).length;

  const inactiveServices = services.filter((service) => !service.active).length;

  return (
    <div>
      <div>
        <section className="flex-1">
          <header className="px-4 pt-6 md:px-8 md:pt-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h1 className="text-2xl font-bold text-fg md:text-[28px]">Services</h1>

                <p className="mt-1 text-sm text-fg-muted">
                  Manage the services offered by your business.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowAddForm((current) => !current);
                  setFormError("");
                  setActionError("");
                }}
                className="rounded-lg bg-brand px-4 py-2.5 text-sm font-medium text-brand-fg transition hover:bg-brand-hover"
              >
                {showAddForm ? "Cancel" : "+ Add Service"}
              </button>
            </div>
          </header>

          <div className="p-4 md:p-8">
            {actionError && (
              <div className="mb-5 flex items-center justify-between gap-4 rounded-lg border border-danger/20 bg-danger/10 p-4 text-sm text-danger">
                <span>{actionError}</span>

                <button
                  type="button"
                  onClick={() => setActionError("")}
                  className="text-danger transition hover:text-fg"
                  aria-label="Dismiss error"
                >
                  ×
                </button>
              </div>
            )}

            {successMessage && (
              <div className="mb-5 flex items-center justify-between gap-4 rounded-lg border border-success/20 bg-success/10 p-4 text-sm text-success">
                <span>{successMessage}</span>

                <button
                  type="button"
                  onClick={() => setSuccessMessage("")}
                  className="text-success transition hover:text-fg"
                  aria-label="Dismiss success message"
                >
                  ×
                </button>
              </div>
            )}

            {showAddForm && (
              <div className="mb-8 rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-6">
                <div className="mb-6">
                  <h2 className="text-lg font-semibold">Add Service</h2>

                  <p className="mt-1 text-sm text-fg-muted">
                    Add a service to your business catalogue.
                  </p>
                </div>

                {formError && (
                  <div className="mb-5 rounded-lg border border-danger/20 bg-danger/10 p-4 text-sm text-danger">
                    {formError}
                  </div>
                )}

                <form onSubmit={handleAddService} className="space-y-5">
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
                      placeholder="e.g. IT Support"
                      disabled={saving}
                      className="w-full rounded-xl border border-line-strong bg-surface px-4 py-3 text-sm text-fg outline-none transition placeholder:text-fg-subtle focus:border-brand disabled:cursor-not-allowed disabled:opacity-50"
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
                      placeholder="e.g. it-support"
                      disabled={saving}
                      className="w-full rounded-xl border border-line-strong bg-surface px-4 py-3 text-sm text-fg outline-none transition placeholder:text-fg-subtle focus:border-brand disabled:cursor-not-allowed disabled:opacity-50"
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
                      placeholder="Describe what this service provides..."
                      rows={4}
                      disabled={saving}
                      className="w-full resize-none rounded-xl border border-line-strong bg-surface px-4 py-3 text-sm text-fg outline-none transition placeholder:text-fg-subtle focus:border-brand disabled:cursor-not-allowed disabled:opacity-50"
                    />
                  </div>

                  <div className="flex justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddForm(false);
                        setFormError("");
                      }}
                      disabled={saving}
                      className="rounded-lg border border-line-strong px-4 py-2.5 text-sm font-medium text-fg-soft transition hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Cancel
                    </button>

                    <button
                      type="submit"
                      disabled={saving}
                      className="rounded-lg bg-brand px-5 py-2.5 text-sm font-medium text-brand-fg transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {saving ? "Saving..." : "Create Service"}
                    </button>
                  </div>
                </form>
              </div>
            )}

            <div className="mb-8">
              <h2 className="text-lg font-semibold">Service catalogue</h2>

              <p className="mt-1 text-sm text-fg-muted">
                These services can be used by your WhatsApp automation and sales workflows.
              </p>
            </div>

            <div className="mb-8 grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-5">
                <p className="text-sm text-fg-muted">Total Services</p>

                <p className="mt-3 text-3xl font-bold">{services.length}</p>
              </div>

              <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-5">
                <p className="text-sm text-fg-muted">Active</p>

                <p className="mt-3 text-3xl font-bold text-success">{activeServices}</p>
              </div>

              <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-5">
                <p className="text-sm text-fg-muted">Inactive</p>

                <p className="mt-3 text-3xl font-bold text-fg-subtle">{inactiveServices}</p>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
              {loading ? (
                <div className="p-8 text-center text-sm text-fg-muted">Loading services...</div>
              ) : error ? (
                <div className="p-8 text-center">
                  <p className="text-sm text-danger">{error}</p>

                  <button
                    type="button"
                    onClick={loadServices}
                    className="mt-4 rounded-lg border border-line-strong px-4 py-2 text-sm font-medium text-fg transition hover:bg-surface-2"
                  >
                    Try Again
                  </button>
                </div>
              ) : services.length === 0 ? (
                <div className="p-8 text-center">
                  <p className="text-sm text-fg-muted">No services found.</p>

                  <button
                    type="button"
                    onClick={() => setShowAddForm(true)}
                    className="mt-4 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-brand-fg transition hover:bg-brand-hover"
                  >
                    Add your first service
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="border-b border-line bg-bg/50">
                      <tr>
                        <th className="px-6 py-4 text-xs font-medium uppercase tracking-wide text-fg-muted">
                          Service
                        </th>

                        <th className="px-6 py-4 text-xs font-medium uppercase tracking-wide text-fg-muted">
                          Category
                        </th>

                        <th className="px-6 py-4 text-xs font-medium uppercase tracking-wide text-fg-muted">
                          Description
                        </th>

                        <th className="px-6 py-4 text-xs font-medium uppercase tracking-wide text-fg-muted">
                          Status
                        </th>

                        <th className="px-6 py-4 text-xs font-medium uppercase tracking-wide text-fg-muted">
                          Actions
                        </th>
                      </tr>
                    </thead>

                    <tbody>
                      {services.map((service) => (
                        <tr
                          key={service.id}
                          className="border-b border-line last:border-0 hover:bg-surface-2/30"
                        >
                          <td className="px-6 py-4">
                            <p className="font-medium text-fg">{service.name}</p>
                          </td>

                          <td className="px-6 py-4">
                            <span className="rounded-full border border-info/20 bg-info/10 px-3 py-1 text-xs font-medium text-info">
                              {formatCategory(service.category)}
                            </span>
                          </td>

                          <td className="max-w-md px-6 py-4">
                            <p className="text-sm text-fg-muted">
                              {service.description || "No description"}
                            </p>
                          </td>

                          <td className="px-6 py-4">
                            {service.active ? (
                              <span className="rounded-full border border-success/20 bg-success/10 px-3 py-1 text-xs font-medium text-success">
                                Active
                              </span>
                            ) : (
                              <span className="rounded-full border border-line-strong bg-surface-2 px-3 py-1 text-xs font-medium text-fg-muted">
                                Inactive
                              </span>
                            )}
                          </td>

                          <td className="px-6 py-4">
                            <div className="flex items-center gap-2">
                              <Link
                                href={`/services/${service.id}`}
                                className="inline-flex rounded-lg border border-line-strong px-3 py-2 text-xs font-medium text-fg transition hover:bg-surface-2"
                              >
                                Edit
                              </Link>

                              <button
                                type="button"
                                onClick={() => handleDeleteService(service)}
                                disabled={deletingId === service.id}
                                className="inline-flex rounded-lg border border-danger/30 px-3 py-2 text-xs font-medium text-danger transition hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {deletingId === service.id ? "Deleting..." : "Delete"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
