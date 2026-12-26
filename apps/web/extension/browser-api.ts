interface Tab {
  id?: number;
  url?: string;
  windowId?: number;
}

interface StorageArea {
  get(keys: string | null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

interface BrowserExtensionApi {
  action: { onClicked: { addListener(listener: (tab: Tab) => void): void } };
  tabs: {
    query(options: { active: boolean; currentWindow?: boolean; windowId?: number }): Promise<Tab[]>;
    create(options: { url: string }): Promise<unknown>;
    onActivated: { addListener(listener: (info: { tabId: number; windowId: number }) => void): void };
    onUpdated: { addListener(listener: (tabId: number, info: { status?: string; url?: string }) => void): void };
    onRemoved: { addListener(listener: (tabId: number) => void): void };
  };
  scripting: {
    executeScript<T>(options: {
      target: { tabId: number };
      func: () => T;
    }): Promise<Array<{ result?: T }>>;
  };
  sidePanel: { open(options: { windowId: number }): Promise<void> };
  windows: {
    getCurrent(): Promise<{ id?: number }>;
  };
  storage: {
    local: StorageArea;
    session: StorageArea;
    onChanged: { addListener(listener: (changes: Record<string, unknown>, area: string) => void): void };
  };
  runtime: {
    getURL(path: string): string;
    onInstalled: { addListener(listener: (details: { reason: string }) => void): void };
  };
}

const extensionGlobal = globalThis as typeof globalThis & {
  browser?: BrowserExtensionApi;
  chrome?: BrowserExtensionApi;
};

export const extension = (extensionGlobal.browser ?? extensionGlobal.chrome)!;
