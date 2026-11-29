"use client";

import { ArrowLeft, Lock, Mail } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AuthCard, FormError } from "@/components/auth/auth-card";
import { IconInput, PasswordInput } from "@/components/auth/fields";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { OtpInput } from "@/components/ui/otp-input";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";

function LoginForm() {
  const { login, loginTotp } = useAuth();
  const router = useRouter();
  const nextParam = useSearchParams().get("next");
  // Only allow internal paths (no open redirects).
  const next = nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/dashboard";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await login(email, password);
      if (res.kind === "totp") setChallenge(res.challengeToken);
      else if (res.kind === "unverified") router.push(`/verify?email=${encodeURIComponent(email)}`);
      else router.replace(next);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  async function onTotp(value = code) {
    if (!challenge || value.length !== 6) return;
    setError(null);
    setLoading(true);
    try {
      await loginTotp(challenge, value);
      router.replace(next);
    } catch (err) {
      setCode("");
      if (err instanceof ApiError && err.detail.startsWith("Login expired")) setChallenge(null);
      setError(err instanceof ApiError ? err.detail : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  if (challenge)
    return (
      <AuthCard title="Two-step check" subtitle="Enter the 6-digit code from your authenticator app.">
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            onTotp();
          }}
        >
          <OtpInput value={code} onChange={setCode} onComplete={onTotp} invalid={!!error} disabled={loading} />
          <FormError message={error} />
          <Button type="submit" className="w-full" loading={loading} disabled={code.length !== 6}>
            Verify
          </Button>
          <button
            type="button"
            onClick={() => {
              setChallenge(null);
              setError(null);
              setCode("");
            }}
            className="mx-auto flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" /> Back
          </button>
        </form>
      </AuthCard>
    );

  return (
    <AuthCard
      title="Welcome back 👋"
      subtitle="Log in to pick up your streak. Your revision queue is waiting."
      footer={
        <>
          New here?{" "}
          <Link href="/signup" className="text-primary hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <form className="space-y-4" onSubmit={onSubmit}>
        <Field label="Email" htmlFor="email">
          <IconInput icon={Mail} id="email" type="email" autoComplete="email" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </Field>
        <Field
          label="Password"
          htmlFor="password"
          hint={
            <Link href="/forgot-password" className="text-xs text-muted-foreground hover:text-foreground">
              Forgot?
            </Link>
          }
        >
          <PasswordInput icon={Lock} id="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <FormError message={error} />
        <Button type="submit" size="lg" className="w-full" loading={loading}>
          Log in
        </Button>
      </form>
    </AuthCard>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
