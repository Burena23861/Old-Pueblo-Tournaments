import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth/client";
import { Mark } from "@/components/mark";
import { Button, Field } from "@/components/ui";

export function BootScreen() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-end px-6 py-16">
      <Mark className="size-24" />
      <p className="mt-6 text-sm font-medium tracking-wide text-muted">Tucson floor desk</p>
      <h1 className="mt-3 font-display text-5xl leading-none text-fg">Old Pueblo</h1>
      <p className="mt-4 text-muted">Opening the desk</p>
    </main>
  );
}

export function Landing({ pending = false }: { pending?: boolean }) {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onEmail(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }
    setBusy(true);
    const result =
      mode === "up"
        ? await authClient.signUp.email({
            email,
            password,
            name: name.trim() || "Organizer",
            callbackURL: "/",
          })
        : await authClient.signIn.email({ email, password, callbackURL: "/" });
    setBusy(false);
    if (result.error) setError(result.error.message ?? "Could not sign in");
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 py-12">
      <Mark className="size-36" />
      <p className="mt-6 text-sm font-medium tracking-wide text-muted">Tucson floor desk</p>
      <h1 className="mt-3 font-display text-5xl leading-none text-fg">Old Pueblo</h1>
      <p className="mt-4 text-base leading-relaxed text-muted">
        Approve a model once, keep one round clock for the room, and remember who the floor needs to watch.
      </p>
      <dl className="mt-8 divide-y divide-line border-y border-line">
        {[
          ["Proxy vault", "Swipe a print or kitbash. Approved models stay on that player's gallery."],
          ["Round clock", "A master timer, a cast view for the venue TVs, and chess clocks for slow tables."],
          ["Player dossier", "Wins, drops, and cards carry across every Old Pueblo event."],
        ].map(([title, copy]) => (
          <div key={title} className="py-4">
            <dt className="font-medium text-fg">{title}</dt>
            <dd className="mt-1 text-sm leading-relaxed text-muted">{copy}</dd>
          </div>
        ))}
      </dl>
      {/* Google and X sign-in ran through Grok's sign-in service, which only works on Grok.
          Off Grok, organizers sign in with email and password. */}
      {pending ? <p className="mt-8 text-sm text-muted">Opening the desk</p> : null}
      {pending ? null : (
        <form onSubmit={onEmail} className="mt-6 space-y-3">
          <div className="flex gap-2">
            <Button type="button" variant={mode === "in" ? "quiet" : "ghost"} onClick={() => setMode("in")}>
              Sign in
            </Button>
            <Button type="button" variant={mode === "up" ? "quiet" : "ghost"} onClick={() => setMode("up")}>
              Create account
            </Button>
          </div>
          {mode === "up" ? (
            <Field label="Name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" />
          ) : null}
          <Field
            label="Email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
          />
          <Field
            label="Password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={mode === "up" ? "new-password" : "current-password"}
            required
          />
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          <Button type="submit" variant="ghost" disabled={busy} className="w-full">
            {busy ? "Working" : mode === "up" ? "Create organizer account" : "Sign in with email"}
          </Button>
        </form>
      )}
    </main>
  );
}
