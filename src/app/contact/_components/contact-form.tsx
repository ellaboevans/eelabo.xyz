"use client";

import { useRef, useState, type FormEvent } from "react";

type Status = "idle" | "sending" | "sent" | "mail-app" | "error";

/**
 * The contact form. With NEXT_PUBLIC_FORM_ENDPOINT set it posts there; without it, it
 * opens the visitor's email app with the message filled in.
 */
export default function ContactForm({ email }: { email: string }) {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const statusRef = useRef<HTMLDivElement>(null);
  const endpoint = process.env.NEXT_PUBLIC_FORM_ENDPOINT;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const name = String(data.get("name") ?? "").trim();

    if (!endpoint) {
      const subject = encodeURIComponent(`Message from ${name} via elabo.me`);
      const body = encodeURIComponent(`${data.get("message")}\n\n${name}\n${data.get("email")}`);
      window.location.href = `mailto:${email}?subject=${subject}&body=${body}`;
      setStatus("mail-app");
      return;
    }

    setStatus("sending");
    setError("");
    data.set("_subject", `Message from ${name} via elabo.me`);
    try {
      const res = await fetch(endpoint, { method: "POST", body: data, headers: { Accept: "application/json" } });
      if (res.ok) {
        form.reset();
        setStatus("sent");
      } else {
        const json = await res.json().catch(() => ({}));
        setError(json.error || "The message didn't go through.");
        setStatus("error");
      }
    } catch {
      setError("The message didn't go through: check your connection.");
      setStatus("error");
    }
    requestAnimationFrame(() => statusRef.current?.focus());
  }

  if (status === "sent" || status === "mail-app") {
    return (
      <div ref={statusRef} tabIndex={-1} role="status" className="contact-done">
        <p className="m-0 font-medium">{status === "sent" ? "Message sent. Thank you." : "Your email app should be open."}</p>
        <p className="m-0 text-(--muted)">
          {status === "sent"
            ? "I'll reply to the address you gave, usually within two working days."
            : "Your message is filled in there, ready to send. If nothing opened, email me at "}
          {status === "mail-app" && (
            <a className="u" href={`mailto:${email}`}>
              {email}
            </a>
          )}
          {status === "mail-app" && "."}
        </p>
        <button type="button" className="u self-start" onClick={() => setStatus("idle")}>
          Write another message
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="contact-form">
      <div className="contact-pair">
        <div className="contact-field">
          <label htmlFor="contact-name">Name</label>
          <input id="contact-name" name="name" type="text" required autoComplete="name" />
        </div>
        <div className="contact-field">
          <label htmlFor="contact-email">Email</label>
          <input id="contact-email" name="email" type="email" required autoComplete="email" />
        </div>
      </div>
      <div className="contact-field">
        <label htmlFor="contact-message">Message</label>
        <textarea id="contact-message" name="message" required rows={6} />
      </div>

      {status === "error" && (
        <div ref={statusRef} tabIndex={-1} role="alert" className="contact-error">
          {error} Try again, or email me at{" "}
          <a className="u" href={`mailto:${email}`}>
            {email}
          </a>
          .
        </div>
      )}

      <div className="contact-submit">
        <button type="submit" className="contact-button" disabled={status === "sending"}>
          {status === "sending" ? "Sending…" : "Send message"}
        </button>
        <p className="m-0 text-[13px] text-(--muted)">All fields are required.</p>
      </div>
    </form>
  );
}
