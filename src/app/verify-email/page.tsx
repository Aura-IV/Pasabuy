"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";

export default function VerifyEmailPage() {
  const [token, setToken] = useState("");
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [verified, setVerified] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    function readLink() {
      const url = new URL(window.location.href);
      const verificationToken = new URLSearchParams(url.hash.slice(1)).get("token");
      if (url.hash || url.search) window.history.replaceState(null, "", url.pathname);
      queueMicrotask(() => {
        if (verificationToken) setToken(verificationToken);
        if (url.searchParams.get("sent") === "1") {
          setNotice(
            "If verification is needed, check your inbox. You can request another link below.",
          );
        }
      });
    }
    readLink();
    window.addEventListener("hashchange", readLink);
    return () => window.removeEventListener("hashchange", readLink);
  }, []);

  async function submit(action: "resend" | "verify") {
    setPending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/email/" + action, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "verify" ? { token } : { email }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.message || "Please try again.");
        return;
      }
      setNotice(data.message);
      if (action === "verify") {
        setToken("");
        setVerified(true);
      }
    } catch {
      setError("Unable to reach Pasabuy. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="mx-auto max-w-lg space-y-6 px-4 py-12">
      <h1 className="text-3xl font-bold">Verify your email</h1>
      <div role="status" aria-live="polite">
        {pending ? "Please wait…" : notice}
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {token && (
        <Button disabled={pending} onClick={() => void submit("verify")}>
          Verify email
        </Button>
      )}
      {!verified && (
        <form
          aria-label="Resend verification email"
          className="space-y-3"
          onSubmit={(event: FormEvent<HTMLFormElement>) => {
            event.preventDefault();
            void submit("resend");
          }}
        >
          <label htmlFor="verification-email" className="block font-medium">
            Email address
          </label>
          <input
            id="verification-email"
            type="email"
            required
            maxLength={254}
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="block w-full rounded-md border bg-background px-3 py-2"
          />
          <Button type="submit" disabled={pending}>
            Resend verification email
          </Button>
        </form>
      )}
      <Link href="/login" className="inline-block underline">
        Sign in
      </Link>
    </main>
  );
}
