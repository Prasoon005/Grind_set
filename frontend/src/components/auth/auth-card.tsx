"use client";

import { motion } from "motion/react";
import { GlassCard } from "@/components/ui/glass-card";

export function AuthCard({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>
      <GlassCard strong className="relative overflow-hidden p-7 sm:p-9">
        <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-function via-keyword to-string" />
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{subtitle}</p>}
        <div className="mt-7">{children}</div>
      </GlassCard>
      {footer && <div className="mt-5 text-center text-sm text-muted-foreground">{footer}</div>}
    </motion.div>
  );
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <motion.p
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
      role="alert"
    >
      {message}
    </motion.p>
  );
}
