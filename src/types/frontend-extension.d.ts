declare module '../frontend-extension/index.js' {
  export interface StVaultAdapter {
    getHeaders?: () => Record<string, string>;
    getWorldInfo?: () => {
      charLore: Array<{ name: string; extraBooks: string[] }>;
      globalSelect: string[];
    };
    saveSettingsDebounced?: () => void;
    refreshLists?: () => Promise<void>;
    getExternalThumbnailUrl?: (filename: string) => string;
    onVaultMutated?: (meta: unknown) => void;
  }

  export function mountStVaultExtension(options?: {
    containerSelector?: string;
    handleDrawerToggle?: boolean;
    adapter?: StVaultAdapter;
  }): {
    rootEl: HTMLElement;
    refreshSummary: () => Promise<void>;
    openVaultModal: () => void;
    closeVaultModal: () => void;
  } | null;
}

declare module '../frontend-extension/style.css';
