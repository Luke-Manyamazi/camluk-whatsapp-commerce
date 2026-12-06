"use client";

import HelpCenter from "@/components/help/help-center";
import { BUSINESS_GUIDE } from "@/lib/help/business-guide";

export default function BusinessHelpPage() {
  return <HelpCenter guide={BUSINESS_GUIDE} eyebrow="Help & guides" />;
}
