import { create } from "zustand";
import type { TabId } from "@/lib/opt/types";

type DeskUi = {
  tab: TabId;
  eventId: string | null;
  vaultEventId: string | null;
  vaultModelId: string | null;
  setTab: (tab: TabId) => void;
  setEventId: (eventId: string) => void;
  openProxy: (eventId: string, modelId: string | null) => void;
  clearVault: () => void;
};

export const useDeskUi = create<DeskUi>((set) => ({
  tab: "floor",
  eventId: null,
  vaultEventId: null,
  vaultModelId: null,
  setTab: (tab) => set({ tab }),
  setEventId: (eventId) => set({ eventId }),
  openProxy: (eventId, modelId) => set({ tab: "vault", vaultEventId: eventId, vaultModelId: modelId }),
  clearVault: () => set({ vaultEventId: null, vaultModelId: null }),
}));
