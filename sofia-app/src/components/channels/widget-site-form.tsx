"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";

import { FormField } from "@/components/forms/form-field";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { fieldError, idleState, submittedValue, type ActionState } from "@/lib/forms/action-state";

/** Step 1: the address of the website, pasted as it is in the browser. */
export function WidgetSiteForm({
  action,
  domains,
  canEdit,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  domains: string[];
  canEdit: boolean;
}) {
  const [state, formAction] = useActionState(action, idleState);

  useEffect(() => {
    if (state.status === "success") toast.success(state.message ?? "Enregistré.");
    if (state.status === "error") toast.error(state.message);
  }, [state]);

  return (
    <form action={formAction}>
      <FormField
        id="allowedDomains"
        label="Adresse de votre site"
        error={fieldError(state, "allowedDomains")}
        hint="La bulle ne s'affichera que sur ce site. Vous en avez plusieurs ? Séparez-les par une virgule."
      >
        {(props) => (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              {...props}
              name="allowedDomains"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="institut-eclat.fr"
              defaultValue={submittedValue(state, "allowedDomains", domains.join(", "))}
              disabled={!canEdit}
            />
            {canEdit ? (
              <SubmitButton pendingLabel="Enregistrement…" variant={domains.length > 0 ? "outline" : "default"} className="shrink-0">
                Enregistrer l&apos;adresse
              </SubmitButton>
            ) : null}
          </div>
        )}
      </FormField>
    </form>
  );
}
