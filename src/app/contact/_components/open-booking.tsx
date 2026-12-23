"use client";

import { useEffect } from "react";
import { openCalendly } from "@/lib/utils/calendly";

/** Old /book links redirect to /contact?book=1: open the Calendly popup, then tidy the address. */
export default function OpenBookingFromLink() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("book") !== "1") return;
    params.delete("book");
    const rest = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${rest ? `?${rest}` : ""}`);
    openCalendly();
  }, []);
  return null;
}
