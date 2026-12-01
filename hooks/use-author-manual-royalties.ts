"use client";

import { useCallback, useEffect, useState } from "react";
import { authorPanelProblem } from "@/lib/author-panel";
import { onLiveChange } from "@/lib/live-sync";
import { listMyManualRoyalties, type ManualRoyaltyStatement } from "@/lib/manual-royalties";
import { useAuthStore } from "@/store/auth-store";

export function useAuthorManualRoyalties() {
  const authorId = useAuthStore((state) => state.user?._id ?? state.user?.id);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{
    authorId: string;
    revision: number;
    statements?: ManualRoyaltyStatement[];
    problem?: string | null;
  }>();
  const refresh = useCallback(() => setRevision((previous) => previous + 1), []);

  useEffect(() => onLiveChange("royalty-statements", refresh), [refresh]);

  useEffect(() => {
    if (!authorId) return;
    const controller = new AbortController();
    listMyManualRoyalties(authorId, controller.signal).then((statements) => {
      if (!controller.signal.aborted) setResult({ authorId, revision, statements });
    }).catch((reason) => {
      if (!controller.signal.aborted) {
        const problem = authorPanelProblem([{ label: "publisher royalty statements", result: { status: "rejected", reason } }]);
        setResult({ authorId, revision, problem });
      }
    });
    return () => controller.abort();
  }, [authorId, revision]);

  const current = result?.authorId === authorId && result?.revision === revision ? result : undefined;
  return { statements: current?.statements, problem: current?.problem, loading: !current, refresh };
}
