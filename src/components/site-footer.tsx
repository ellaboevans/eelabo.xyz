import AskAi from "@/components/ask-ai";
import CalendlyButton from "@/components/calendly-button";
import PartingWords from "@/components/parting-words";
import { askAiPrompt } from "@/lib/llms";

export default function SiteFooter() {
  const year = new Date().getFullYear();
  return (
    <footer
      className="flex flex-col gap-4 text-[14px] text-(--muted) border-t border-(--hairline) pt-5"
      role="contentinfo"
    >
      <div className="flex justify-between gap-4 flex-wrap">
        <div className="hit-row flex gap-[18px] flex-wrap">
          <a className="u hit" href="https://github.com/ellaboevans" target="_blank" rel="noopener noreferrer">
            GitHub
          </a>
          <a className="u hit" href="https://twitter.com/dev_concept" target="_blank" rel="noopener noreferrer">
            X
          </a>
          <a className="u hit" href="https://linkedin.com/in/evanselabo" target="_blank" rel="noopener noreferrer">
            LinkedIn
          </a>
          <CalendlyButton className="u hit">Book a call</CalendlyButton>
          <a className="u hit" href="/feed.xml" target="_blank" rel="noopener noreferrer">
            RSS
          </a>
        </div>
        <span>© {year}</span>
      </div>
      <div className="flex justify-between items-center gap-x-4 gap-y-2 flex-wrap text-[13px]">
        <AskAi prompt={askAiPrompt()} />
        <p className="m-0 flex gap-3 font-mono">
          <span className="sr-only">For AI agents:</span>
          <a className="u hit" href="/llms.txt">
            llms.txt
          </a>
          <a className="u hit" href="/llms-full.txt">
            llms-full.txt
          </a>
        </p>
      </div>
      <PartingWords />
    </footer>
  );
}
