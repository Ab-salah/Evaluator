"use client";

import { useState, useTransition } from "react";
import { btn, Icon, Notice, Spinner } from "@/components/ui";
import { deleteSurvey } from "../actions";

export function DeleteSurvey({ id, shop }: { id: string; shop: string }) {
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={busy}
        className={btn.danger}
        onClick={() => {
          if (!confirm(`Delete the survey answers for ${shop}? This can't be undone.`)) return;
          setError(null);
          start(async () => {
            const result = await deleteSurvey(id);
            if (result?.error) setError(result.error);
          });
        }}
      >
        {busy ? <Spinner /> : <Icon name="trash" className="h-4 w-4" />} Delete answers
      </button>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}
