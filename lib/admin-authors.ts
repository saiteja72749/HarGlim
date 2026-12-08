import api from "@/lib/api";
import { isValidEmailAddress } from "@/lib/email";
import { accountActive, accountId, accountRole, adminUserRecord, verifyAdminAccount } from "@/lib/admin-account-api";

/** Internal placeholder address for an author without an email; no invitation can reach it. */
const isPlaceholderEmail = (email?: string) => /@harglim\.internal$/i.test(email || "");

export const invitationLabels = {
  queued: "Invitation queued",
  accepted: "Accepted by email provider",
  delivered: "Invitation delivered",
  failed: "Invitation delivery failed",
  unconfirmed: "Delivery not confirmed",
  superseded: "Invitation replaced",
  untracked: "Invitation status unavailable",
};
export type InvitationStatus = keyof typeof invitationLabels;
export type AuthorInvitation = { id: string; status: InvitationStatus };

export function readAuthorInvitation(saved: ReturnType<typeof adminUserRecord>): AuthorInvitation | null {
  const id = accountId(saved);
  if (!id || saved.invited !== true || isPlaceholderEmail(typeof saved.email === 'string' ? saved.email : undefined)) return null;
  const status = saved.emailDeliveryStatus;
  return { id, status: typeof status === 'string' && Object.hasOwn(invitationLabels, status)
    ? status as InvitationStatus : saved.emailSent === true ? 'accepted' : saved.emailSent === false ? 'failed' : 'unconfirmed' };
}

/** POST /admin/users without a password: the backend emails the author a set-password link. */
export async function createAuthorUser(user: { name: string; email: string }) {
  if (!isValidEmailAddress(user.email) || isPlaceholderEmail(user.email)) throw new Error("A real author email address is required.");
  const res = await api.post("/admin/users", { ...user, role: "author", isActive: true });
  const saved = adminUserRecord(res.data);
  const id = accountId(saved);
  if (!id) throw new Error("The backend did not return a confirmed author account ID. Check Users & Accounts before retrying.");
  const reused = saved.reused === true;
  const matches = accountRole(saved.role) === "author" && typeof saved.email === "string" &&
    saved.email.toLowerCase() === user.email.toLowerCase();
  if (reused && !matches) throw new Error("The returned author account did not match the supplied email.");
  if (!reused && (!matches || accountActive(saved) !== true)) {
    await verifyAdminAccount(id, { email: user.email, role: "author", isActive: true });
  }
  return { id, reused, invitation: readAuthorInvitation(saved) };
}

/** POST /admin/users/{id}/resend-invite. 409 once the author has already set a password. */
export async function resendAuthorInvite(userId: string) {
  const { data } = await api.post(`/admin/users/${encodeURIComponent(userId)}/resend-invite`);
  const saved = adminUserRecord(data);
  return readAuthorInvitation(saved);
}

export async function getAuthorInvitation(id: string, signal: AbortSignal) {
  const { data } = await api.get(`/admin/users/${encodeURIComponent(id)}`, { signal, cache: 'no-store' });
  const invitation = readAuthorInvitation(adminUserRecord(data));
  return invitation?.id === id ? invitation : null;
}
