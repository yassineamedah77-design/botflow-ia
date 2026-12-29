"use client";

import { RepeatIcon } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";

import { followUpNowAction } from "@/app/(app)/automations/actions";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** "Relancer": one follow-up email now, or the reason it cannot leave. */
export function FollowUpButton({ leadId, obstacle }: { leadId: string; obstacle: string | null }) {
  const [pending, startTransition] = useTransition();
  const button = (
    <Button
      variant="outline"
      size="sm"
      className="w-full"
      disabled={obstacle !== null || pending}
      onClick={() =>
        startTransition(async () => {
          const result = await followUpNowAction(leadId);
          if (result.status === "success") toast.success(result.message);
          if (result.status === "error") toast.error(result.message);
        })
      }
    >
      <RepeatIcon aria-hidden />
      Relancer
    </Button>
  );
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={obstacle ? 0 : undefined} className="rounded-lg">
          {button}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{obstacle ?? "Envoie un email de relance à cette personne, au nom de votre établissement."}</TooltipContent>
    </Tooltip>
  );
}
