import { create } from "zustand";
import { persist } from "zustand/middleware";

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

export const useProfileStore = create<ProfileState>()(
  persist(
    (set) => ({
      profile: null,
      setProfile: (profile) => set({ profile }),
      clearProfile: () => set({ profile: null }),
    }),
    { name: "openwood_profile" },
  ),
);
