import { toast } from "sonner";

export async function act<T>(work: () => Promise<T>, refresh: () => void, ok?: string) {
  try {
    const result = await work();
    refresh();
    if (ok) toast(ok);
    return result;
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "That didn't save");
    return undefined;
  }
}
