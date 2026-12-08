import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { createAuthorUser, readAuthorInvitation, resendAuthorInvite } from "./admin-authors";

vi.mock("@/lib/api", () => ({ default: { post: vi.fn(), get: vi.fn() } }));

const id = "a".repeat(24);
const author = { _id: id, name: "Fixture author", email: "author@example.invalid", role: "author", isActive: true };

describe("author invitation contract", () => {
  beforeEach(() => vi.resetAllMocks());

  it.each(["queued", "accepted", "delivered", "failed", "unconfirmed", "superseded", "untracked"])("uses %s from the backend", (status) => {
    expect(readAuthorInvitation({ ...author, invited: true, emailDeliveryStatus: status, emailSent: false })).toEqual({ id, status });
  });

  it("treats a legacy successful send as accepted", () => {
    expect(readAuthorInvitation({ ...author, invited: true, emailSent: true })).toEqual({ id, status: "accepted" });
  });

  it("returns the account immediately while delivery is queued", async () => {
    vi.mocked(api.post).mockResolvedValue({ status: 201, data: { data: { ...author, invited: true, emailDeliveryStatus: "queued" } } });
    await expect(createAuthorUser(author)).resolves.toEqual({ id, reused: false, invitation: { id, status: "queued" } });
    expect(api.get).not.toHaveBeenCalled();
  });

  it("handles reuse and resends through the existing account only", async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ status: 200, data: { data: { ...author, reused: true } } });
    await expect(createAuthorUser(author)).resolves.toEqual({ id, reused: true, invitation: null });
    expect(api.get).not.toHaveBeenCalled();
    vi.mocked(api.post).mockRejectedValueOnce({ response: { status: 409 } });
    await expect(resendAuthorInvite(id)).rejects.toMatchObject({ response: { status: 409 } });
    expect(api.post).toHaveBeenLastCalledWith(`/admin/users/${id}/resend-invite`);
  });
});
