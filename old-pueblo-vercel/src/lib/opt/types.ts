export type TimerStatus = "idle" | "running" | "paused" | "ended";
export type ClockKind = "round" | "lunch" | "dinner";
export type EventStatus = "upcoming" | "live" | "complete";
export type RegStatus = "registered" | "waitlist" | "dropped";
export type ModelStatus = "pending" | "approved" | "rejected";
export type ModelKind = "3d-print" | "kitbash";
export type MatchResult = "pending" | "a" | "b" | "draw";
export type ClockSide = "none" | "a" | "b";
export type CardColor = "yellow" | "red";
export type TabId = "floor" | "vault" | "players" | "line";

export const FORCE_DISPOSITIONS = [
  { id: "take-and-hold", label: "Take and Hold" },
  { id: "purge", label: "Purge the foe" },
  { id: "disruption", label: "Disruption" },
  { id: "reconnaissance", label: "Reconnaissance" },
  { id: "priority-assets", label: "Priority Assets" },
] as const;

export type ForceDisposition = (typeof FORCE_DISPOSITIONS)[number]["id"];

export function forceDisposition(value: string): ForceDisposition | "" {
  return FORCE_DISPOSITIONS.some((item) => item.id === value) ? (value as ForceDisposition) : "";
}

export type DeskEvent = {
  id: string;
  name: string;
  game: string;
  venue: string;
  host: string;
  startsOn: string | null;
  registrationCap: number;
  status: EventStatus;
  roundMinutes: number;
  roundCount: number;
  currentRound: number;
  timerStatus: TimerStatus;
  timerEndsAt: string | null;
  timerRemainingSec: number | null;
  floorCode: string;
  castToken: string;
  warned30: boolean;
  warned15: boolean;
  warned5: boolean;
  bcpEventId: string;
  clockKind: ClockKind;
  breakMinutes: number;
  /** Player ids picked after the tournament closes; "" when not picked yet. */
  awards: EventAwards;
  /** Players judging this tournament (ids of players marked Judge). */
  judgeIds: string[];
};

export type AwardKey = "winner" | "second" | "third" | "bestArmy" | "bestModel" | "sportsmanship";
export type EventAwards = Record<AwardKey, string>;

/** The finishing places: one player can hold only one of these per tournament. */
export const PLACINGS: AwardKey[] = ["winner", "second", "third"];

export const AWARDS: { key: AwardKey; label: string }[] = [
  { key: "winner", label: "1st place (tournament winner)" },
  { key: "second", label: "2nd place" },
  { key: "third", label: "3rd place" },
  { key: "bestArmy", label: "Best painted army" },
  { key: "bestModel", label: "Best painted model" },
  { key: "sportsmanship", label: "Best sportsmanship" },
];

export type Player = {
  id: string;
  displayName: string;
  email: string;
  phone: string;
  faction: string;
  prefer: "" | ForceDisposition;
  bcpLinked: boolean;
  canJudge: boolean;
  wins: number;
  losses: number;
  draws: number;
  eventsPlayed: number;
  drops: number;
  yellows: number;
  reds: number;
};

export type Registration = {
  id: string;
  eventId: string;
  playerId: string;
  status: RegStatus;
  listName: string;
  lockedList: string;
  faction: string;
  prefer: "" | ForceDisposition;
  createdAt: string;
  droppedAt: string | null;
};

export type ProxyModel = {
  id: string;
  playerId: string;
  eventId: string | null;
  name: string;
  kind: ModelKind;
  description: string;
  status: ModelStatus;
  judgeNote: string;
  imageKey: string;
  photos: string[];
  createdAt: string;
  decidedAt: string | null;
};

export type Infraction = {
  id: string;
  eventId: string | null;
  eventName: string;
  playerId: string;
  playerName: string;
  card: CardColor;
  category: string;
  note: string;
  points: number;
  roundNumber: number | null;
  issuedAt: string;
};

export type DeskMatch = {
  id: string;
  eventId: string;
  roundNumber: number;
  tableNumber: number;
  playerAId: string;
  playerBId: string | null;
  nameA: string;
  nameB: string | null;
  scoreA: number;
  scoreB: number;
  result: MatchResult;
  firstSide: "" | "a" | "b";
  clockASec: number | null;
  clockBSec: number | null;
  clockRunning: ClockSide;
  clockUpdatedAt: string | null;
};

export type Notice = {
  id: string;
  eventId: string;
  playerId: string | null;
  playerName: string | null;
  playerEmail: string | null;
  channel: string;
  body: string;
  createdAt: string;
};

export type DeskRound = {
  id: string;
  eventId: string;
  roundNumber: number;
  status: string;
};

export type ToLogin = {
  id: string;
  name: string;
  email: string;
  signedInAt: string;
};

export type Desk = {
  events: DeskEvent[];
  players: Player[];
  registrations: Registration[];
  models: ProxyModel[];
  matches: DeskMatch[];
  infractions: Infraction[];
  notices: Notice[];
  rounds: DeskRound[];
  logins: ToLogin[];
  /** Approved accounts (and the admin): the people who can run a tournament. */
  staff: StaffMember[];
};

export type StaffMember = { id: string; name: string };

export type SeatOffer = {
  name: string;
  email: string;
  body: string;
};

export type CastState = {
  name: string;
  venue: string;
  game: string;
  currentRound: number;
  timerStatus: TimerStatus;
  timerEndsAt: string | null;
  timerRemainingSec: number | null;
  roundMinutes: number;
  status: string;
  clockKind: ClockKind;
  breakMinutes: number;
};
