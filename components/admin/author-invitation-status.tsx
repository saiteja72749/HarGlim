"use client";

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { getAuthorInvitation, invitationLabels, type AuthorInvitation } from '@/lib/admin-authors';
import { useAuthStore } from '@/store/auth-store';

const backoff = [5_000, 10_000, 20_000, 40_000, 60_000];

export function AuthorInvitationStatus({ invitation }: { invitation: AuthorInvitation }) {
  const adminId = useAuthStore((state) => state.user?.role === 'admin' ? state.user._id : undefined);
  const [result, setResult] = useState<{ source: AuthorInvitation; next: AuthorInvitation }>();
  const [revision, setRevision] = useState(0);
  const status = result?.source === invitation ? result.next.status : invitation.status;

  useEffect(() => {
    if (!adminId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let attempt = 0;
    function schedule(current: AuthorInvitation['status']) {
      if ((current === 'queued' || current === 'accepted') && attempt < backoff.length) {
        timer = setTimeout(() => void refresh(), backoff[attempt++]);
      }
    }
    async function refresh() {
      try {
        const next = await getAuthorInvitation(invitation.id, controller.signal);
        if (controller.signal.aborted) return;
        if (next) setResult({ source: invitation, next });
        schedule(next?.status ?? invitation.status);
      } catch {
        if (!controller.signal.aborted) schedule(invitation.status);
      }
    }
    if (revision) void refresh();
    else schedule(invitation.status);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [adminId, invitation, revision]);

  return <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
    <p role="status">{invitationLabels[status]}</p>
    {(status === 'queued' || status === 'accepted' || status === 'unconfirmed') &&
      <Button type="button" size="sm" variant="outline" onClick={() => setRevision((value) => value + 1)}>Refresh invitation status</Button>}
  </div>;
}
