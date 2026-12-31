"use client";

import { useState } from "react";
import { trackContactSubmit } from "../lib/analytics";

export default function ContactForm() {
  const [values, setValues] = useState({
    name: "",
    email: "",
    subject: "",
    message: "",
    website: "",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const update = (event) => {
    setValues({ ...values, [event.target.name]: event.target.value });
    setError("");
    setStatus("");
  };

  const submit = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;

    const trimmedName = values.name.trim();
    const trimmedEmail = values.email.trim();
    const trimmedSubject = values.subject.trim();
    const trimmedMessage = values.message.trim();

    if (trimmedName.length < 2) {
      setError("Please enter your name (at least 2 characters).");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (trimmedSubject.length < 2) {
      setError("Please enter a subject (at least 2 characters).");
      return;
    }
    if (trimmedMessage.length < 10) {
      setError("Please enter a message of at least 10 characters.");
      return;
    }

    setIsSubmitting(true);
    setError("");
    setStatus("");

    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          subject: trimmedSubject,
          message: trimmedMessage,
          website: values.website,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.success || !data.messageId) {
        setError(data.message || "Could not send your message. Please try again.");
        return;
      }

      trackContactSubmit();
      setStatus(data.message || "Your message has been sent successfully.");
      setValues({ name: "", email: "", subject: "", message: "", website: "" });
    } catch {
      setError("Could not reach the server. Please check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      className="card fade-slide grid min-w-0 gap-4 p-6 sm:p-7"
      onSubmit={submit}
      aria-labelledby="contact-form-heading"
      noValidate
    >
      <div>
        <p className="eyebrow">Direct Message</p>
        <h2 id="contact-form-heading" className="text-xl font-black sm:text-2xl">
          Send us a message
        </h2>
        <p className="muted mt-1 text-sm">
          Complete the fields below and click Send Message to reach VidSplit support.
        </p>
      </div>

      {/* Honeypot field hidden from human visitors */}
      <input
        type="text"
        name="website"
        value={values.website}
        onChange={update}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="hidden"
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-2 text-sm font-bold" htmlFor="contact-name">
          <span>Name</span>
          <input
            id="contact-name"
            name="name"
            type="text"
            required
            autoComplete="name"
            placeholder="Your full name"
            disabled={isSubmitting}
            value={values.name}
            onChange={update}
          />
        </label>
        <label className="grid gap-2 text-sm font-bold" htmlFor="contact-email">
          <span>Email ID</span>
          <input
            id="contact-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@example.com"
            disabled={isSubmitting}
            value={values.email}
            onChange={update}
          />
        </label>
      </div>

      <label className="grid gap-2 text-sm font-bold" htmlFor="contact-subject">
        <span>Subject</span>
        <input
          id="contact-subject"
          name="subject"
          type="text"
          required
          placeholder="How can we help?"
          disabled={isSubmitting}
          value={values.subject}
          onChange={update}
        />
      </label>

      <label className="grid gap-2 text-sm font-bold" htmlFor="contact-message">
        <span>Message</span>
        <textarea
          id="contact-message"
          name="message"
          required
          minLength={10}
          placeholder="Write your message here (minimum 10 characters)..."
          disabled={isSubmitting}
          value={values.message}
          onChange={update}
        />
      </label>

      <button
        className="btn btn-primary w-full gap-2 sm:w-auto"
        type="submit"
        disabled={isSubmitting}
      >
        {isSubmitting && (
          <svg
            className="h-4 w-4 animate-spin"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <circle
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
              className="opacity-25"
            />
            <path
              fill="currentColor"
              d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
              className="opacity-90"
            />
          </svg>
        )}
        <span>{isSubmitting ? "Sending..." : "Send Message"}</span>
      </button>

      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      {status && (
        <p className="success-message" role="status">
          {status}
        </p>
      )}
    </form>
  );
}
