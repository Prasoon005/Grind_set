"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { toast } from "sonner";
import { AuthCard, FormError } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { OtpInput } from "@/components/ui/otp-input";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";

function VerifyForm() {
  const params = useSearchParams();
  const email = params.get("email") ?? "";
  const { verifyEmail, resendOtp } = useAuth();
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(60);
  const [emailMode, setEmailMode] = useState<string | null>(null);

  useEffect(() => {
    api<{ email: string }>("/health", { auth: false })
      .then((h) => setEmailMode(h.email))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function submit(value = code) {
    if (value.length !== 6) return;
    setError(null);
    setLoading(true);
    try {
      await verifyEmail(email, value);
      toast.success("Email verified. Let's grind.");
      router.replace("/dashboard");
    } catch (err) {
      setCode("");
      setError(err instanceof ApiError ? err.detail : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  async function resend() {
    try {
      await resendOtp(email);
      toast.success("New code sent");
      setCooldown(60);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.detail : "Couldn't resend");
    }
  }

  if (!email)
    return (
      <AuthCard title="Verify your email" subtitle="We couldn't tell which email to verify.">
        <Button asChild className="w-full">
          <Link href="/signup">Back to sign up</Link>
        </Button>
      </AuthCard>
    );

  return (
    <AuthCard
      title="Check your inbox"
      subtitle={
        <>
          We sent a 6-digit code to <span className="font-medium text-foreground">{email}</span>. Check spam if it&apos;s not there in a minute.
        </>
      }
      footer={
        <>
          Wrong email?{" "}
          <Link href="/signup" className="text-primary hover:underline">
            Start over
          </Link>
        </>
      }
    >
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {emailMode === "console" && (
          <p className="rounded-xl border border-number/30 bg-number/10 px-3.5 py-2.5 text-sm">
            <span className="font-mono text-number">dev mode:</span> email isn&apos;t set up yet, so the code is printed in the
            API terminal. Add SMTP settings to <code className="font-mono">backend/.env</code> to send real emails.
          </p>
        )}
        <OtpInput value={code} onChange={setCode} onComplete={submit} invalid={!!error} disabled={loading} />
        <FormError message={error} />
        <Button type="submit" className="w-full" loading={loading} disabled={code.length !== 6}>
          Verify email
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          Didn&apos;t get it?{" "}
          {cooldown > 0 ? (
            <span className="font-mono">resend in {cooldown}s</span>
          ) : (
            <button type="button" onClick={resend} className="text-primary hover:underline">
              Resend code
            </button>
          )}
        </p>
      </form>
    </AuthCard>
  );
}

export default function VerifyPage() {
  return (
    <Suspense>
      <VerifyForm />
    </Suspense>
  );
}
