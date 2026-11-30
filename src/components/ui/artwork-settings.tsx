"use client";

import { createContext, useContext, useState } from "react";

import { DEFAULT_SONG_ARTWORK } from "@/lib/music/default-artwork";

interface ArtworkSettingsContextValue {
  defaultArtworkUrl: string;
  setDefaultArtworkUrl: (url: string) => void;
}

const ArtworkSettingsContext = createContext<ArtworkSettingsContextValue>({
  defaultArtworkUrl: DEFAULT_SONG_ARTWORK,
  setDefaultArtworkUrl: () => {},
});

export function ArtworkSettingsProvider({
  children,
  initialDefaultArtworkUrl,
}: {
  children: React.ReactNode;
  initialDefaultArtworkUrl: string;
}) {
  const [defaultArtworkUrl, setDefaultArtworkUrl] = useState(initialDefaultArtworkUrl);

  return (
    <ArtworkSettingsContext.Provider value={{ defaultArtworkUrl, setDefaultArtworkUrl }}>
      {children}
    </ArtworkSettingsContext.Provider>
  );
}

export function useArtworkSettings() {
  return useContext(ArtworkSettingsContext);
}
