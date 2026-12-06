import { cn } from "@/lib/cn";
import { initials, tenantHue } from "./tenant";

export function TenantAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br font-display text-sm font-bold text-white shadow-sm",
        tenantHue(name),
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
