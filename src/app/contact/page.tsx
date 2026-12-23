import { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo/metadata";
import Back from "@/components/back";
import CalendlyButton from "@/components/calendly-button";
import ContactForm from "./_components/contact-form";
import OpenBookingFromLink from "./_components/open-booking";

export const metadata: Metadata = createPageMetadata({
  title: "Contact",
  description:
    "Get in touch with Evans Elabo about engineering work, research collaborations or a conversation. Send a message, email, or book a 30-minute call.",
  path: "/contact",
  keywords: ["Contact", "Get in Touch", "Book a call", "Collaborate", "Hire"],
});

const EMAIL = "ellaboevans@gmail.com";

const elsewhere = [
  { label: "Email", value: EMAIL, href: `mailto:${EMAIL}`, external: false },
  { label: "LinkedIn", value: "linkedin.com/in/evanselabo", href: "https://linkedin.com/in/evanselabo", external: true },
  { label: "GitHub", value: "github.com/ellaboevans", href: "https://github.com/ellaboevans", external: true },
  { label: "X", value: "@dev_concept", href: "https://x.com/dev_concept", external: true },
];

export default function ContactPage() {
  return (
    <div className="flex flex-col gap-14">
      <OpenBookingFromLink />
      <div className="flex flex-col gap-8">
        <div>
          <Back />
        </div>
        <div className="flex flex-col gap-3">
          <h1 className="m-0 text-4xl font-bold">Get in touch</h1>
          <p className="m-0 text-(--body)">
            For engineering work, research collaborations or just a good conversation. Book a call,
            send a message, or reach me wherever suits you. I usually reply within two working days.
          </p>
        </div>
      </div>

      <section className="flex flex-col gap-4" aria-labelledby="h-call">
        <h2 id="h-call" className="m-0 text-[15px] font-medium">
          Talk it through
        </h2>
        <div className="contact-call">
          <div>
            <p className="m-0 font-medium">A 30-minute call</p>
            <p className="m-0 text-(--muted)">By video, at a time that suits you.</p>
          </div>
          <CalendlyButton className="contact-button">Book a call</CalendlyButton>
        </div>
      </section>

      <section className="flex flex-col gap-4" aria-labelledby="h-message">
        <h2 id="h-message" className="m-0 text-[15px] font-medium">
          Send a message
        </h2>
        <ContactForm email={EMAIL} />
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="h-elsewhere">
        <h2 id="h-elsewhere" className="m-0 text-[15px] font-medium">
          Elsewhere
        </h2>
        <ul className="contact-links">
          {elsewhere.map((item) => (
            <li key={item.label}>
              <span className="contact-label">{item.label}</span>
              <a
                className="u"
                href={item.href}
                {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              >
                {item.value}
                {item.external && <span className="sr-only"> (opens in a new tab)</span>}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
