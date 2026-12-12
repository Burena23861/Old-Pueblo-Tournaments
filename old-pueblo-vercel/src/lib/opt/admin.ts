// Admin tools: only the site owner's account can see every account, approve or
// remove its access to the shared desk, delete one, or set a new password for one. Every action re-checks the caller's email on the
// server, so hiding the button in the UI is not what keeps others out.

import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql, type Sql } from "@/lib/db";

import { ADMIN_EMAIL } from "./admin-email";

export type AdminAccount = {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  lastActiveAt: string | null;
  signedInDevices: number;
  /** Whether this account may use the shared desk. The admin always may. */
  approved: boolean;
  hasPassword: boolean;
  isYou: boolean;
};

async function emailOf(sql: Sql, userId: string) {
  const rows = await sql<{ email: string }>`select email from "user" where id = ${userId} limit 1`;
  return (rows[0]?.email ?? "").trim().toLowerCase();
}

async function requireAdmin(userId: string) {
  const sql = await getSql();
  if ((await emailOf(sql, userId)) !== ADMIN_EMAIL) throw new Error("Only the site admin can do that.");
  return sql;
}

function targetId(data: unknown) {
  const value = data && typeof data === "object" ? (data as Record<string, unknown>).userId : undefined;
  if (typeof value !== "string" || !value.trim()) throw new Error("Pick an account");
  return value.trim().slice(0, 80);
}

/** Whether the signed-in account is the admin; the UI uses it to show the Accounts screen. */
export const amIAdmin = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    return { admin: (await emailOf(sql, context.accountId)) === ADMIN_EMAIL };
  });

export const listAccounts = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<AdminAccount[]> => {
    const sql = await requireAdmin(context.accountId);
    const rows = await sql<Record<string, unknown>>`
      select u.id, u.name, u.email, u."createdAt" as created_at,
        (select max(s."updatedAt") from "session" s where s."userId" = u.id) as last_active_at,
        (select count(*) from "session" s where s."userId" = u.id and s."expiresAt" > now()) as devices,
        exists (select 1 from desk_access d where d.user_id = u.id and d.approved) as approved,
        exists (
          select 1 from "account" a
          where a."userId" = u.id and a."providerId" = 'credential' and a.password is not null
        ) as has_password
      from "user" u
      order by u."createdAt" desc
    `;
    const when = (value: unknown) => (value == null ? null : new Date(value as string | Date).toISOString());
    return rows.map((row) => ({
      id: String(row.id),
      name: String(row.name ?? ""),
      email: String(row.email ?? ""),
      createdAt: when(row.created_at) ?? "",
      lastActiveAt: when(row.last_active_at),
      signedInDevices: Number(row.devices ?? 0),
      approved: String(row.id) === context.accountId || row.approved === true || row.approved === "t",
      hasPassword: row.has_password === true || row.has_password === "t",
      isYou: String(row.id) === context.accountId,
    }));
  });

/** Delete an account and its sign-ins. The shared desk's tournaments are not touched. */
export const deleteAccount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(targetId)
  .handler(async ({ context, data: userId }) => {
    const sql = await requireAdmin(context.accountId);
    if (userId === context.accountId) throw new Error("You can't delete your own admin account.");
    const found = await sql`select 1 from "user" where id = ${userId} limit 1`;
    if (!found[0]) throw new Error("That account no longer exists.");
    // Sessions, the password record and desk access go with the user ("on delete cascade").
    await sql`delete from "user" where id = ${userId}`;
    return { ok: true };
  });

/** Let an account use the shared desk, or take that away (which also signs it out). */
export const setApproval = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({
    userId: targetId(data),
    approved: Boolean(data && typeof data === "object" && (data as Record<string, unknown>).approved === true),
  }))
  .handler(async ({ context, data }) => {
    const sql = await requireAdmin(context.accountId);
    if (data.userId === context.accountId) throw new Error("You always have access as the admin.");
    await sql`
      insert into desk_access (user_id, approved, approved_at)
      values (${data.userId}, ${data.approved}, ${data.approved ? new Date().toISOString() : null}::timestamptz)
      on conflict (user_id) do update
      set approved = excluded.approved, approved_at = excluded.approved_at
    `;
    if (!data.approved) await sql`delete from "session" where "userId" = ${data.userId}`;
    return { ok: true };
  });

/** Give an account a new password and sign it out everywhere. */
export const resetPassword = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const password = data && typeof data === "object" ? (data as Record<string, unknown>).password : undefined;
    if (typeof password !== "string" || password.length < 8) throw new Error("Use at least 8 characters.");
    if (password.length > 128) throw new Error("Use at most 128 characters.");
    return { userId: targetId(data), password };
  })
  .handler(async ({ context, data }) => {
    const sql = await requireAdmin(context.accountId);
    const { auth } = await import("@/lib/auth/server");
    // Hash the same way sign-in checks it.
    const hashed = await (await auth.$context).password.hash(data.password);
    const updated = await sql`
      update "account" set password = ${hashed}, "updatedAt" = now()
      where "userId" = ${data.userId} and "providerId" = 'credential'
      returning id
    `;
    if (!updated[0]) throw new Error("That account doesn't sign in with a password.");
    // Old sessions stop working, so whoever had the old password is signed out.
    if (data.userId !== context.accountId) await sql`delete from "session" where "userId" = ${data.userId}`;
    return { ok: true };
  });
