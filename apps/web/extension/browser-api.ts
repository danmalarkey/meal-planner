interface Tab {
  id?: number;
  url?: string;
  windowId?: number;
}

interface ExtensionMessageSender {
  id?: string;
  url?: string;
  tab?: Tab;
  frameId?: number;
}

interface StorageArea {
  get(keys: string | null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

interface BrowserExtensionApi {
  action: { onClicked: { addListener(listener: (tab: Tab) => void): void } };
  tabs: {
    query(options: { active?: boolean; currentWindow?: boolean; windowId?: number; url?: string[] }): Promise<Tab[]>;
    create(options: { url: string }): Promise<unknown>;
    sendMessage<T>(tabId: number, message: unknown, options?: { frameId: number }): Promise<T>;
    onActivated: { addListener(listener: (info: { tabId: number; windowId: number }) => void): void };
    onUpdated: { addListener(listener: (tabId: number, info: { status?: string; url?: string }) => void): void };
    onRemoved: { addListener(listener: (tabId: number) => void): void };
  };
  scripting: {
    executeScript<T = unknown>(options: {
      target: { tabId: number };
    } & ({ func: () => T } | { files: string[] })): Promise<Array<{ result?: T }>>;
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
  permissions: {
    contains(permissions: { origins: string[] }): Promise<boolean>;
    request(permissions: { origins: string[] }): Promise<boolean>;
  };
  runtime: {
    id: string;
    getURL(path: string): string;
    onInstalled: { addListener(listener: (details: { reason: string }) => void): void };
    sendMessage<T>(message: unknown): Promise<T>;
    onMessage: {
      addListener(listener: (message: unknown, sender: ExtensionMessageSender, respond: (value: unknown) => void) => true | void): void;
    };
  };
}

const extensionGlobal = globalThis as typeof globalThis & {
  browser?: BrowserExtensionApi;
  chrome?: BrowserExtensionApi;
};

export const extension = (extensionGlobal.browser ?? extensionGlobal.chrome)!;
