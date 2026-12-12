import { existsSync, writeFileSync } from "node:fs";
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { dbSource, getSql, type Sql } from "@/lib/db";
import { parseCsv, yellowReason } from "./logic";
import type {
  CardColor,
  CastState,
  ClockKind,
  ClockSide,
  Desk,
  DeskEvent,
  DeskMatch,
  DeskRound,
  EventStatus,
  Infraction,
  MatchResult,
  ModelKind,
  ModelStatus,
  Notice,
  Player,
  ProxyModel,
  RegStatus,
  Registration,
  SeatOffer,
  TimerStatus,
  ToLogin,
  AwardKey,
} from "./types";
import { AWARDS, PLACINGS, forceDisposition } from "./types";

function num(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function iso(value: unknown) {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function text(value: unknown) {
  return value == null ? "" : String(value);
}

function flag(value: unknown) {
  return value === true || value === "t" || value === "true";
}

function nid(userId: string, suffix: string) {
  const clean = userId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 20) || "user";
  return `${clean}_${suffix}`;
}

function uid(prefix: string) {
  return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
}

function codeFrom(seed: string) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5 ^ seed.length;
  for (let i = 0; i < seed.length; i += 1) {
    const code = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 0x01000193);
    h2 = Math.imul(h2 ^ code, 0x85ebca6b);
  }
  let s = "";
  let n = Math.abs(h1 ^ h2) || 1;
  for (let i = 0; i < 6; i += 1) {
    s += alphabet[n % alphabet.length];
    n = Math.floor(n / alphabet.length) || Math.abs(h1 + (i + 1) * h2) || 1;
  }
  return s;
}

function tokenFrom(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `c${(h >>> 0).toString(16)}${codeFrom(seed + "cast")}${codeFrom(seed + "hall")}`;
}

function obj(data: unknown) {
  if (!data || typeof data !== "object") throw new Error("Missing details");
  return data as Record<string, unknown>;
}

function reqString(data: Record<string, unknown>, key: string, max = 200) {
  const value = data[key];
  if (typeof value !== "string" || !value.trim()) throw new Error(`Need a ${key}`);
  return value.trim().slice(0, max);
}

function optString(data: Record<string, unknown>, key: string, max = 200) {
  const value = data[key];
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

function reqInt(data: Record<string, unknown>, key: string) {
  const value = Number(data[key]);
  if (!Number.isFinite(value)) throw new Error(`Need a ${key}`);
  return Math.round(value);
}

async function db() {
  return getSql();
}

function judgeList(value: unknown): string[] {
  try {
    const parsed = JSON.parse(text(value) || "[]") as unknown;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Up to 20 distinct player ids, from a create/update request. */
function judgeInput(value: unknown): string[] {
  if (value == null) return [];
  if (!Array.isArray(value)) throw new Error("Pick judges from the list");
  const ids = [...new Set(value.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 80))];
  if (ids.length > 20) throw new Error("Pick up to 20 judges");
  return ids;
}

/** Keep only judge ids that are players on this desk. */
async function knownPlayers(sql: Sql, userId: string, ids: string[]) {
  if (!ids.length) return [];
  const rows = await sql<{ id: string }>`select id from players where user_id = ${userId} and id = any(${ids}::text[])`;
  const found = new Set(rows.map((row) => row.id));
  return ids.filter((id) => found.has(id));
}

function mapEvent(row: Record<string, unknown>): DeskEvent {
  return {
    id: text(row.id),
    name: text(row.name),
    game: text(row.game),
    venue: text(row.venue),
    host: text(row.host),
    startsOn: row.starts_on == null ? null : text(row.starts_on).slice(0, 10),
    registrationCap: num(row.registration_cap),
    status: text(row.status) as EventStatus,
    roundMinutes: num(row.round_minutes),
    roundCount: Math.max(1, num(row.round_count) || 5),
    currentRound: num(row.current_round),
    timerStatus: text(row.timer_status) as TimerStatus,
    timerEndsAt: iso(row.timer_ends_at),
    timerRemainingSec: row.timer_remaining_sec == null ? null : num(row.timer_remaining_sec),
    floorCode: text(row.floor_code),
    castToken: text(row.cast_token),
    warned30: flag(row.warned_30),
    warned15: flag(row.warned_15),
    warned5: flag(row.warned_5),
    bcpEventId: text(row.bcp_event_id),
    clockKind: (text(row.clock_kind) === "lunch" || text(row.clock_kind) === "dinner"
      ? text(row.clock_kind)
      : "round") as ClockKind,
    breakMinutes: Math.max(1, num(row.break_minutes) || 60),
    judgeIds: judgeList(row.judge_ids),
    awards: {
      winner: text(row.award_winner),
      second: text(row.award_second),
      third: text(row.award_third),
      bestArmy: text(row.award_best_army),
      bestModel: text(row.award_best_model),
      sportsmanship: text(row.award_sportsmanship),
    },
  };
}

async function mustEvent(sql: Sql, userId: string, eventId: string) {
  const rows = await sql<Record<string, unknown>>`
    select * from events where id = ${eventId} and user_id = ${userId} limit 1
  `;
  if (!rows[0]) throw new Error("Event not found");
  return rows[0];
}

function assertOpen(event: Record<string, unknown>) {
  if (text(event.status) === "complete") throw new Error("This tournament is closed.");
}

async function ensureSeed(sql: Sql, userId: string) {
  await sql`
    update infractions
    set points = 20
    where user_id = ${userId} and card = 'yellow' and category = 'slow_play' and points = 0
  `;
  if (dbSource !== "pglite") return;
  const flag = "/workspace/.opt-empty";
  if (existsSync(flag)) return;
  await sql`delete from matches where user_id = ${userId}`;
  await sql`delete from rounds where user_id = ${userId}`;
  await sql`delete from registrations where user_id = ${userId}`;
  await sql`delete from proxy_models where user_id = ${userId}`;
  await sql`delete from infractions where user_id = ${userId}`;
  await sql`delete from notices where user_id = ${userId}`;
  await sql`delete from events where user_id = ${userId}`;
  await sql`delete from players where user_id = ${userId}`;
  writeFileSync(flag, "cleared\n");
}

async function startTimer(sql: Sql, userId: string, eventId: string, resume: boolean) {
  const event = await mustEvent(sql, userId, eventId);
  if (text(event.status) === "complete") throw new Error("This event is closed.");
  if (num(event.current_round) < 1) throw new Error("Open round 1 before starting the clock.");
  if (text(event.timer_status) === "running" && event.timer_ends_at) return;
  const remaining =
    resume && text(event.timer_status) === "paused" && event.timer_remaining_sec != null
      ? num(event.timer_remaining_sec)
      : num(event.round_minutes) * 60;
  const ends = new Date(Date.now() + remaining * 1000).toISOString();
  await sql`
    update events
    set status = 'live', timer_status = 'running', timer_ends_at = ${ends}, timer_remaining_sec = null
    where id = ${eventId} and user_id = ${userId}
  `;
  await sql`
    update rounds set status = 'running', started_at = coalesce(started_at, now())
    where event_id = ${eventId} and user_id = ${userId} and round_number = ${num(event.current_round)}
  `;
}

export const loadDesk = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Desk> => {
    const sql = await db();
    await ensureSeed(sql, context.userId);
    const userId = context.userId;
    const events = (await sql<Record<string, unknown>>`
      select * from events where user_id = ${userId} order by starts_on nulls last, name
    `).map(mapEvent);
    const players = (
      await sql<Record<string, unknown>>`
        select p.*, s.wins, s.losses, s.draws, s.events_played, s.drops, s.yellows, s.reds
        from players p
        left join player_stats s on s.player_id = p.id and s.user_id = p.user_id
        where p.user_id = ${userId}
        order by p.display_name
      `
    ).map(
      (row): Player => ({
        id: text(row.id),
        displayName: text(row.display_name),
        email: text(row.email),
        phone: text(row.phone),
        faction: text(row.faction),
        prefer: forceDisposition(text(row.prefer)),
        bcpLinked: flag(row.bcp_linked),
        canJudge: flag(row.can_judge),
        wins: num(row.wins),
        losses: num(row.losses),
        draws: num(row.draws),
        eventsPlayed: num(row.events_played),
        drops: num(row.drops),
        yellows: num(row.yellows),
        reds: num(row.reds),
      }),
    );
    const registrations = (
      await sql<Record<string, unknown>>`
        select * from registrations where user_id = ${userId} order by created_at
      `
    ).map(
      (row): Registration => ({
        id: text(row.id),
        eventId: text(row.event_id),
        playerId: text(row.player_id),
        status: text(row.status) as RegStatus,
        listName: text(row.list_name),
        lockedList: text(row.locked_list),
        faction: text(row.faction),
        prefer: forceDisposition(text(row.prefer)),
        createdAt: iso(row.created_at) ?? "",
        droppedAt: iso(row.dropped_at),
      }),
    );
    const models = (
      await sql<Record<string, unknown>>`
        select * from proxy_models where user_id = ${userId} order by created_at
      `
    ).map(
      (row): ProxyModel => ({
        id: text(row.id),
        playerId: text(row.player_id),
        eventId: row.event_id == null ? null : text(row.event_id),
        name: text(row.name),
        kind: (text(row.kind) === "kitbash" ? "kitbash" : "3d-print") as ModelKind,
        description: text(row.description),
        status: text(row.status) as ModelStatus,
        judgeNote: text(row.judge_note),
        imageKey: text(row.image_key),
        photos: storedPhotos(text(row.image_key)),
        createdAt: iso(row.created_at) ?? "",
        decidedAt: iso(row.decided_at),
      }),
    );
    const matches = (
      await sql<Record<string, unknown>>`
        select m.*, pa.display_name as name_a, pb.display_name as name_b
        from matches m
        join players pa on pa.id = m.player_a_id
        left join players pb on pb.id = m.player_b_id
        where m.user_id = ${userId}
        order by m.round_number, m.table_number
      `
    ).map(
      (row): DeskMatch => ({
        id: text(row.id),
        eventId: text(row.event_id),
        roundNumber: num(row.round_number),
        tableNumber: num(row.table_number),
        playerAId: text(row.player_a_id),
        playerBId: row.player_b_id == null ? null : text(row.player_b_id),
        nameA: text(row.name_a),
        nameB: row.name_b == null ? null : text(row.name_b),
        scoreA: num(row.score_a),
        scoreB: num(row.score_b),
        result: text(row.result) as MatchResult,
        firstSide: text(row.first_side) === "b" ? "b" : text(row.first_side) === "a" ? "a" : "",
        clockASec: row.clock_a_sec == null ? null : num(row.clock_a_sec),
        clockBSec: row.clock_b_sec == null ? null : num(row.clock_b_sec),
        clockRunning: text(row.clock_running) as ClockSide,
        clockUpdatedAt: iso(row.clock_updated_at),
      }),
    );
    const infractions = (
      await sql<Record<string, unknown>>`
        select i.*, p.display_name as player_name, coalesce(e.name, '') as event_name
        from infractions i
        join players p on p.id = i.player_id
        left join events e on e.id = i.event_id
        where i.user_id = ${userId}
        order by i.issued_at desc
      `
    ).map(
      (row): Infraction => ({
        id: text(row.id),
        eventId: row.event_id == null ? null : text(row.event_id),
        eventName: text(row.event_name),
        playerId: text(row.player_id),
        playerName: text(row.player_name),
        card: text(row.card) as CardColor,
        category: text(row.category),
        note: text(row.note),
        points: num(row.points),
        roundNumber: row.round_number == null ? null : num(row.round_number),
        issuedAt: iso(row.issued_at) ?? "",
      }),
    );
    const notices = (
      await sql<Record<string, unknown>>`
        select n.*, p.display_name as player_name, p.email as player_email
        from notices n
        left join players p on p.id = n.player_id
        where n.user_id = ${userId}
        order by n.created_at desc
        limit 40
      `
    ).map(
      (row): Notice => ({
        id: text(row.id),
        eventId: text(row.event_id),
        playerId: row.player_id == null ? null : text(row.player_id),
        playerName: row.player_name == null ? null : text(row.player_name),
        playerEmail: row.player_email == null ? null : text(row.player_email),
        channel: text(row.channel),
        body: text(row.body),
        createdAt: iso(row.created_at) ?? "",
      }),
    );
    const rounds = (
      await sql<Record<string, unknown>>`
        select * from rounds where user_id = ${userId} order by round_number
      `
    ).map(
      (row): DeskRound => ({
        id: text(row.id),
        eventId: text(row.event_id),
        roundNumber: num(row.round_number),
        status: text(row.status),
      }),
    );
    const logins = (
      await sql<Record<string, unknown>>`
        select * from to_logins where user_id = ${userId} order by signed_in_at desc limit 30
      `
    ).map(
      (row): ToLogin => ({
        id: text(row.id),
        name: text(row.name),
        email: text(row.email),
        signedInAt: iso(row.signed_in_at) ?? "",
      }),
    );
    const staff = (
      await sql<{ id: string; name: string; email: string }>`
        select u.id, u.name, u.email from "user" u
        where u.id = ${userId}
          or exists (select 1 from desk_access d where d.user_id = u.id and d.approved)
        order by lower(u.name)
      `
    ).map((row) => ({ id: row.id, name: text(row.name).trim() || text(row.email).split("@")[0] }));
    return { events, players, registrations, models, matches, infractions, notices, rounds, logins, staff };
  });

export const checkInTo = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => ({ name: optString(obj(data), "name", 60) }))
  .handler(async ({ context, data }) => {
    const sql = await db();
    const account = await sql<Record<string, unknown>>`
      select "name" as name, "email" as email from "user" where "id" = ${context.accountId} limit 1
    `;
    const email = text(account[0]?.email);
    const name = data.name || text(account[0]?.name) || "Tournament organizer";
    const latest = await sql<Record<string, unknown>>`
      select name, signed_in_at from to_logins
      where user_id = ${context.userId}
      order by signed_in_at desc
      limit 1
    `;
    const lastAt = latest[0] ? Date.parse(iso(latest[0].signed_in_at) ?? "") : 0;
    const samePerson = text(latest[0]?.name) === name && Date.now() - lastAt < 4 * 60 * 60 * 1000;
    if (!samePerson) {
      await sql`
        insert into to_logins (id, user_id, name, email, signed_in_at)
        values (${uid("to")}, ${context.userId}, ${name}, ${email}, ${new Date().toISOString()})
      `;
    }
    return { ok: true, name };
  });

export const setRoundMinutes = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const body = obj(data);
    const minutes = reqInt(body, "minutes");
    if (minutes < 1 || minutes > 600) throw new Error("Use 1 to 600 minutes.");
    return { eventId: reqString(body, "eventId", 80), minutes };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const event = await mustEvent(sql, context.userId, data.eventId);
    const kind = text(event.clock_kind);
    const status = text(event.timer_status);
    const onRound = kind !== "lunch" && kind !== "dinner";
    if (onRound && status !== "running") {
      await sql`
        update events
        set round_minutes = ${data.minutes},
            timer_status = 'idle',
            timer_ends_at = null,
            timer_remaining_sec = null
        where id = ${data.eventId} and user_id = ${context.userId}
      `;
    } else if (!onRound) {
      await sql`
        update events
        set round_minutes = ${data.minutes}, stashed_sec = ${data.minutes * 60}
        where id = ${data.eventId} and user_id = ${context.userId}
      `;
    } else {
      const ends = new Date(Date.now() + data.minutes * 60 * 1000).toISOString();
      await sql`
        update events
        set round_minutes = ${data.minutes},
            timer_ends_at = ${ends},
            timer_remaining_sec = null,
            warned_30 = false,
            warned_15 = false,
            warned_5 = false
        where id = ${data.eventId} and user_id = ${context.userId}
      `;
    }
    return { ok: true };
  });

export const setBreakMinutes = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const body = obj(data);
    const minutes = reqInt(body, "minutes");
    if (minutes < 1 || minutes > 240) throw new Error("Use 1 to 240 minutes.");
    return { eventId: reqString(body, "eventId", 80), minutes };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const event = await mustEvent(sql, context.userId, data.eventId);
    if (text(event.status) === "complete") throw new Error("This event is closed.");
    const kind = text(event.clock_kind);
    const onBreak = kind === "lunch" || kind === "dinner";
    const status = text(event.timer_status);
    if (onBreak && status === "running") {
      const ends = new Date(Date.now() + data.minutes * 60 * 1000).toISOString();
      await sql`
        update events
        set break_minutes = ${data.minutes},
            timer_ends_at = ${ends},
            timer_remaining_sec = null,
            warned_30 = false,
            warned_15 = false,
            warned_5 = false
        where id = ${data.eventId} and user_id = ${context.userId}
      `;
    } else if (onBreak && status === "paused") {
      await sql`
        update events
        set break_minutes = ${data.minutes}, timer_remaining_sec = ${data.minutes * 60}
        where id = ${data.eventId} and user_id = ${context.userId}
      `;
    } else {
      await sql`
        update events set break_minutes = ${data.minutes}
        where id = ${data.eventId} and user_id = ${context.userId}
      `;
    }
    return { ok: true };
  });

function secondsLeft(event: Record<string, unknown>) {
  const status = text(event.timer_status);
  if (status === "running" && event.timer_ends_at) {
    return Math.max(0, Math.round((new Date(iso(event.timer_ends_at) ?? 0).getTime() - Date.now()) / 1000));
  }
  if (status === "paused" && event.timer_remaining_sec != null) return num(event.timer_remaining_sec);
  return num(event.round_minutes) * 60;
}

async function restoreRound(sql: Sql, userId: string, event: Record<string, unknown>) {
  const seconds = event.stashed_sec == null ? num(event.round_minutes) * 60 : num(event.stashed_sec);
  await sql`
    update events
    set clock_kind = 'round',
        stashed_sec = null,
        timer_status = 'paused',
        timer_ends_at = null,
        timer_remaining_sec = ${seconds}
    where id = ${text(event.id)} and user_id = ${userId}
  `;
}

export const startBreak = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const body = obj(data);
    const kind = reqString(body, "kind", 10);
    if (kind !== "lunch" && kind !== "dinner") throw new Error("Unknown break");
    const minutes = reqInt(body, "minutes");
    if (minutes < 1 || minutes > 240) throw new Error("Use 1 to 240 minutes.");
    return { eventId: reqString(body, "eventId", 80), kind: kind as "lunch" | "dinner", minutes };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const event = await mustEvent(sql, context.userId, data.eventId);
    if (text(event.status) === "complete") throw new Error("This event is closed.");
    const kind = text(event.clock_kind);
    const stash = kind === "lunch" || kind === "dinner" ? num(event.stashed_sec) : secondsLeft(event);
    const ends = new Date(Date.now() + data.minutes * 60 * 1000).toISOString();
    await sql`
      update events
      set clock_kind = ${data.kind},
          stashed_sec = ${stash},
          break_minutes = ${data.minutes},
          timer_status = 'running',
          timer_ends_at = ${ends},
          timer_remaining_sec = null,
          warned_30 = false,
          warned_15 = false,
          warned_5 = false
      where id = ${data.eventId} and user_id = ${context.userId}
    `;
    return { ok: true };
  });

export const endBreak = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => reqString(obj(data), "eventId", 80))
  .handler(async ({ context, data }) => {
    const sql = await db();
    const event = await mustEvent(sql, context.userId, data);
    const kind = text(event.clock_kind);
    if (kind !== "lunch" && kind !== "dinner") throw new Error("No break is running.");
    await restoreRound(sql, context.userId, event);
    return { ok: true };
  });

export const startClock = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => reqString(obj(data), "eventId", 80))
  .handler(async ({ context, data }) => {
    const sql = await db();
    await startTimer(sql, context.userId, data, true);
    return { ok: true };
  });

export const pauseClock = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => reqString(obj(data), "eventId", 80))
  .handler(async ({ context, data }) => {
    const sql = await db();
    const event = await mustEvent(sql, context.userId, data);
    if (text(event.timer_status) !== "running" || !event.timer_ends_at) {
      throw new Error("The clock is not running.");
    }
    const remaining = Math.max(
      0,
      Math.round((new Date(iso(event.timer_ends_at) ?? 0).getTime() - Date.now()) / 1000),
    );
    await sql`
      update events
      set timer_status = 'paused', timer_ends_at = null, timer_remaining_sec = ${remaining}
      where id = ${data} and user_id = ${context.userId}
    `;
    return { ok: true };
  });

export const endClock = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => reqString(obj(data), "eventId", 80))
  .handler(async ({ context, data }) => {
    const sql = await db();
    const event = await mustEvent(sql, context.userId, data);
    if (text(event.timer_status) === "ended") return { ok: true };
    const kind = text(event.clock_kind);
    if (kind === "lunch" || kind === "dinner") {
      await restoreRound(sql, context.userId, event);
      const label = "Break";
      await sql`
        insert into notices (id, user_id, event_id, channel, body)
        values (${uid("nt")}, ${context.userId}, ${data}, ${"push"}, ${`${label} is over.`})
      `;
      return { ok: true };
    }
    await sql`
      update events
      set timer_status = 'ended', timer_ends_at = now(), timer_remaining_sec = 0
      where id = ${data} and user_id = ${context.userId}
    `;
    await sql`
      update rounds set status = 'ended', ends_at = now()
      where event_id = ${data} and user_id = ${context.userId} and round_number = ${num(event.current_round)}
    `;
    await sql`
      insert into notices (id, user_id, event_id, channel, body)
      values (${uid("nt")}, ${context.userId}, ${data}, ${"push"}, ${`Round ${num(event.current_round)} time is up.`})
    `;
    return { ok: true };
  });

export const markWarning = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const body = obj(data);
    const eventId = reqString(body, "eventId", 80);
    const mark = reqString(body, "mark", 2);
    if (mark !== "30" && mark !== "15" && mark !== "5") throw new Error("Unknown warning");
    return { eventId, mark: mark as "30" | "15" | "5" };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const event = await mustEvent(sql, context.userId, data.eventId);
    const column = data.mark === "30" ? "warned_30" : data.mark === "15" ? "warned_15" : "warned_5";
    const already = flag(event[column]);
    if (already) return { ok: true };
    if (data.mark === "30") {
      await sql`update events set warned_30 = true where id = ${data.eventId} and user_id = ${context.userId}`;
    } else if (data.mark === "15") {
      await sql`update events set warned_15 = true where id = ${data.eventId} and user_id = ${context.userId}`;
    } else {
      await sql`update events set warned_5 = true where id = ${data.eventId} and user_id = ${context.userId}`;
    }
    const body = `${data.mark} minutes left in round ${num(event.current_round)}.`;
    await sql`
      insert into notices (id, user_id, event_id, channel, body)
      values (${uid("nt")}, ${context.userId}, ${data.eventId}, ${"push"}, ${body})
    `;
    return { ok: true };
  });

export const openNextRound = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const body = obj(data);
    return { eventId: reqString(body, "eventId", 80), force: body.force === true };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const userId = context.userId;
    const event = await mustEvent(sql, userId, data.eventId);
    if (text(event.status) === "complete") throw new Error("This event is closed.");
    const current = num(event.current_round);
    const total = Math.max(1, num(event.round_count) || 5);
    if (current >= total) throw new Error(`This tournament is ${total} rounds.`);
    if (current > 0 && !data.force) {
      const pending = await sql`
        select id from matches
        where user_id = ${userId} and event_id = ${data.eventId}
          and round_number = ${current} and result = 'pending'
        limit 1
      `;
      if (pending.length) throw new Error("Score the open tables first, or pair anyway.");
    }
    const next = current + 1;
    const existing = await sql`
      select id from matches
      where user_id = ${userId} and event_id = ${data.eventId} and round_number = ${next}
      limit 1
    `;
    if (!existing.length) {
      const regs = await sql<{ player_id: string }>`
        select player_id from registrations
        where user_id = ${userId} and event_id = ${data.eventId} and status = 'registered'
        order by created_at
      `;
      if (regs.length < 2) throw new Error("Need at least two registered players.");
      const history = await sql<Record<string, unknown>>`
        select player_a_id, player_b_id, result, score_a, score_b, round_number
        from matches where user_id = ${userId} and event_id = ${data.eventId}
      `;
      const fines = await sql<Record<string, unknown>>`
        select player_id, round_number, points
        from infractions
        where user_id = ${userId} and event_id = ${data.eventId} and card = 'yellow'
      `;
      const fine = (id: string, round: number) =>
        fines.reduce((sum, row) => {
          if (text(row.player_id) !== id) return sum;
          const issued = row.round_number == null ? null : num(row.round_number);
          if (issued === round || (issued == null && round === 1)) return sum + num(row.points);
          return sum;
        }, 0);
      const pts = new Map<string, { pts: number; score: number }>();
      for (const reg of regs) pts.set(reg.player_id, { pts: 0, score: 0 });
      const played = new Set<string>();
      const hadBye = new Set<string>();
      for (const row of history) {
        const a = text(row.player_a_id);
        const b = row.player_b_id == null ? null : text(row.player_b_id);
        if (!b) hadBye.add(a);
        else played.add([a, b].sort().join(":"));
        const result = text(row.result);
        const round = num(row.round_number);
        const give = (id: string, points: number, score: number) => {
          const slot = pts.get(id);
          if (!slot) return;
          slot.pts += points;
          slot.score += score;
        };
        if (result === "a") {
          give(a, 3, num(row.score_a) - fine(a, round));
          if (b) give(b, 0, num(row.score_b) - fine(b, round));
        } else if (result === "b" && b) {
          give(b, 3, num(row.score_b) - fine(b, round));
          give(a, 0, num(row.score_a) - fine(a, round));
        } else if (result === "draw") {
          give(a, 1, num(row.score_a) - fine(a, round));
          if (b) give(b, 1, num(row.score_b) - fine(b, round));
        }
      }
      const remaining = [...pts.entries()]
        .sort((a, b) => b[1].pts - a[1].pts || b[1].score - a[1].score || a[0].localeCompare(b[0]))
        .map(([id]) => id);
      const pairs: { a: string; b: string | null }[] = [];
      while (remaining.length) {
        const a = remaining.shift();
        if (!a) break;
        if (!remaining.length) {
          pairs.push({ a, b: null });
          break;
        }
        let index = remaining.findIndex((b) => !played.has([a, b].sort().join(":")));
        if (index < 0) index = 0;
        const [b] = remaining.splice(index, 1);
        pairs.push({ a, b });
      }
      const bye = pairs[pairs.length - 1];
      const prev = pairs[pairs.length - 2];
      if (bye && bye.b === null && hadBye.has(bye.a) && prev?.b && !hadBye.has(prev.b)) {
        const swapped = bye.a;
        bye.a = prev.b;
        prev.b = swapped;
      }
      for (let i = 0; i < pairs.length; i += 1) {
        const pair = pairs[i];
        const byeRow = pair.b == null;
        await sql`
          insert into matches (
            id, user_id, event_id, round_number, table_number, player_a_id, player_b_id,
            score_a, score_b, result, clock_running
          ) values (
            ${uid("m")}, ${userId}, ${data.eventId}, ${next}, ${i + 1},
            ${pair.a}, ${pair.b}, ${byeRow ? 10 : 0}, ${0}, ${byeRow ? "a" : "pending"}, ${"none"}
          )
        `;
      }
      await sql`
        insert into rounds (id, user_id, event_id, round_number, status, started_at)
        values (${uid("rd")}, ${userId}, ${data.eventId}, ${next}, ${"open"}, null)
        on conflict do nothing
      `;
    }
    await sql`
      update events
      set status = 'live', current_round = ${next}, timer_status = 'idle',
          timer_ends_at = null, timer_remaining_sec = null,
          warned_30 = false, warned_15 = false, warned_5 = false
      where id = ${data.eventId} and user_id = ${userId}
    `;
    return { round: next };
  });

export const restartEvent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => reqString(obj(data), "eventId", 80))
  .handler(async ({ context, data }) => {
    const sql = await db();
    const userId = context.userId;
    const event = await mustEvent(sql, userId, data);
    assertOpen(event);
    await sql`delete from matches where event_id = ${data} and user_id = ${userId}`;
    await sql`delete from rounds where event_id = ${data} and user_id = ${userId}`;
    await sql`
      update events
      set current_round = 0,
          timer_status = 'idle',
          timer_ends_at = null,
          timer_remaining_sec = null,
          warned_30 = false,
          warned_15 = false,
          warned_5 = false,
          clock_kind = 'round',
          stashed_sec = null,
          status = case when status = 'complete' then 'live' else status end
      where id = ${data} and user_id = ${userId}
    `;
    return { ok: true };
  });

export const closeEvent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => reqString(obj(data), "eventId", 80))
  .handler(async ({ context, data }) => {
    const sql = await db();
    const event = await mustEvent(sql, context.userId, data);
    if (text(event.status) === "complete") return { ok: true };
    await sql`
      update events
      set status = 'complete',
          timer_status = case when timer_status = 'running' then 'ended' else timer_status end,
          timer_ends_at = case when timer_status = 'running' then now() else timer_ends_at end
      where id = ${data} and user_id = ${context.userId}
    `;
    await sql`
      insert into notices (id, user_id, event_id, channel, body)
      values (${uid("nt")}, ${context.userId}, ${data}, ${"desk"}, ${`${text(event.name)} is closed. The roster is locked.`})
    `;
    return { ok: true };
  });

/** Pick (or clear, with playerId "") one award for a closed tournament. */
export const setAward = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const body = obj(data);
    const award = reqString(body, "award", 20);
    if (!AWARDS.some((item) => item.key === award)) throw new Error("Unknown award");
    return {
      eventId: reqString(body, "eventId", 80),
      award: award as AwardKey,
      playerId: optString(body, "playerId", 80),
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const event = await mustEvent(sql, context.userId, data.eventId);
    if (text(event.status) !== "complete") throw new Error("Close the tournament before picking awards.");
    if (data.playerId) {
      const played = await sql<Record<string, unknown>>`
        select 1 from registrations
        where event_id = ${data.eventId} and player_id = ${data.playerId} and user_id = ${context.userId}
          and status <> 'waitlist'
        limit 1
      `;
      if (!played[0]) throw new Error("That player wasn't in this tournament.");
      // One finishing place per player: they can't be both 1st and 2nd.
      if (PLACINGS.includes(data.award)) {
        const awards = mapEvent(event).awards;
        const clash = PLACINGS.find((place) => place !== data.award && awards[place] === data.playerId);
        if (clash) {
          const label = AWARDS.find((item) => item.key === clash)?.label ?? "another place";
          throw new Error(`That player is already ${label}.`);
        }
      }
    }
    const where = { id: data.eventId, user: context.userId };
    if (data.award === "winner") {
      await sql`update events set award_winner = ${data.playerId} where id = ${where.id} and user_id = ${where.user}`;
    } else if (data.award === "second") {
      await sql`update events set award_second = ${data.playerId} where id = ${where.id} and user_id = ${where.user}`;
    } else if (data.award === "third") {
      await sql`update events set award_third = ${data.playerId} where id = ${where.id} and user_id = ${where.user}`;
    } else if (data.award === "bestArmy") {
      await sql`update events set award_best_army = ${data.playerId} where id = ${where.id} and user_id = ${where.user}`;
    } else if (data.award === "bestModel") {
      await sql`update events set award_best_model = ${data.playerId} where id = ${where.id} and user_id = ${where.user}`;
    } else {
      await sql`update events set award_sportsmanship = ${data.playerId} where id = ${where.id} and user_id = ${where.user}`;
    }
    return { ok: true };
  });

export const decideModel = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const body = obj(data);
    const status = reqString(body, "status", 20);
    if (status !== "pending" && status !== "approved" && status !== "rejected") {
      throw new Error("Unknown decision");
    }
    return {
      id: reqString(body, "id", 80),
      status: status as ModelStatus,
      note: optString(body, "note", 240),
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const rows = await sql`
      update proxy_models
      set status = ${data.status},
          judge_note = ${data.note},
          decided_at = ${data.status === "pending" ? null : new Date().toISOString()}
      where id = ${data.id} and user_id = ${context.userId}
      returning id
    `;
    if (!rows.length) throw new Error("Model not found");
    return { ok: true };
  });

function storedPhotos(value: string) {
  if (!value.startsWith("[")) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string" && item.startsWith("data:image/"));
  } catch {
    return [];
  }
}

export const addModel = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const body = obj(data);
    const kind = optString(body, "kind", 20) || "3d-print";
    if (kind !== "3d-print" && kind !== "kitbash") throw new Error("Unknown model kind");
    const photos = photoPayload(body.photos);
    return {
      playerId: reqString(body, "playerId", 80),
      eventId: optString(body, "eventId", 80),
      name: reqString(body, "name", 80),
      kind: kind as ModelKind,
      description: optString(body, "description", 400),
      photos,
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const player = await sql`
      select id from players where id = ${data.playerId} and user_id = ${context.userId} limit 1
    `;
    if (!player.length) throw new Error("Player not found");
    await sql`
      insert into proxy_models (id, user_id, player_id, event_id, name, kind, description, status, image_key)
      values (
        ${uid("mod")}, ${context.userId}, ${data.playerId},
        ${data.eventId || null}, ${data.name}, ${data.kind}, ${data.description}, ${"pending"},
        ${data.photos.length ? JSON.stringify(data.photos) : ""}
      )
    `;
    return { ok: true };
  });

function photoPayload(value: unknown) {
  if (value == null || value === "") return [] as string[];
  if (!Array.isArray(value)) throw new Error("Photos could not be saved");
  if (value.length > 4) throw new Error("Add up to 4 photos");
  return value.map((item) => {
    if (typeof item !== "string" || !item.startsWith("data:image/jpeg;base64,")) {
      throw new Error("Use a JPEG photo");
    }
    if (item.length > 450_000) throw new Error("A photo is too large. Try a smaller one.");
    return item;
  });
}

export const issueCard = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const body = obj(data);
    const card = reqString(body, "card", 10);
    if (card !== "yellow" && card !== "red") throw new Error("Pick a yellow or red card");
    if (card === "red") {
      return {
        eventId: optString(body, "eventId", 80),
        playerId: reqString(body, "playerId", 80),
        card: "red" as CardColor,
        category: "other",
        note: optString(body, "note", 280),
        points: 0,
      };
    }
    const category = reqString(body, "category", 40);
    const reason = yellowReason(category);
    if (!reason) throw new Error("Pick a listed infraction");
    const points = body.points == null || body.points === "" ? reason.points : reqInt(body, "points");
    if (points < reason.min || points > reason.max) {
      throw new Error(
        reason.min === reason.max
          ? `${reason.label} is ${reason.points} victory points`
          : `${reason.label} is ${reason.min} to ${reason.max} victory points`,
      );
    }
    return {
      eventId: optString(body, "eventId", 80),
      playerId: reqString(body, "playerId", 80),
      card: "yellow" as CardColor,
      category,
      note: optString(body, "note", 280),
      points,
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const player = await sql`
      select id from players where id = ${data.playerId} and user_id = ${context.userId} limit 1
    `;
    if (!player.length) throw new Error("Player not found");
    const event = data.eventId ? await mustEvent(sql, context.userId, data.eventId) : null;
    const round = event && num(event.current_round) > 0 ? num(event.current_round) : null;
    await sql`
      insert into infractions (id, user_id, event_id, player_id, card, category, note, points, round_number)
      values (
        ${uid("card")}, ${context.userId}, ${data.eventId || null}, ${data.playerId},
        ${data.card}, ${data.category}, ${data.note}, ${data.points}, ${round}
      )
    `;
    if (data.card === "yellow" && data.eventId && round) {
      await settleYellow(sql, context.userId, data.eventId, round);
    }
    return { ok: true, points: data.points };
  });

export const removeCard = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => reqString(obj(data), "id", 80))
  .handler(async ({ context, data }) => {
    const sql = await db();
    const rows = await sql<Record<string, unknown>>`
      select id, event_id, card, round_number
      from infractions
      where id = ${data} and user_id = ${context.userId}
      limit 1
    `;
    const card = rows[0];
    if (!card) throw new Error("Card not found");
    await sql`delete from infractions where id = ${data} and user_id = ${context.userId}`;
    const eventId = text(card.event_id);
    const round = card.round_number == null ? null : num(card.round_number);
    if (text(card.card) === "yellow" && eventId && round) {
      await settleYellow(sql, context.userId, eventId, round);
    }
    return { ok: true };
  });

async function settleYellow(sql: Sql, userId: string, eventId: string, round: number) {
  const tables = await sql<Record<string, unknown>>`
    select id, player_a_id, player_b_id, score_a, score_b, result
    from matches
    where user_id = ${userId} and event_id = ${eventId} and round_number = ${round}
      and result <> 'pending' and player_b_id is not null
  `;
  const fines = await sql<Record<string, unknown>>`
    select player_id, points from infractions
    where user_id = ${userId} and event_id = ${eventId} and card = 'yellow'
      and (round_number = ${round} or (${round} = 1 and round_number is null))
  `;
  const pen = (id: string) => fines.reduce((sum, row) => (text(row.player_id) === id ? sum + num(row.points) : sum), 0);
  for (const table of tables) {
    const scoreA = num(table.score_a) - pen(text(table.player_a_id));
    const scoreB = num(table.score_b) - pen(text(table.player_b_id));
    const result = scoreA === scoreB ? "draw" : scoreA > scoreB ? "a" : "b";
    await sql`
      update matches set result = ${result}
      where id = ${text(table.id)} and user_id = ${userId}
    `;
  }
}

export const saveMatch = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const body = obj(data);
    const result = reqString(body, "result", 10);
    const running = reqString(body, "clockRunning", 10);
    if (!["pending", "a", "b", "draw"].includes(result)) throw new Error("Unknown result");
    if (!["none", "a", "b"].includes(running)) throw new Error("Unknown clock");
    const clock = (key: string) => {
      if (body[key] == null || body[key] === "") return null;
      return Math.max(0, reqInt(body, key));
    };
    return {
      id: reqString(body, "id", 80),
      scoreA: Math.max(0, reqInt(body, "scoreA")),
      scoreB: Math.max(0, reqInt(body, "scoreB")),
      result: result as MatchResult,
      clockA: clock("clockA"),
      clockB: clock("clockB"),
      clockRunning: running as ClockSide,
      firstSide: body.firstSide === "a" || body.firstSide === "b" ? body.firstSide : "",
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const rows = await sql`
      update matches
      set score_a = ${data.scoreA}, score_b = ${data.scoreB}, result = ${data.result},
          first_side = ${data.firstSide},
          clock_a_sec = ${data.clockA}, clock_b_sec = ${data.clockB},
          clock_running = ${data.clockRunning},
          clock_updated_at = ${data.clockA == null ? null : new Date().toISOString()},
          score_source = ${data.result === "pending" ? "" : "manual"}
      where id = ${data.id} and user_id = ${context.userId}
      returning id
    `;
    if (!rows.length) throw new Error("Match not found");
    return { ok: true };
  });

export const deletePlayer = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => reqString(obj(data), "playerId", 80))
  .handler(async ({ context, data }) => {
    const sql = await db();
    const userId = context.userId;
    const found = await sql`
      select id from players where id = ${data} and user_id = ${userId} limit 1
    `;
    if (!found.length) throw new Error("Player not found");
    await sql`delete from registrations where player_id = ${data} and user_id = ${userId}`;
    await sql`delete from proxy_models where player_id = ${data} and user_id = ${userId}`;
    await sql`delete from infractions where player_id = ${data} and user_id = ${userId}`;
    await sql`delete from notices where player_id = ${data} and user_id = ${userId}`;
    await sql`
      delete from matches
      where user_id = ${userId} and (player_a_id = ${data} or player_b_id = ${data})
    `;
    await sql`delete from players where id = ${data} and user_id = ${userId}`;
    return { ok: true };
  });

export const deleteEvent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => reqString(obj(data), "eventId", 80))
  .handler(async ({ context, data }) => {
    const sql = await db();
    const userId = context.userId;
    await mustEvent(sql, userId, data);
    await sql`delete from matches where event_id = ${data} and user_id = ${userId}`;
    await sql`delete from rounds where event_id = ${data} and user_id = ${userId}`;
    await sql`delete from registrations where event_id = ${data} and user_id = ${userId}`;
    await sql`delete from proxy_models where event_id = ${data} and user_id = ${userId}`;
    await sql`delete from infractions where event_id = ${data} and user_id = ${userId}`;
    await sql`delete from notices where event_id = ${data} and user_id = ${userId}`;
    await sql`delete from events where id = ${data} and user_id = ${userId}`;
    return { ok: true };
  });

export const dropPlayer = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const body = obj(data);
    return { eventId: reqString(body, "eventId", 80), playerId: reqString(body, "playerId", 80) };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const userId = context.userId;
    const event = await mustEvent(sql, userId, data.eventId);
    assertOpen(event);
    const current = await sql<Record<string, unknown>>`
      select status from registrations
      where event_id = ${data.eventId} and player_id = ${data.playerId} and user_id = ${userId}
      limit 1
    `;
    const was = text(current[0]?.status);
    if (was !== "registered" && was !== "waitlist") throw new Error("That player is not in this tournament.");
    await sql`
      update registrations
      set status = 'dropped', dropped_at = now()
      where event_id = ${data.eventId} and player_id = ${data.playerId} and user_id = ${userId}
    `;
    let promoted: SeatOffer | null = null;
    if (was === "registered") {
      const active = await sql<{ n: number }>`
        select count(*)::int as n from registrations
        where event_id = ${data.eventId} and user_id = ${userId} and status = 'registered'
      `;
      if (num(active[0]?.n) >= num(event.registration_cap)) return { promoted };
      const next = await sql<Record<string, unknown>>`
        select r.id, p.display_name, p.email, p.id as player_id
        from registrations r
        join players p on p.id = r.player_id
        where r.event_id = ${data.eventId} and r.user_id = ${userId} and r.status = 'waitlist'
        order by r.created_at
        limit 1
      `;
      const seat = next[0];
      if (seat) {
        await sql`
          update registrations set status = 'registered', dropped_at = null
          where id = ${text(seat.id)} and user_id = ${userId}
        `;
        const body = `Old Pueblo: a seat opened at ${text(event.name)}. ${text(seat.display_name)}, you're in. Reply if you can't make it.`;
        await sql`
          insert into notices (id, user_id, event_id, player_id, channel, body)
          values (${uid("nt")}, ${userId}, ${data.eventId}, ${text(seat.player_id)}, ${"seat"}, ${body})
        `;
        promoted = { name: text(seat.display_name), email: text(seat.email), body };
      }
    }
    return { promoted };
  });

export const addPlayer = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const body = obj(data);
    const email = optString(body, "email", 120).toLowerCase();
    if (email && !email.includes("@")) throw new Error("Email needs an @");
    return {
      displayName: reqString(body, "displayName", 80),
      email,
      faction: optString(body, "faction", 80),
      phone: optString(body, "phone", 40),
      eventId: optString(body, "eventId", 80),
      waitlist: body.waitlist === true,
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const id = uid("pl");
    await sql`
      insert into players (id, user_id, display_name, email, phone, faction, bcp_linked)
      values (${id}, ${context.userId}, ${data.displayName}, ${data.email}, ${data.phone}, ${data.faction}, ${false})
    `;
    if (data.eventId) {
      const event = await mustEvent(sql, context.userId, data.eventId);
      assertOpen(event);
      const active = await sql<{ n: number }>`
        select count(*)::int as n from registrations
        where event_id = ${data.eventId} and user_id = ${context.userId} and status = 'registered'
      `;
      const status =
        data.waitlist || num(active[0]?.n) >= num(event.registration_cap) ? "waitlist" : "registered";
      await sql`
        insert into registrations (id, user_id, event_id, player_id, status, faction)
        values (${uid("rg")}, ${context.userId}, ${data.eventId}, ${id}, ${status}, ${data.faction})
      `;
    }
    return { id };
  });

export const setRegistration = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const body = obj(data);
    const status = reqString(body, "status", 20);
    if (status !== "registered" && status !== "waitlist") throw new Error("Unknown status");
    const prefer = body.prefer == null ? null : forceDisposition(typeof body.prefer === "string" ? body.prefer : "");
    return {
      eventId: reqString(body, "eventId", 80),
      playerId: reqString(body, "playerId", 80),
      status: status as RegStatus,
      faction: optString(body, "faction", 80),
      prefer,
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const event = await mustEvent(sql, context.userId, data.eventId);
    assertOpen(event);
    const player = await sql`
      select id from players where id = ${data.playerId} and user_id = ${context.userId} limit 1
    `;
    if (!player.length) throw new Error("Player not found");
    if (data.status === "registered") {
      const active = await sql<{ n: number }>`
        select count(*)::int as n from registrations
        where event_id = ${data.eventId} and user_id = ${context.userId}
          and status = 'registered' and player_id <> ${data.playerId}
      `;
      if (num(active[0]?.n) >= num(event.registration_cap)) {
        throw new Error("That event is at its cap. Add them to the waitlist.");
      }
    }
    await sql`
      insert into registrations (id, user_id, event_id, player_id, status, dropped_at, faction, prefer)
      values (
        ${uid("rg")}, ${context.userId}, ${data.eventId}, ${data.playerId}, ${data.status}, null,
        ${data.faction}, ${data.prefer ?? ""}
      )
      on conflict (event_id, player_id) do update
      set status = excluded.status,
          dropped_at = null,
          faction = excluded.faction,
          prefer = case when ${data.prefer}::text is null then registrations.prefer else excluded.prefer end
    `;
    return { ok: true };
  });

export const setPrefer = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const body = obj(data);
    const prefer = forceDisposition(reqString(body, "prefer", 40));
    if (!prefer) throw new Error("Pick a force disposition");
    return { playerId: reqString(body, "playerId", 80), prefer };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const rows = await sql`
      update players set prefer = ${data.prefer}
      where id = ${data.playerId} and user_id = ${context.userId}
      returning id
    `;
    if (!rows.length) throw new Error("Player not found");
    return { ok: true };
  });

export const updateList = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const body = obj(data);
    return {
      id: reqString(body, "id", 80),
      listName: optString(body, "listName", 80),
      lockedList: optString(body, "lockedList", 2000),
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const rows = await sql`
      update registrations
      set list_name = ${data.listName}, locked_list = ${data.lockedList}
      where id = ${data.id} and user_id = ${context.userId}
      returning id
    `;
    if (!rows.length) throw new Error("Registration not found");
    return { ok: true };
  });

export const linkPlayer = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const body = obj(data);
    const email = optString(body, "email", 120).toLowerCase();
    if (email && !email.includes("@")) throw new Error("Email needs an @");
    return { playerId: reqString(body, "playerId", 80), email, linked: body.linked === true };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const linked = data.linked && data.email.includes("@");
    const rows = await sql`
      update players set email = ${data.email}, bcp_linked = ${linked}
      where id = ${data.playerId} and user_id = ${context.userId}
      returning id
    `;
    if (!rows.length) throw new Error("Player not found");
    return { ok: true };
  });

export const setCanJudge = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const body = obj(data);
    return { playerId: reqString(body, "playerId", 80), canJudge: body.canJudge === true };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const rows = await sql`
      update players set can_judge = ${data.canJudge}
      where id = ${data.playerId} and user_id = ${context.userId}
      returning id
    `;
    if (!rows.length) throw new Error("Player not found");
    return { ok: true };
  });

async function playerByLabel(sql: Sql, userId: string, label: string) {
  const value = label.trim();
  if (!value || /^bye$/i.test(value)) return null;
  if (value.includes("@")) {
    const found = await sql<{ id: string }>`
      select id from players where user_id = ${userId} and lower(email) = ${value.toLowerCase()} limit 1
    `;
    if (found[0]) return found[0].id;
  }
  const byName = await sql<{ id: string }>`
    select id from players where user_id = ${userId} and lower(display_name) = ${value.toLowerCase()} limit 1
  `;
  if (byName[0]) return byName[0].id;
  const id = uid("pl");
  const email = value.includes("@") ? value.toLowerCase() : "";
  const name = email ? email.split("@")[0] : value;
  await sql`
    insert into players (id, user_id, display_name, email, faction, bcp_linked)
    values (${id}, ${userId}, ${name}, ${email}, ${""}, ${Boolean(email)})
  `;
  return id;
}

export const importCsv = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const body = obj(data);
    const csv = reqString(body, "csv", 20000);
    return { eventId: reqString(body, "eventId", 80), csv };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    await mustEvent(sql, context.userId, data.eventId);
    const rows = parseCsv(data.csv);
    if (rows.length < 2) throw new Error("The CSV needs a header and one row.");
    if (rows.length > 201) throw new Error("That CSV is too long.");
    const header = rows[0].map((cell) => cell.toLowerCase());
    const col = (...names: string[]) => names.map((name) => header.indexOf(name)).find((index) => index >= 0) ?? -1;
    const userId = context.userId;
    let touched = 0;
    if (col("round") >= 0 && col("table") >= 0) {
      const cRound = col("round");
      const cTable = col("table");
      const cPlayer = col("player", "player email", "player name");
      const cOpp = col("opponent", "opponent email", "opponent name");
      const cScoreA = col("player score", "score");
      const cScoreB = col("opponent score");
      if (cPlayer < 0 || cOpp < 0) throw new Error("Pairings CSV needs Player and Opponent columns.");
      for (const row of rows.slice(1)) {
        const round = Number(row[cRound]);
        const table = Number(row[cTable]);
        if (!Number.isFinite(round) || !Number.isFinite(table)) continue;
        const a = await playerByLabel(sql, userId, row[cPlayer] ?? "");
        const b = await playerByLabel(sql, userId, row[cOpp] ?? "");
        if (!a) continue;
        const rawA = cScoreA >= 0 ? row[cScoreA] : "";
        const rawB = cScoreB >= 0 ? row[cScoreB] : "";
        const hasScores = rawA !== "" && rawA != null && rawB !== "" && rawB != null;
        const scoreA = hasScores ? Number(rawA) : 0;
        const scoreB = hasScores ? Number(rawB) : 0;
        const result = !hasScores ? "pending" : scoreA === scoreB ? "draw" : scoreA > scoreB ? "a" : "b";
        const found = await sql<{ id: string }>`
          select id from matches
          where user_id = ${userId} and event_id = ${data.eventId}
            and round_number = ${round} and table_number = ${table}
          limit 1
        `;
        if (found[0]) {
          await sql`
            update matches
            set player_a_id = ${a}, player_b_id = ${b}, score_a = ${scoreA}, score_b = ${scoreB}, result = ${b ? result : "a"}
            where id = ${found[0].id} and user_id = ${userId}
          `;
        } else {
          await sql`
            insert into matches (
              id, user_id, event_id, round_number, table_number, player_a_id, player_b_id, score_a, score_b, result
            ) values (
              ${uid("m")}, ${userId}, ${data.eventId}, ${round}, ${table}, ${a}, ${b},
              ${b ? scoreA : 10}, ${b ? scoreB : 0}, ${b ? result : "a"}
            )
          `;
        }
        const present = await sql`
          select id from registrations
          where event_id = ${data.eventId} and player_id = ${a} and user_id = ${userId} limit 1
        `;
        if (!present.length) {
          await sql`
            insert into registrations (id, user_id, event_id, player_id, status)
            values (${uid("rg")}, ${userId}, ${data.eventId}, ${a}, ${"registered"})
          `;
        }
        touched += 1;
      }
    } else if (col("name", "player") >= 0) {
      const cName = col("name", "player");
      const cEmail = col("email");
      const cFaction = col("faction");
      const cList = col("list", "locked list");
      const cStatus = col("status");
      for (const row of rows.slice(1)) {
        const name = row[cName] ?? "";
        if (!name) continue;
        const email = (cEmail >= 0 ? row[cEmail] : "") || "";
        const id =
          (await playerByLabel(sql, userId, email || name)) ??
          (await playerByLabel(sql, userId, name));
        if (!id) continue;
        if (cFaction >= 0 && row[cFaction]) {
          await sql`
            update players set faction = ${row[cFaction].slice(0, 80)}
            where id = ${id} and user_id = ${userId}
          `;
        }
        const status = (cStatus >= 0 ? row[cStatus] : "").toLowerCase() === "waitlist" ? "waitlist" : "registered";
        await sql`
          insert into registrations (id, user_id, event_id, player_id, status, list_name, locked_list)
          values (
            ${uid("rg")}, ${userId}, ${data.eventId}, ${id}, ${status}, ${""},
            ${(cList >= 0 ? row[cList] : "").slice(0, 2000)}
          )
          on conflict (event_id, player_id) do update
          set locked_list = excluded.locked_list, status = excluded.status
        `;
        touched += 1;
      }
    } else {
      throw new Error("Use a pairings CSV (Round, Table, Player, Opponent) or a roster CSV (Name, Email).");
    }
    await sql`
      insert into notices (id, user_id, event_id, channel, body)
      values (${uid("nt")}, ${userId}, ${data.eventId}, ${"bcp"}, ${`Imported ${touched} rows from CSV.`})
    `;
    return { touched };
  });

export const applySampleBcp = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => reqString(obj(data), "eventId", 80))
  .handler(async ({ context, data }) => {
    const sql = await db();
    const userId = context.userId;
    const event = await mustEvent(sql, userId, data);
    const specs = [
      ["inez@example.com", "chris@example.com", 18, 9, "a"],
      ["lucia@example.com", "priya@example.com", 12, 12, "draw"],
      ["mateo@example.com", "hannah@example.com", 14, 11, "a"],
      ["owen@example.com", "diego@example.com", 8, 16, "b"],
    ] as const;
    let updated = 0;
    for (const [emailA, emailB, scoreForA, scoreForB, winner] of specs) {
      const a = await sql<{ id: string }>`
        select id from players where user_id = ${userId} and lower(email) = ${emailA} limit 1
      `;
      const b = await sql<{ id: string }>`
        select id from players where user_id = ${userId} and lower(email) = ${emailB} limit 1
      `;
      if (!a[0] || !b[0]) continue;
      await sql`update players set bcp_linked = true where id = ${a[0].id} and user_id = ${userId}`;
      await sql`update players set bcp_linked = true where id = ${b[0].id} and user_id = ${userId}`;
      const matches = await sql<Record<string, unknown>>`
        select id, player_a_id from matches
        where user_id = ${userId} and event_id = ${data} and round_number = 2
          and (
            (player_a_id = ${a[0].id} and player_b_id = ${b[0].id})
            or (player_a_id = ${b[0].id} and player_b_id = ${a[0].id})
          )
        limit 1
      `;
      const match = matches[0];
      if (!match) continue;
      const aIsFirst = text(match.player_a_id) === a[0].id;
      const scoreA = aIsFirst ? scoreForA : scoreForB;
      const scoreB = aIsFirst ? scoreForB : scoreForA;
      let result = winner;
      if (!aIsFirst && winner === "a") result = "b";
      else if (!aIsFirst && winner === "b") result = "a";
      await sql`
        update matches set score_a = ${scoreA}, score_b = ${scoreB}, result = ${result}
        where id = ${text(match.id)} and user_id = ${userId}
      `;
      updated += 1;
    }
    await sql`
      insert into notices (id, user_id, event_id, channel, body)
      values (
        ${uid("nt")}, ${userId}, ${data}, ${"bcp"},
        ${`Pulled round 2 from Best Coast Pairings into ${text(event.name)}. ${updated} tables updated.`}
      )
    `;
    return { updated };
  });

const BCP_API = "https://newprod-api.bestcoastpairings.com/v1";

function bcpEventId(link: string) {
  const trimmed = link.trim();
  const fromUrl = trimmed.match(/bestcoastpairings\.com\/event\/([A-Za-z0-9]+)/i);
  const id = fromUrl?.[1] ?? trimmed;
  if (!/^[A-Za-z0-9]{8,32}$/.test(id)) throw new Error("Paste a Best Coast Pairings event link.");
  return id;
}

function personName(player: Record<string, unknown> | null) {
  if (!player) return "";
  const user = player.user;
  if (!user || typeof user !== "object") return "";
  const record = user as Record<string, unknown>;
  return `${text(record.firstName)} ${text(record.lastName)}`.trim();
}

function sameName(left: string, right: string) {
  const clean = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return clean(left) !== "" && clean(left) === clean(right);
}

async function bcpJson(path: string) {
  const response = await fetch(`${BCP_API}${path}`, {
    headers: { "client-id": "web-app", accept: "application/json" },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error("Best Coast Pairings did not return that event.");
  return (await response.json()) as Record<string, unknown>;
}

export const pullBcp = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const body = obj(data);
    return { eventId: reqString(body, "eventId", 80), link: reqString(body, "link", 200) };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const userId = context.userId;
    await mustEvent(sql, userId, data.eventId);
    const bcpId = bcpEventId(data.link);
    const remote = await bcpJson(`/events/${bcpId}`);
    const rounds = Math.min(12, Math.max(1, num(remote.currentRound)));
    await sql`
      update events set bcp_event_id = ${bcpId}
      where id = ${data.eventId} and user_id = ${userId}
    `;
    const roster = await sql<Record<string, unknown>>`
      select id, display_name from players where user_id = ${userId}
    `;
    const findPlayer = (name: string) => roster.find((player) => sameName(text(player.display_name), name));
    let updated = 0;
    let unmatched = 0;
    for (let round = 1; round <= rounds; round += 1) {
      const body = await bcpJson(`/events/${bcpId}/pairings?pairingType=Pairing&round=${round}&limit=200`);
      const pairings = Array.isArray(body.active) ? body.active : [];
      for (const item of pairings) {
        if (!item || typeof item !== "object") continue;
        const pairing = item as Record<string, unknown>;
        const first = pairing.player1 && typeof pairing.player1 === "object" ? (pairing.player1 as Record<string, unknown>) : null;
        const second = pairing.player2 && typeof pairing.player2 === "object" ? (pairing.player2 as Record<string, unknown>) : null;
        const nameA = personName(first);
        const nameB = personName(second);
        const playerA = findPlayer(nameA);
        const playerB = nameB ? findPlayer(nameB) : null;
        if (!playerA || (nameB && !playerB)) {
          unmatched += 1;
          continue;
        }
        const gameA = pairing.player1Game && typeof pairing.player1Game === "object" ? (pairing.player1Game as Record<string, unknown>) : null;
        const gameB = pairing.player2Game && typeof pairing.player2Game === "object" ? (pairing.player2Game as Record<string, unknown>) : null;
        const pointsA = gameA ? num(gameA.points) : 0;
        const pointsB = gameB ? num(gameB.points) : 0;
        const done = pairing.isDone === true;
        if (!done && pointsA === 0 && pointsB === 0) continue;
        const scoreForA = playerB ? pointsA : pointsA || 10;
        const scoreForB = playerB ? pointsB : 0;
        const result = !playerB ? "a" : scoreForA === scoreForB ? "draw" : scoreForA > scoreForB ? "a" : "b";
        const existing = await sql<Record<string, unknown>>`
          select id, player_a_id, score_source from matches
          where user_id = ${userId} and event_id = ${data.eventId} and round_number = ${round}
            and (
              (player_a_id = ${text(playerA.id)} and player_b_id is not distinct from ${playerB ? text(playerB.id) : null})
              or (player_a_id = ${playerB ? text(playerB.id) : null} and player_b_id = ${text(playerA.id)})
            )
          limit 1
        `;
        const match = existing[0];
        if (match && text(match.score_source) === "manual") continue;
        if (!match) {
          await sql`
            insert into matches (
              id, user_id, event_id, round_number, table_number, player_a_id, player_b_id,
              score_a, score_b, result, clock_running, score_source
            ) values (
              ${uid("m")}, ${userId}, ${data.eventId}, ${round}, ${num(pairing.table) || updated + 1},
              ${text(playerA.id)}, ${playerB ? text(playerB.id) : null},
              ${scoreForA}, ${scoreForB}, ${result}, ${"none"}, ${"bcp"}
            )
          `;
        } else {
          const flipped = text(match.player_a_id) !== text(playerA.id);
          const scoreA = flipped ? scoreForB : scoreForA;
          const scoreB = flipped ? scoreForA : scoreForB;
          const seated = flipped ? (result === "a" ? "b" : result === "b" ? "a" : result) : result;
          await sql`
            update matches
            set score_a = ${scoreA}, score_b = ${scoreB}, result = ${seated}, score_source = ${"bcp"}
            where id = ${text(match.id)} and user_id = ${userId}
          `;
        }
        updated += 1;
      }
    }
    if (updated > 0) {
      await sql`
        insert into notices (id, user_id, event_id, channel, body)
        values (
          ${uid("nt")}, ${userId}, ${data.eventId}, ${"bcp"},
          ${`Pulled ${updated} scores from Best Coast Pairings.`}
        )
      `;
    }
    return { updated, unmatched };
  });

async function bcpRoster(eventId: string) {
  const players: Record<string, unknown>[] = [];
  let nextKey = "";
  for (let page = 0; page < 15; page += 1) {
    const params = new URLSearchParams({ eventId, limit: "100" });
    if (nextKey) params.set("nextKey", nextKey);
    const body = await bcpJson(`/players?${params.toString()}`);
    const rows = Array.isArray(body.data) ? body.data : [];
    for (const row of rows) {
      if (row && typeof row === "object") players.push(row as Record<string, unknown>);
    }
    const key = typeof body.nextKey === "string" ? body.nextKey : "";
    if (!key || key === nextKey || rows.length === 0) break;
    nextKey = key;
  }
  return players;
}

function rosterFaction(row: Record<string, unknown>) {
  const faction =
    row.faction && typeof row.faction === "object" ? text((row.faction as Record<string, unknown>).name) : "";
  const team = row.team && typeof row.team === "object" ? text((row.team as Record<string, unknown>).name) : "";
  if (faction && team) return `${faction} · ${team}`.slice(0, 80);
  return (faction || team).slice(0, 80);
}

export const pullBcpRoster = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const body = obj(data);
    return { eventId: reqString(body, "eventId", 80), link: reqString(body, "link", 200) };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const userId = context.userId;
    const event = await mustEvent(sql, userId, data.eventId);
    assertOpen(event);
    const bcpId = bcpEventId(data.link);
    await bcpJson(`/events/${bcpId}`);
    await sql`
      update events set bcp_event_id = ${bcpId}
      where id = ${data.eventId} and user_id = ${userId}
    `;
    const remote = await bcpRoster(bcpId);
    const roster = await sql<Record<string, unknown>>`
      select id, display_name from players where user_id = ${userId}
    `;
    let created = 0;
    let linked = 0;
    for (const row of remote) {
      const name = personName(
        row.user && typeof row.user === "object" ? ({ user: row.user } as Record<string, unknown>) : null,
      );
      if (!name) continue;
      const faction = rosterFaction(row);
      const listId = text(row.listId);
      const listUrl = /^[A-Za-z0-9]+$/.test(listId) ? `https://www.bestcoastpairings.com/list/${listId}` : "";
      const status = row.dropped === true ? "dropped" : "registered";
      let player = roster.find((item) => sameName(text(item.display_name), name));
      if (!player) {
        const id = uid("pl");
        await sql`
          insert into players (id, user_id, display_name, email, phone, faction, bcp_linked)
          values (${id}, ${userId}, ${name.slice(0, 80)}, ${""}, ${""}, ${faction}, ${true})
        `;
        player = { id, display_name: name };
        roster.push(player);
        created += 1;
      } else {
        await sql`
          update players set bcp_linked = true
          where id = ${text(player.id)} and user_id = ${userId}
        `;
      }
      if (faction) {
        await sql`
          update players set faction = ${faction}
          where id = ${text(player.id)} and user_id = ${userId}
        `;
      }
      await sql`
        insert into registrations (id, user_id, event_id, player_id, status, list_name, locked_list, dropped_at)
        values (
          ${uid("rg")}, ${userId}, ${data.eventId}, ${text(player.id)}, ${status},
          ${faction}, ${listUrl}, ${status === "dropped" ? new Date().toISOString() : null}
        )
        on conflict (event_id, player_id) do update
        set status = excluded.status,
            dropped_at = case
              when excluded.status = 'dropped' then coalesce(registrations.dropped_at, now())
              else null
            end,
            list_name = case when excluded.list_name <> '' then excluded.list_name else registrations.list_name end,
            locked_list = case
              when registrations.locked_list = '' or registrations.locked_list like 'https://www.bestcoastpairings.com/list/%'
              then excluded.locked_list
              else registrations.locked_list
            end
      `;
      linked += 1;
    }
    await sql`
      insert into notices (id, user_id, event_id, channel, body)
      values (
        ${uid("nt")}, ${userId}, ${data.eventId}, ${"bcp"},
        ${`Linked Best Coast Pairings and pulled ${linked} players from the roster.`}
      )
    `;
    return { players: linked, created };
  });

export const createEvent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const body = obj(data);
    const cap = Math.max(2, Math.min(256, reqInt(body, "registrationCap")));
    const minutes = Math.max(30, Math.min(360, reqInt(body, "roundMinutes")));
    const rounds = Math.max(1, Math.min(12, reqInt(body, "roundCount")));
    const date = optString(body, "startsOn", 10);
    if (date) {
      const [year, month, day] = date.split("-").map(Number);
      const parsed = new Date(Date.UTC(year, month - 1, day));
      const real =
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        parsed.getUTCFullYear() === year &&
        parsed.getUTCMonth() === month - 1 &&
        parsed.getUTCDate() === day;
      if (!real) throw new Error("Use a real date");
    }
    return {
      name: reqString(body, "name", 80),
      venue: optString(body, "venue", 80),
      host: optString(body, "host", 400),
      game: optString(body, "game", 80) || "Warhammer 40,000",
      startsOn: date || null,
      registrationCap: cap,
      roundMinutes: minutes,
      roundCount: rounds,
      judgeIds: judgeInput(body.judgeIds),
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const id = uid("ev");
    const judges = JSON.stringify(await knownPlayers(sql, context.userId, data.judgeIds));
    await sql`
      insert into events (
        id, user_id, name, game, venue, host, starts_on, registration_cap, status, round_minutes, round_count,
        current_round, timer_status, floor_code, cast_token, judge_ids
      ) values (
        ${id}, ${context.userId}, ${data.name}, ${data.game}, ${data.venue}, ${data.host},
        ${data.startsOn}, ${data.registrationCap}, ${"upcoming"}, ${data.roundMinutes}, ${data.roundCount}, ${0}, ${"idle"},
        ${codeFrom(`${context.userId}:${id}`)}, ${tokenFrom(`${context.userId}:${id}`)}, ${judges}
      )
    `;
    return { id };
  });

export const updateEvent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: unknown) => {
    const body = obj(data);
    const cap = reqInt(body, "registrationCap");
    const minutes = reqInt(body, "roundMinutes");
    const rounds = reqInt(body, "roundCount");
    if (cap < 2 || cap > 256) throw new Error("Player cap is 2 to 256.");
    if (minutes < 30 || minutes > 600) throw new Error("Round length is 0.5 to 10 hours.");
    if (rounds < 1 || rounds > 12) throw new Error("A tournament is 1 to 12 rounds.");
    const date = optString(body, "startsOn", 10);
    if (date) {
      const [year, month, day] = date.split("-").map(Number);
      const parsed = new Date(Date.UTC(year, month - 1, day));
      const real =
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        parsed.getUTCFullYear() === year &&
        parsed.getUTCMonth() === month - 1 &&
        parsed.getUTCDate() === day;
      if (!real) throw new Error("Use a real date");
    }
    return {
      eventId: reqString(body, "eventId", 80),
      name: reqString(body, "name", 80),
      venue: optString(body, "venue", 80),
      host: optString(body, "host", 400),
      game: optString(body, "game", 80) || "Warhammer 40,000",
      startsOn: date || null,
      registrationCap: cap,
      roundMinutes: minutes,
      roundCount: rounds,
      judgeIds: judgeInput(body.judgeIds),
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await db();
    const event = await mustEvent(sql, context.userId, data.eventId);
    if (text(event.status) === "complete") throw new Error("This tournament is closed.");
    const judges = JSON.stringify(await knownPlayers(sql, context.userId, data.judgeIds));
    if (data.roundCount < num(event.current_round)) {
      throw new Error(`This tournament is already on round ${num(event.current_round)}.`);
    }
    const active = await sql<{ n: number }>`
      select count(*)::int as n from registrations
      where event_id = ${data.eventId} and user_id = ${context.userId} and status = 'registered'
    `;
    if (data.registrationCap < num(active[0]?.n)) {
      throw new Error(`${num(active[0]?.n)} players are already registered.`);
    }
    await sql`
      update events
      set name = ${data.name},
          venue = ${data.venue},
          host = ${data.host},
          game = ${data.game},
          starts_on = ${data.startsOn},
          registration_cap = ${data.registrationCap},
          round_minutes = ${data.roundMinutes},
          round_count = ${data.roundCount},
          judge_ids = ${judges}
      where id = ${data.eventId} and user_id = ${context.userId}
    `;
    return { ok: true };
  });

export const getCast = createServerFn({ method: "GET" })
  .validator((data: unknown) => reqString(obj(data), "token", 80))
  .handler(async ({ data }): Promise<CastState | null> => {
    const sql = await db();
    const rows = await sql<Record<string, unknown>>`
      select name, venue, game, current_round, timer_status, timer_ends_at,
             timer_remaining_sec, round_minutes, status, clock_kind, break_minutes
      from events where cast_token = ${data} limit 1
    `;
    const row = rows[0];
    if (!row) return null;
    return {
      name: text(row.name),
      venue: text(row.venue),
      game: text(row.game),
      currentRound: num(row.current_round),
      timerStatus: text(row.timer_status) as TimerStatus,
      timerEndsAt: iso(row.timer_ends_at),
      timerRemainingSec: row.timer_remaining_sec == null ? null : num(row.timer_remaining_sec),
      roundMinutes: num(row.round_minutes),
      status: text(row.status),
      clockKind: (text(row.clock_kind) === "lunch" || text(row.clock_kind) === "dinner"
        ? text(row.clock_kind)
        : "round") as ClockKind,
      breakMinutes: Math.max(1, num(row.break_minutes) || 60),
    };
  });
