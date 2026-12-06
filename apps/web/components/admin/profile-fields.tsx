"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type BusinessProfile = {
  industry: string;
  description: string;
  city: string;
  country: string;
  phone: string;
  email: string;
  website: string;
  timezone: string;
  currency: string;
};

export const EMPTY_PROFILE: BusinessProfile = {
  industry: "",
  description: "",
  city: "",
  country: "Zimbabwe",
  phone: "",
  email: "",
  website: "",
  timezone: "Africa/Harare",
  currency: "USD",
};

/** Builds form values from an API business row (null fields become empty strings). */
export function profileFrom(source: Partial<Record<keyof BusinessProfile, string | null>>) {
  const profile = { ...EMPTY_PROFILE };
  for (const key of Object.keys(profile) as (keyof BusinessProfile)[]) {
    const value = source[key];
    profile[key] = value ?? (key === "timezone" || key === "currency" ? profile[key] : "");
  }
  return profile;
}

export const inputClass =
  "mt-2 w-full rounded-xl border border-line-strong bg-bg px-4 py-3 text-fg outline-none transition placeholder:text-fg-subtle focus:border-brand focus:ring-4 focus:ring-brand/15";

const INDUSTRIES = [
  "Retail",
  "Hardware & building supplies",
  "Agriculture",
  "Automotive",
  "Beauty & wellness",
  "Construction",
  "Education",
  "Financial services",
  "Food & beverage",
  "Healthcare",
  "Hospitality & tourism",
  "Logistics & transport",
  "Manufacturing",
  "Professional services",
  "Real estate",
  "Technology",
];

const TIMEZONES = [
  "Africa/Harare",
  "Africa/Johannesburg",
  "Africa/Lusaka",
  "Africa/Gaborone",
  "Africa/Maputo",
  "Africa/Nairobi",
  "Africa/Lagos",
  "Europe/London",
  "UTC",
];

const CURRENCIES = ["USD", "ZWG", "ZAR", "BWP", "ZMW", "MZN", "KES", "NGN", "GBP", "EUR"];

function Field({
  label,
  hint,
  className,
  children,
}: {
  label: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={cn("block text-sm font-medium text-fg-soft", className)}>
      {label}
      {hint && <span className="ml-1 font-normal text-fg-subtle">{hint}</span>}
      {children}
    </label>
  );
}

export default function ProfileFields({
  value,
  onChange,
}: {
  value: BusinessProfile;
  onChange: (next: BusinessProfile) => void;
}) {
  const set = (key: keyof BusinessProfile) => (next: string) => onChange({ ...value, [key]: next });
  const withCurrent = (options: string[], current: string) =>
    current && !options.includes(current) ? [current, ...options] : options;

  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field label="Industry">
        <input
          list="business-industries"
          value={value.industry}
          onChange={(e) => set("industry")(e.target.value)}
          maxLength={80}
          className={inputClass}
          placeholder="Hardware & building supplies"
        />
        <datalist id="business-industries">
          {INDUSTRIES.map((industry) => (
            <option key={industry} value={industry} />
          ))}
        </datalist>
      </Field>
      <Field label="Website" hint="(optional)">
        <input
          value={value.website}
          onChange={(e) => set("website")(e.target.value)}
          maxLength={255}
          inputMode="url"
          className={inputClass}
          placeholder="savanna.co.zw"
        />
      </Field>
      <Field
        label="What the business does"
        hint="— the AI uses this to find and pitch the right customers"
        className="sm:col-span-2"
      >
        <textarea
          value={value.description}
          onChange={(e) => set("description")(e.target.value)}
          maxLength={1000}
          rows={3}
          className={cn(inputClass, "resize-y")}
          placeholder="Sells cement, roofing and plumbing supplies to contractors and homeowners in Harare, with delivery across Mashonaland."
        />
        <span className="mt-1 block text-right text-xs font-normal text-fg-subtle">
          {value.description.length}/1000
        </span>
      </Field>
      <Field label="City">
        <input
          value={value.city}
          onChange={(e) => set("city")(e.target.value)}
          maxLength={80}
          className={inputClass}
          placeholder="Harare"
        />
      </Field>
      <Field label="Country">
        <input
          value={value.country}
          onChange={(e) => set("country")(e.target.value)}
          maxLength={80}
          className={inputClass}
          placeholder="Zimbabwe"
        />
      </Field>
      <Field label="Business phone">
        <input
          type="tel"
          value={value.phone}
          onChange={(e) => set("phone")(e.target.value)}
          maxLength={40}
          className={inputClass}
          placeholder="+263 77 123 4567"
        />
      </Field>
      <Field label="Business email">
        <input
          type="email"
          value={value.email}
          onChange={(e) => set("email")(e.target.value)}
          maxLength={254}
          className={inputClass}
          placeholder="sales@business.co.zw"
        />
      </Field>
      <Field label="Timezone">
        <select
          value={value.timezone}
          onChange={(e) => set("timezone")(e.target.value)}
          className={inputClass}
        >
          {withCurrent(TIMEZONES, value.timezone).map((zone) => (
            <option key={zone} value={zone}>
              {zone.replace("_", " ")}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Currency">
        <select
          value={value.currency}
          onChange={(e) => set("currency")(e.target.value)}
          className={inputClass}
        >
          {withCurrent(CURRENCIES, value.currency).map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}
