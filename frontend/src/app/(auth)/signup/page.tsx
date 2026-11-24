"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthCard, FormError } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function SignupPage() {
  const { signup } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState({ email: "", username: "", password: "" });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setFields((f) => ({ ...f, [k]: "" }));
  };

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFields({});
    setLoading(true);
    try {
      await signup(form.email, form.username, form.password);
      router.push(`/verify?email=${encodeURIComponent(form.email)}`);
    } catch (err) {
      if (err instanceof ApiError && err.fields) setFields(err.fields);
      else setError(err instanceof ApiError ? err.detail : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard
      title="Start grinding"
      subtitle="One place for every problem you solve."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="text-primary hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <form className="space-y-4" onSubmit={onSubmit} noValidate>
        <Field label="Email" htmlFor="email" error={fields.email}>
          <Input id="email" type="email" autoComplete="email" required value={form.email} onChange={set("email")} invalid={!!fields.email} placeholder="you@example.com" />
        </Field>
        <Field label="Username" htmlFor="username" error={fields.username}>
          <Input id="username" autoComplete="username" required value={form.username} onChange={set("username")} invalid={!!fields.username} placeholder="dp_wizard" />
        </Field>
        <Field label="Password" htmlFor="password" error={fields.password}>
          <Input id="password" type="password" autoComplete="new-password" required value={form.password} onChange={set("password")} invalid={!!fields.password} />
          {!fields.password && <p className="text-xs text-muted-foreground">8+ characters, with a letter and a number.</p>}
        </Field>
        <FormError message={error} />
        <Button type="submit" className="w-full" loading={loading}>
          Create account
        </Button>
      </form>
    </AuthCard>
  );
}
