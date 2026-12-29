export interface WorldInfoState {
  charLore: Array<{ name: string; extraBooks: string[] }>;
  globalSelect: string[];
}

export interface DemoSnapshot {
  userRoot: string;
  characters: string[];
  worlds: string[];
  vaultCharacters: string[];
  vaultWorlds: string[];
  groups: string[];
  chats: string[];
  worldInfo: WorldInfoState;
  vaultIndex: {
    version?: number;
    characters?: Record<
      string,
      {
        originalFilename: string;
        displayName: string;
        linkedWorlds: string[];
        charLoreBackup?: { name: string; extraBooks: string[] } | null;
      }
    >;
    worlds?: Record<
      string,
      {
        originalFilename: string;
        displayName: string;
      }
    >;
  };
}
