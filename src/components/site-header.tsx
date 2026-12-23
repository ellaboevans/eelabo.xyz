"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import Signature from "@/components/signature";
import CalendlyButton from "@/components/calendly-button";

const routes = [
  { label: "Blog", path: "/blog" },
  { label: "Projects", path: "/projects" },
  { label: "Lab", path: "/lab" },
  { label: "Playground", path: "/playground" },
  { label: "Contact", path: "/contact" },
];

const accraTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Accra",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function AccraClock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(id);
  }, []);

  const time = accraTime.format(now);
  return (
    <p className="m-0 font-mono text-[13px] text-(--muted)">
      Accra{" "}
      <time dateTime={time} suppressHydrationWarning>
        {time}
      </time>
    </p>
  );
}

export default function SiteHeader() {
  const pathname = usePathname();
  const isHome = pathname === "/";
  const Name = isHome ? "h1" : "p";

  const isActive = (path: string) => pathname === path || pathname.startsWith(`${path}/`);

  return (
    <header className="flex flex-col gap-5">
      <div className="flex justify-between items-start gap-4 flex-wrap">
        <div>
          <Name className="m-0 text-[15px] font-semibold tracking-[-0.01em] leading-[1.6] font-(family-name:--font-paragraph)">
            {/* The same signature on every page; elsewhere it links home. */}
            {isHome ? (
              <Signature replay className="w-[236px] max-w-full mb-1.5 text-(--foreground)" />
            ) : (
              <Link href="/" className="signature-link inline-flex max-w-full mb-1.5 text-(--foreground) no-underline">
                <Signature className="w-[236px] max-w-full" />
              </Link>
            )}
          </Name>
          <p className="m-0 text-(--muted)">Software engineer &amp; researcher, Ghana</p>
          <p
            className="mt-1.5 mb-0 font-(family-name:--font-ipa) text-[13px] text-(--muted)"
            title="How to say my name"
          >
            /ˈɛvənz ɛˈlaːbo/
          </p>
        </div>
        <AccraClock />
      </div>
      <nav aria-label="Main" className="hit-row flex gap-[18px] flex-wrap text-[14px]">
        {routes.map((route) => (
          <Link
            key={route.path}
            href={route.path}
            className="u hit"
            aria-current={isActive(route.path) ? "page" : undefined}
          >
            {route.label}
          </Link>
        ))}
        {/* Booking opens the Calendly popup rather than a page. */}
        <CalendlyButton className="u hit">Book</CalendlyButton>
      </nav>
    </header>
  );
}
