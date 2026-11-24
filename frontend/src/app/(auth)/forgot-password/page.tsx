"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { AuthCard, FormError } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { OtpInput } from "@/components/ui/otp-input";
import { api, ApiError } from "@/lib/api";
import type { Message } from "@/lib/types";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "reset">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function requestCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api<Message>("/auth/forgot-password", { method: "POST", body: { email }, auth: false });
      setStep("reset");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  async function reset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api<Message>("/auth/reset-password", {
        method: "POST",
        body: { email, code, new_password: password },
        auth: false,
      });
      toast.success("Password updated. Log in with your new password.");
      router.replace("/login");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  const footer = (
    <Link href="/login" className="text-primary hover:underline">
      Back to log in
    </Link>
  );

  if (step === "email")
    return (
      <AuthCard title="Reset password" subtitle="We'll email you a 6-digit code." footer={footer}>
        <form className="space-y-4" onSubmit={requestCode}>
          <Field label="Email" htmlFor="email">
            <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          </Field>
          <FormError message={error} />
          <Button type="submit" className="w-full" loading={loading}>
            Send code
          </Button>
        </form>
      </AuthCard>
    );

  return (
    <AuthCard
      title="Set a new password"
      subtitle={
        <>
          If <span className="font-medium text-foreground">{email}</span> is registered, a code is on its way.
        </>
      }
      footer={footer}
    >
      <form className="space-y-5" onSubmit={reset}>
        <OtpInput value={code} onChange={setCode} invalid={!!error && code.length === 0} />
        <Field label="New password" htmlFor="password">
          <Input id="password" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          <p className="text-xs text-muted-foreground">8+ characters, with a letter and a number.</p>
        </Field>
        <FormError message={error} />
        <Button type="submit" className="w-full" loading={loading} disabled={code.length !== 6 || !password}>
          Update password
        </Button>
      </form>
    </AuthCard>
  );
}
