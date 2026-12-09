import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { addModel, decideModel } from "@/lib/opt/api";
import { kindLabel, formatDay } from "@/lib/opt/logic";
import type { Desk, DeskEvent } from "@/lib/opt/types";
import { act } from "@/components/act";
import { ModelArt } from "@/components/model-art";
import { Badge, Button, Field, Sheet } from "@/components/ui";
import { useDeskUi } from "@/components/store";

export function VaultView({
  desk,
  refresh,
}: {
  desk: Desk;
  event: DeskEvent;
  refresh: () => void;
}) {
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [leadId, setLeadId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const vaultEventId = useDeskUi((state) => state.vaultEventId);
  const vaultModelId = useDeskUi((state) => state.vaultModelId);
  const clearVault = useDeskUi((state) => state.clearVault);
  const upcoming = desk.events.filter((item) => item.status === "upcoming");
  const picked = desk.events.find((item) => item.id === pickedId) ?? null;
  const queue = picked
    ? desk.models
        .filter(
          (model) =>
            model.eventId === picked.id && (model.status === "pending" || (model.id === leadId && model.status !== "approved")),
        )
        .sort((left, right) => (left.id === leadId ? -1 : right.id === leadId ? 1 : 0))
    : [];

  useEffect(() => {
    if (!vaultEventId) return;
    setPickedId(vaultEventId);
    setLeadId(vaultModelId);
    clearVault();
  }, [vaultEventId, vaultModelId, clearVault]);

  if (!picked) {
    const starter = upcoming[0];
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-3xl text-fg">Upcoming</h2>
          <Button variant="ghost" onClick={() => setAdding(true)} disabled={upcoming.length === 0}>
            Add
          </Button>
        </div>
        {upcoming.length === 0 ? <p className="text-sm text-subtle">No upcoming tournaments.</p> : null}
        {upcoming.map((item) => {
          const waiting = desk.models.filter((model) => model.eventId === item.id && model.status === "pending").length;
          return (
            <Button key={item.id} className="h-auto w-full justify-between py-3" variant="ghost" onClick={() => setPickedId(item.id)}>
              <span className="min-w-0 text-left">
                <span className="block font-medium">{item.name}</span>
                <span className="mt-1 block text-sm font-normal text-muted">
                  {[formatDay(item.startsOn), item.venue].filter(Boolean).join(" · ") || "No date"}
                </span>
              </span>
              <Badge tone={waiting ? "warn" : "neutral"}>{waiting} to approve</Badge>
            </Button>
          );
        })}
        {starter ? <AddModel open={adding} onOpenChange={setAdding} desk={desk} event={starter} refresh={refresh} /> : null}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Button
        variant="ghost"
        onClick={() => {
          setPickedId(null);
          setLeadId(null);
        }}
      >
        Back
      </Button>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-3xl leading-none text-fg">{picked.name}</h2>
          <p className="mt-2 text-sm text-muted">{queue.length} need approval</p>
        </div>
        <Button variant="ghost" onClick={() => setAdding(true)}>
          Add
        </Button>
      </div>
      <SwipeCard modelId={queue[0]?.id} desk={desk} refresh={refresh} />
      <AddModel open={adding} onOpenChange={setAdding} desk={desk} event={picked} refresh={refresh} />
    </div>
  );
}

function SwipeCard({
  modelId,
  desk,
  refresh,
}: {
  modelId: string | undefined;
  desk: Desk;
  refresh: () => void;
}) {
  const model = desk.models.find((item) => item.id === modelId);
  const [dx, setDx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<string | null>(null);
  const [photo, setPhoto] = useState(0);
  const drag = useRef({ x: 0, on: false, origin: 0 });
  useEffect(() => {
    setPhoto(0);
  }, [modelId]);
  if (!model) {
    return (
      <section className="rounded-3xl border border-line bg-surface p-6">
        <h2 className="font-display text-3xl text-fg">Queue is clear</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Approved models stay on the player's gallery, so the next event does not start from zero.
        </p>
      </section>
    );
  }
  const player = desk.players.find((item) => item.id === model.playerId);

  async function decide(status: "approved" | "rejected") {
    setBusy(true);
    const saved = await act(
      () => decideModel({ data: { id: model!.id, status, note: "" } }),
      refresh,
      status === "approved" ? "Approved for the gallery" : "Rejected",
    );
    setBusy(false);
    setDx(0);
    drag.current.x = 0;
    if (saved) setLast(model!.id);
  }

  return (
    <div className="space-y-3">
      <div className="mx-auto max-w-sm">
      <article
        className="opt-motion overflow-hidden rounded-3xl border border-line bg-surface"
        style={{ transform: `translateX(${dx}px) rotate(${dx / 28}deg)` }}
          onPointerDown={(event) => {
            drag.current = { x: 0, on: true, origin: event.clientX };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (!drag.current.on) return;
            const next = event.clientX - drag.current.origin;
            drag.current.x = next;
            setDx(next);
          }}
          onPointerUp={() => {
            drag.current.on = false;
            if (drag.current.x > 96) void decide("approved");
            else if (drag.current.x < -96) void decide("rejected");
            else setDx(0);
          }}
          onPointerCancel={() => {
            drag.current.on = false;
            setDx(0);
          }}
        >
          <div className="relative h-72">
            <ModelArt
              imageKey={model.imageKey}
              photos={model.photos.length ? [model.photos[Math.min(photo, model.photos.length - 1)]!] : []}
              name={model.name}
            />
            <span
              className="absolute top-4 left-4 rounded-xl border border-ok px-3 py-1 text-sm font-medium text-ok"
              style={{ opacity: Math.min(1, Math.max(0, dx / 80)) }}
            >
              Approve
            </span>
            <span
              className="absolute top-4 right-4 rounded-xl border border-danger px-3 py-1 text-sm font-medium text-danger"
              style={{ opacity: Math.min(1, Math.max(0, -dx / 80)) }}
            >
              Reject
            </span>
          </div>
          {model.photos.length > 1 ? (
            <div className="flex gap-2 overflow-x-auto p-3">
              {model.photos.map((src, index) => (
                <button
                  key={src.slice(0, 48) + index}
                  type="button"
                  onClick={() => setPhoto(index)}
                  className={`size-14 shrink-0 overflow-hidden rounded-xl border ${photo === index ? "border-accent" : "border-line"}`}
                >
                  <img src={src} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          ) : null}
          <div className="space-y-2 p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-2xl leading-tight text-fg">{model.name}</h2>
              <Badge>{kindLabel(model.kind)}</Badge>
            </div>
            <p className="text-sm text-muted">
              {player?.displayName}
              {player?.faction ? ` · ${player.faction}` : ""}
            </p>
            <p className="text-sm leading-relaxed text-fg">{model.description}</p>
          </div>
        </article>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="ghost" disabled={busy} onClick={() => decide("rejected")}>
          Reject
        </Button>
        <Button disabled={busy} onClick={() => decide("approved")}>
          Approve
        </Button>
      </div>
      {last ? (
        <button
          type="button"
          className="h-11 text-sm text-muted"
          onClick={() =>
            act(() => decideModel({ data: { id: last, status: "pending", note: "" } }), refresh, "Back in the queue")
          }
        >
          Undo last decision
        </button>
      ) : null}
    </div>
  );
}

function AddModel({
  open,
  onOpenChange,
  desk,
  event,
  refresh,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  desk: Desk;
  event: DeskEvent;
  refresh: () => void;
}) {
  const [playerId, setPlayerId] = useState(desk.players[0]?.id ?? "");
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"3d-print" | "kitbash">("3d-print");
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [eventId, setEventId] = useState(event.id);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const files = useRef<HTMLInputElement>(null);
  const upcoming = desk.events.filter((item) => item.status === "upcoming");

  useEffect(() => {
    if (!open) return;
    const match = desk.events.find((item) => item.id === event.id && item.status === "upcoming");
    const first = desk.events.find((item) => item.status === "upcoming");
    setEventId(match?.id ?? first?.id ?? "");
  }, [open, event.id, event.status, desk.events]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="New submission">
      <form
        className="space-y-3"
        onSubmit={async (submit) => {
          submit.preventDefault();
          setBusy(true);
          const saved = await act(
            () =>
              addModel({
                data: { playerId, eventId, name, kind, description, photos },
              }),
            refresh,
            "Added to the queue",
          );
          setBusy(false);
          if (saved) {
            setName("");
            setDescription("");
            setPhotos([]);
            onOpenChange(false);
          }
        }}
      >
        <label className="block text-sm font-medium text-muted">
          Player
          <select
            value={playerId}
            onChange={(input) => setPlayerId(input.target.value)}
            className="mt-1.5 h-11 w-full rounded-xl border border-line bg-bg px-3 text-fg"
          >
            {desk.players.map((player) => (
              <option key={player.id} value={player.id}>
                {player.displayName}
              </option>
            ))}
          </select>
        </label>
        <Field label="Model name" value={name} onChange={(input) => setName(input.target.value)} required />
        <div className="flex gap-2">
          <Button type="button" variant={kind === "3d-print" ? "quiet" : "ghost"} onClick={() => setKind("3d-print")}>
            3D print
          </Button>
          <Button type="button" variant={kind === "kitbash" ? "quiet" : "ghost"} onClick={() => setKind("kitbash")}>
            Kitbash
          </Button>
        </div>
        <Field label="Notes" value={description} onChange={(input) => setDescription(input.target.value)} />
        <label className="block text-sm font-medium text-muted">
          Tournament
          <select
            value={eventId}
            onChange={(input) => setEventId(input.target.value)}
            className="mt-1.5 h-11 w-full rounded-xl border border-line bg-bg px-3 text-fg"
            required
          >
            {upcoming.length === 0 ? <option value="">No upcoming tournaments</option> : null}
            {upcoming.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
                {item.startsOn ? ` · ${formatDay(item.startsOn)}` : ""}
              </option>
            ))}
          </select>
        </label>
        <div>
          <input
            ref={files}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={(input) => {
              const picked = [...(input.target.files ?? [])];
              input.target.value = "";
              void addPhotos(picked, photos, setPhotos, setReading);
            }}
          />
          <Button type="button" variant="ghost" disabled={reading || photos.length >= 4} onClick={() => files.current?.click()}>
            {reading ? "Reading photos" : "Add photos"}
          </Button>
          <p className="mt-2 text-sm text-subtle">Up to 4. Camera or camera roll.</p>
          {photos.length ? (
            <div className="mt-3 flex gap-2 overflow-x-auto">
              {photos.map((src, index) => (
                <div key={src.slice(-24) + index} className="relative size-20 shrink-0">
                  <img src={src} alt="" className="h-full w-full rounded-xl object-cover" />
                  <button
                    type="button"
                    className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-bg/80 text-xs text-fg"
                    onClick={() => setPhotos((current) => current.filter((_, item) => item !== index))}
                  >
                    x
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </div>
        <Button type="submit" disabled={busy || reading || !eventId} className="w-full">
          Add to queue
        </Button>
      </form>
    </Sheet>
  );
}

async function addPhotos(
  files: File[],
  current: string[],
  setPhotos: (photos: string[]) => void,
  setReading: (reading: boolean) => void,
) {
  const room = 4 - current.length;
  if (room <= 0) {
    toast("4 photos is the limit");
    return;
  }
  const picked = files.slice(0, room);
  if (files.length > room) toast("Only 4 photos per model");
  setReading(true);
  try {
    const next: string[] = [];
    for (const file of picked) next.push(await shrinkPhoto(file));
    setPhotos([...current, ...next]);
  } catch (error) {
    toast(error instanceof Error ? error.message : "Could not read that photo");
  }
  setReading(false);
}

async function shrinkPhoto(file: File) {
  if (!file.type.startsWith("image/")) throw new Error("Choose a photo");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("That photo could not be read. Try a JPEG.");
  }
  const draw = (max: number, quality: number) => {
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("That photo could not be read");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", quality);
  };
  let url = draw(960, 0.72);
  if (url.length > 400_000) url = draw(720, 0.55);
  bitmap.close();
  if (url.length > 400_000) throw new Error("That photo is too large");
  return url;
}
