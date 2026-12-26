"use client";

import { CheckIcon, CopyIcon } from "lucide-react";
import * as React from "react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

/** Copies a text and says so on the button itself. */
export function CopyButton({ text, done, children, ...props }: { text: string; done: string } & React.ComponentProps<typeof Button>) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success(done);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error("Copie impossible : sélectionnez le texte et copiez-le à la main.");
    }
  }

  return (
    <Button type="button" onClick={copy} {...props}>
      {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
      {copied ? "Copié" : children}
    </Button>
  );
}
