import type { DeckPage } from "./types";

const PREVIEW_KEY = "desktop-macro-pad.preview-page.v1";
const PREVIEW_CHANNEL_NAME = "desktop-macro-pad.preview";

type PreviewMessage = {
  type: "updated";
};

function getPreviewChannel() {
  if (typeof BroadcastChannel === "undefined") {
    return null;
  }

  return new BroadcastChannel(PREVIEW_CHANNEL_NAME);
}

export function loadPreviewPage() {
  const stored = window.localStorage.getItem(PREVIEW_KEY);
  if (!stored) {
    return null;
  }

  try {
    return JSON.parse(stored) as DeckPage;
  } catch {
    return null;
  }
}

export function savePreviewPage(page: DeckPage) {
  window.localStorage.setItem(PREVIEW_KEY, JSON.stringify(page));
  const channel = getPreviewChannel();
  channel?.postMessage({ type: "updated" } satisfies PreviewMessage);
  channel?.close();
}

export function clearPreviewPage() {
  window.localStorage.removeItem(PREVIEW_KEY);
  const channel = getPreviewChannel();
  channel?.postMessage({ type: "updated" } satisfies PreviewMessage);
  channel?.close();
}

export function subscribePreviewChanges(listener: () => void) {
  const channel = getPreviewChannel();

  const handleStorage = (event: StorageEvent) => {
    if (event.key === PREVIEW_KEY) {
      listener();
    }
  };

  const handleVisibility = () => {
    if (!document.hidden) {
      listener();
    }
  };

  const handleChannel = () => {
    listener();
  };

  window.addEventListener("storage", handleStorage);
  window.addEventListener("focus", listener);
  document.addEventListener("visibilitychange", handleVisibility);
  channel?.addEventListener("message", handleChannel);

  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener("focus", listener);
    document.removeEventListener("visibilitychange", handleVisibility);
    channel?.removeEventListener("message", handleChannel);
    channel?.close();
  };
}
