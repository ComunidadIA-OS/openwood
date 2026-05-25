import { create } from "zustand";

export type FlowProject = {
  id: string;
  name: string;
  description: string;
  clientId: string;
  clientName: string;
};

export type FlowPhoto = {
  dataUrl: string;
  name: string;
  size: number;
  imagenId?: number;
};

type FlowState = {
  project: FlowProject | null;
  photo: FlowPhoto | null;
  setProject: (project: FlowProject) => void;
  setPhoto: (photo: FlowPhoto | null) => void;
  reset: () => void;
};

export const useFlowStore = create<FlowState>((set) => ({
  project: null,
  photo: null,
  setProject: (project) => set({ project }),
  setPhoto: (photo) => set({ photo }),
  reset: () => set({ project: null, photo: null }),
}));
