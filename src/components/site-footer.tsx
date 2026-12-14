import CalendlyButton from "@/components/calendly-button";

export default function SiteFooter() {
  const year = new Date().getFullYear();
  return (
    <footer
      className="flex justify-between gap-4 flex-wrap text-[14px] text-(--muted) border-t border-(--hairline) pt-5"
      role="contentinfo"
    >
      <div className="flex gap-[18px] flex-wrap">
        <a className="u" href="https://github.com/ellaboevans" target="_blank" rel="noopener noreferrer">
          GitHub
        </a>
        <a className="u" href="https://twitter.com/dev_concept" target="_blank" rel="noopener noreferrer">
          X
        </a>
        <a className="u" href="https://linkedin.com/in/evanselabo" target="_blank" rel="noopener noreferrer">
          LinkedIn
        </a>
        <CalendlyButton className="u">Book a call</CalendlyButton>
        <a className="u" href="/feed.xml" target="_blank" rel="noopener noreferrer">
          RSS
        </a>
      </div>
      <span>© {year}</span>
    </footer>
  );
}
