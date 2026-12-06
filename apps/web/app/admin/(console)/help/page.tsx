"use client";

import HelpCenter from "@/components/help/help-center";
import { ADMIN_GUIDE } from "@/lib/help/admin-guide";

export default function StaffHelpPage() {
  return <HelpCenter guide={ADMIN_GUIDE} eyebrow="Staff guide" />;
}
