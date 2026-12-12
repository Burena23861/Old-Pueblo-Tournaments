// One shared desk for every approved account.
//
// All tournament data is stored under the admin account's id (see migration
// 0015), so every approved account reads and writes the same rows. The admin is
// always allowed; anyone else needs an approved row in desk_access.

import { getSql } from "@/lib/db";
import { ADMIN_EMAIL, PENDING_APPROVAL } from "@/lib/opt/admin-email";

let cachedOwner: string | null = null;

/** The admin account's id, which every desk row is stored under. */
export async function deskOwnerId(): Promise<string | null> {
  if (cachedOwner) return cachedOwner;
  const sql = await getSql();
  const rows = await sql<{ id: string }>`select id from "user" where lower(email) = ${ADMIN_EMAIL} limit 1`;
  cachedOwner = rows[0]?.id ?? null;
  return cachedOwner;
}

/** The desk id this signed-in account works on, or an error if it isn't approved. */
export async function deskFor(accountId: string): Promise<string> {
  const owner = await deskOwnerId();
  // Before the admin has signed up there is no shared desk yet: keep accounts separate.
  if (!owner) return accountId;
  if (accountId === owner) return owner;
  const sql = await getSql();
  const rows = await sql<{ approved: boolean }>`
    select approved from desk_access where user_id = ${accountId} limit 1
  `;
  if (rows[0]?.approved !== true) throw new Error(PENDING_APPROVAL);
  return owner;
}
