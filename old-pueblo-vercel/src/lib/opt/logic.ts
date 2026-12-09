import type { Player, ProxyModel } from "./types";
import { FORCE_DISPOSITIONS } from "./types";

export function formatHMS(total: number) {
  const s = Math.max(0, Math.floor(total));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return [h, m, r].map((n) => String(n).padStart(2, "0")).join(":");
}

export function formatDay(iso: string | null) {
  if (!iso) return "";
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatMS(total: number) {
  const s = Math.max(0, Math.floor(total));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

export function eventRemaining(
  event: {
    timerStatus: string;
    timerEndsAt: string | null;
    timerRemainingSec: number | null;
    roundMinutes: number;
  },
  now: number,
) {
  if (event.timerStatus === "running" && event.timerEndsAt) {
    return Math.max(0, (new Date(event.timerEndsAt).getTime() - now) / 1000);
  }
  if (event.timerStatus === "paused") return event.timerRemainingSec ?? 0;
  if (event.timerStatus === "ended") return 0;
  return event.roundMinutes * 60;
}

export function clockLeft(
  base: number | null,
  running: boolean,
  updatedAt: string | null,
  now: number,
) {
  if (base == null) return null;
  if (!running || !updatedAt) return base;
  return Math.max(0, base - (now - new Date(updatedAt).getTime()) / 1000);
}

export function dropRate(drops: number, events: number) {
  if (events <= 0) return 0;
  return drops / events;
}

export function reputation(player: Player): "clear" | "watch" | "card" {
  if (player.reds > 0) return "card";
  if (player.yellows >= 2) return "watch";
  if (player.eventsPlayed >= 2 && dropRate(player.drops, player.eventsPlayed) >= 0.34) {
    return "watch";
  }
  return "clear";
}

export function auditList(
  list: string,
  models: Pick<ProxyModel, "name" | "status">[],
) {
  const issues: string[] = [];
  const lower = list.toLowerCase();
  if (!lower.trim()) return issues;
  for (const model of models) {
    if (model.status === "approved") continue;
    if (lower.includes(model.name.toLowerCase())) {
      issues.push(
        `${model.name} is ${model.status === "rejected" ? "rejected" : "still pending"}`,
      );
    }
  }
  const hints = ["proxy", "3d print", "3d-print", "kitbash", "counts as", "counts-as"];
  const mentionsConversion = hints.some((hint) => lower.includes(hint));
  const namesApproved = models.some(
    (model) => model.status === "approved" && lower.includes(model.name.toLowerCase()),
  );
  if (mentionsConversion && issues.length === 0 && !namesApproved) {
    issues.push("List mentions a conversion with nothing approved");
  }
  return issues;
}

export function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i += 1;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

export function recordLine(player: Player) {
  return `${player.wins}–${player.losses}–${player.draws}`;
}

export function eventRecord(
  matches: { eventId: string; playerAId: string; playerBId: string | null; result: string }[],
  eventId: string,
  playerId: string,
) {
  let wins = 0;
  let losses = 0;
  let draws = 0;
  for (const match of matches) {
    if (match.eventId !== eventId || match.result === "pending") continue;
    const isA = match.playerAId === playerId;
    const isB = match.playerBId === playerId;
    if (!isA && !isB) continue;
    if (match.result === "draw") draws += 1;
    else if ((match.result === "a" && isA) || (match.result === "b" && isB)) wins += 1;
    else losses += 1;
  }
  return `${wins}–${losses}–${draws}`;
}

export function categoryLabel(category: string) {
  const reason = yellowReason(category);
  if (reason) return reason.label;
  if (category === "sportsmanship") return "Sportsmanship";
  return "Other";
}

export type YellowReason = {
  id: string;
  label: string;
  points: number;
  min: number;
  max: number;
};

/** Yellow-card calls. Fixed amounts are the packet. Angle shooting is at least 10, and never above 20. */
export const YELLOW_REASONS: YellowReason[] = [
  { id: "list", label: "Incorrect, late, or illegal list", points: 20, min: 20, max: 20 },
  { id: "unsportsmanlike", label: "Unsportsmanlike conduct", points: 20, min: 20, max: 20 },
  { id: "dice", label: "Dice infraction", points: 10, min: 10, max: 10 },
  { id: "measure", label: "Mismeasurement", points: 10, min: 10, max: 10 },
  { id: "movement", label: "Illegally moving or placing models", points: 10, min: 10, max: 10 },
  { id: "misplay", label: "Misplaying a rule", points: 10, min: 10, max: 10 },
  { id: "misrepresent", label: "Misrepresenting a rule", points: 20, min: 20, max: 20 },
  { id: "slow_play", label: "Slow play or clock infraction", points: 20, min: 20, max: 20 },
  { id: "angle", label: "Angle shooting", points: 10, min: 10, max: 20 },
];

export function yellowReason(id: string) {
  return YELLOW_REASONS.find((reason) => reason.id === id);
}

export function vpPenalty(
  cards: { playerId: string; eventId: string | null; card: string; roundNumber: number | null; points: number }[],
  match: { eventId: string; roundNumber: number },
  playerId: string,
) {
  return cards.reduce((sum, card) => {
    if (card.card !== "yellow" || card.playerId !== playerId || card.eventId !== match.eventId) return sum;
    const hitsRound =
      card.roundNumber === match.roundNumber || (card.roundNumber == null && match.roundNumber === 1);
    return hitsRound ? sum + card.points : sum;
  }, 0);
}

export function playerRecord(
  playerId: string,
  matches: {
    eventId: string;
    roundNumber: number;
    playerAId: string;
    playerBId: string | null;
    scoreA: number;
    scoreB: number;
    result: string;
    firstSide: "" | "a" | "b";
  }[],
  cards: { playerId: string; eventId: string | null; card: string; roundNumber: number | null; points: number }[],
  seats: { playerId: string; prefer: string }[],
) {
  const byEvent = new Map<string, number>();
  let firstWins = 0;
  let firstGames = 0;
  let secondWins = 0;
  let secondGames = 0;
  for (const match of matches) {
    if (match.result === "pending") continue;
    const isA = match.playerAId === playerId;
    const isB = match.playerBId === playerId;
    if (!isA && !isB) continue;
    const scored = (isA ? match.scoreA : match.scoreB) - vpPenalty(cards, match, playerId);
    byEvent.set(match.eventId, (byEvent.get(match.eventId) ?? 0) + scored);
    if (!match.playerBId || (match.firstSide !== "a" && match.firstSide !== "b")) continue;
    const wentFirst = (isA && match.firstSide === "a") || (isB && match.firstSide === "b");
    const won = (match.result === "a" && isA) || (match.result === "b" && isB);
    if (wentFirst) {
      firstGames += 1;
      if (won) firstWins += 1;
    } else {
      secondGames += 1;
      if (won) secondWins += 1;
    }
  }
  const totals = [...byEvent.values()];
  const totalVp = totals.reduce((sum, value) => sum + value, 0);
  const dispositions = FORCE_DISPOSITIONS.map((item) => ({
    ...item,
    count: seats.filter((seat) => seat.playerId === playerId && seat.prefer === item.id).length,
  }));
  return {
    totalVp,
    averageVp: totals.length ? Math.round(totalVp / totals.length) : null,
    firstWins,
    firstGames,
    secondWins,
    secondGames,
    dispositions,
  };
}

export function kindLabel(kind: string) {
  return kind === "kitbash" ? "Kitbash" : "3D print";
}
