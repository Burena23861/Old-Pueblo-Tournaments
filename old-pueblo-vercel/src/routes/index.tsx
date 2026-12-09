import { createFileRoute } from "@tanstack/react-router";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { Console } from "@/components/console";
import { Landing } from "@/components/landing";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  const { user, isPending } = useCurrentUserState();
  if (user) return <Console />;
  return <Landing pending={isPending} />;
}
