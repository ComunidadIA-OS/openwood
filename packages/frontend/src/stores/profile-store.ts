import { create } from "zustand";

export type Profile = {
  userName: string;
  workshopName: string;
  phone: string;
  email: string;
  address: string;
  logo: string;
};

type ProfileState = {
  profile: Profile | null;
  setProfile: (profile: Profile) => void;
  clearProfile: () => void;
};

export const useProfileStore = create<ProfileState>()((set) => ({
  profile: null,
  setProfile: (profile) => set({ profile }),
  clearProfile: () => set({ profile: null }),
}));
