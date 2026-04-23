import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  BUTTON_ICON_IDS,
  ButtonIcon,
  isCustomButtonIconSource,
  normalizeButtonIconId,
} from "../components/ButtonIcon";
import { useDeckState } from "../hooks/useDeckState";
import { useServerManager } from "../hooks/useServerManager";
import { useServerSettings } from "../hooks/useServerSettings";
import { logRuntimeEvent } from "../lib/runtimeLog";
import { createButton, createNoteButton, getNextButtonGrid, trySetButtonGrid } from "../lib/deckState";
import type {
  ActionType,
  DeckAction,
  DeckButton,
  DeckPage,
  ServerDefinition,
  ServerOperation,
  ServerState,
} from "../lib/types";

const actionOptions: { value: ActionType; label: string }[] = [
  { value: "note", label: "메모" },
  { value: "launchApp", label: "앱 실행" },
  { value: "openUrl", label: "URL 열기" },
  { value: "openPath", label: "경로 열기" },
  { value: "runPowerShell", label: "PowerShell 실행" },
  { value: "serverAction", label: "서버 제어" },
];

const serverOperations: { value: ServerOperation; label: string }[] = [
  { value: "start", label: "시작" },
  { value: "stop", label: "중지" },
  { value: "restart", label: "재시작" },
];

const EDITOR_GRID_GAP = 14;
const ICON_UPLOAD_SIZE = 192;
const AUTOSAVE_DELAY_MS = 280;
const ACCENT_SWATCHES = [
  "#ff7d4d",
  "#ff9f6e",
  "#f5d56d",
  "#d8f279",
  "#56f29d",
  "#78f3d2",
  "#87f4ff",
  "#69afff",
  "#94a8ff",
  "#7d7cff",
  "#b492ff",
  "#d88cff",
  "#ff6a92",
  "#ff8fb1",
  "#ff7058",
  "#b7becd",
];

type EditorInteraction =
  | {
      mode: "move";
      buttonId: string;
      startGrid: DeckButton["grid"];
      pointerOffsetX: number;
      pointerOffsetY: number;
    }
  | {
      mode: "resize";
      buttonId: string;
      startGrid: DeckButton["grid"];
    };

function buildTileStyle(accent: string) {
  const glow = 0;
  const alpha = glow / 180;
  return {
    "--tile-accent": accent,
    "--tile-glow-shadow": `0 0 0 0 rgba(0, 0, 0, ${alpha})`,
    "--icon-tint-color": accent,
    "--icon-glow-filter": "none",
  } as CSSProperties;
}

function hexToRgb(hex: string) {
  const normalized = hex.replace("#", "");
  const expanded =
    normalized.length === 3
      ? normalized
          .split("")
          .map((character) => `${character}${character}`)
          .join("")
      : normalized;

  const value = Number.parseInt(expanded, 16);
  if (Number.isNaN(value) || expanded.length !== 6) {
    return { r: 255, g: 125, b: 77 };
  }

  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255,
  };
}

function buildGlowShadow(accent: string, glow: number) {
  const amount = Math.max(0, Math.min(100, glow || 0));
  if (amount === 0) {
    return "0 0 0 0 rgba(0, 0, 0, 0)";
  }

  const { r, g, b } = hexToRgb(accent);
  const blur = 18 + amount * 0.48;
  const spread = Math.max(0, amount * 0.06);
  const alpha = 0.08 + amount * 0.0042;
  return `0 0 ${blur}px ${spread}px rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function resolveGlowColor(accent: string, color: string | undefined) {
  return !color || color === "auto" ? accent : normalizeHexColor(color);
}

function resolveIconColor(accent: string, color: string | undefined) {
  if (!color || color === "auto") {
    return accent;
  }

  return isValidHexColor(color) ? normalizeHexColor(color) : accent;
}

function buildIconGlowFilter(glowColor: string, glow: number) {
  const amount = Math.max(0, Math.min(100, glow || 0));
  if (amount === 0) {
    return "none";
  }

  const { r, g, b } = hexToRgb(glowColor);
  const blur = 3 + amount * 0.14;
  const alpha = 0.16 + amount * 0.0036;
  const outerBlur = blur + 3;
  return `drop-shadow(0 0 ${blur}px rgba(${r}, ${g}, ${b}, ${alpha})) drop-shadow(0 0 ${outerBlur}px rgba(${r}, ${g}, ${b}, ${alpha * 0.72}))`;
}

function buildTileStyleWithGlow(button: DeckButton) {
  const glowColor = resolveGlowColor(button.accent, button.glowColor);
  const iconColor = resolveIconColor(button.accent, button.iconGlowColor);
  return {
    "--tile-accent": button.accent,
    "--tile-glow-shadow": buildGlowShadow(glowColor, button.glow),
    "--icon-tint-color": iconColor,
    "--icon-glow-filter": buildIconGlowFilter(iconColor, button.iconGlow ?? 0),
  } as CSSProperties;
}

function buildGridPlacementStyle(button: DeckButton, cellSize: number, gap: number) {
  const widthPx = button.grid.w * cellSize + (button.grid.w - 1) * gap;
  const heightPx = button.grid.h * cellSize + (button.grid.h - 1) * gap;
  return {
    gridColumn: `${button.grid.x + 1} / span ${button.grid.w}`,
    gridRow: `${button.grid.y + 1} / span ${button.grid.h}`,
    "--tile-width-px": `${widthPx}px`,
    "--tile-height-px": `${heightPx}px`,
    "--tile-min-px": `${Math.min(widthPx, heightPx)}px`,
  } as CSSProperties;
}

function buildNoteLabelStyle(button: DeckButton) {
  const position = button.notePosition ?? "top-left";
  const [vertical, horizontal] = position.split("-") as ["top" | "center" | "bottom", "left" | "center" | "right"];

  const justifyContent =
    vertical === "top" ? "flex-start" : vertical === "center" ? "center" : "flex-end";
  const alignItems =
    horizontal === "left" ? "flex-start" : horizontal === "center" ? "center" : "flex-end";
  const textAlign = horizontal === "left" ? "left" : horizontal === "center" ? "center" : "right";

  return {
    justifyContent,
    alignItems,
    textAlign,
  } as CSSProperties;
}

function getButtonBadge(button: DeckButton) {
  if (button.action.type === "serverAction") {
    return "서버";
  }

  if (button.action.type === "note") {
    return "MEMO";
  }

  return "APP";
}

function getServerStateClass(state?: ServerState) {
  switch (state) {
    case "running":
      return "running";
    case "starting":
      return "starting";
    case "error":
      return "error";
    case "stopped":
      return "stopped";
    default:
      return "unknown";
  }
}

function growTextarea(target: HTMLTextAreaElement) {
  target.style.height = "0px";
  target.style.height = `${target.scrollHeight}px`;
}

function createServerDraft(buttonId: string, buttonLabel: string): ServerDefinition {
  return {
    id: `server-${buttonId}`,
    name: buttonLabel || "새 서버",
    description: "",
    workingDirectory: "",
    startScriptPath: "",
    startArguments: "",
    stopScriptPath: "",
    stopArguments: "",
    port: null,
    healthUrl: "",
    browserUrl: "",
    pidFilePath: "",
    logPaths: [],
  };
}

function cloneValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function isValidHexColor(value: string) {
  return /^#?[0-9a-fA-F]{6}$/.test(value.trim());
}

function normalizeHexColor(value: string) {
  const trimmed = value.trim();
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  return withHash.slice(0, 7).toLowerCase();
}

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("이미지 파일을 읽지 못했습니다."));
    reader.readAsDataURL(file);
  });
}

function loadImage(source: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("이미지를 불러오지 못했습니다."));
    image.src = source;
  });
}

async function createButtonIconDataUrl(file: File) {
  const source = await readFileAsDataUrl(file);
  const image = await loadImage(source);
  const canvas = document.createElement("canvas");
  const size = ICON_UPLOAD_SIZE;
  canvas.width = size;
  canvas.height = size;

  const context = canvas.getContext("2d");
  if (!context) {
    return source;
  }

  context.clearRect(0, 0, size, size);

  const scale = Math.min(size / image.width, size / image.height);
  const drawWidth = Math.max(1, Math.round(image.width * scale));
  const drawHeight = Math.max(1, Math.round(image.height * scale));
  const offsetX = Math.round((size - drawWidth) / 2);
  const offsetY = Math.round((size - drawHeight) / 2);

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, offsetX, offsetY, drawWidth, drawHeight);

  return canvas.toDataURL("image/png");
}

type DraftSnapshot = {
  page: DeckPage;
  servers: ServerDefinition[];
};

function normalizeDraftSnapshot(page: DeckPage, servers: ServerDefinition[]): DraftSnapshot {
  const normalizedServers = servers.map((server) => ({
    ...server,
    name: server.name.trim() || "새 서버",
  }));

  const normalizedButtons = page.buttons.map((button) => {
    if (button.action.type !== "serverAction") {
      return button;
    }

    const linkedServer =
      normalizedServers.find((server) => server.id === button.action.serverId) ??
      createServerDraft(button.id, button.label);

    return {
      ...button,
      action: {
        ...button.action,
        target: linkedServer.name,
        serverId: linkedServer.id,
        serverOperation: serverOperations.some(
          (operation) => operation.value === button.action.serverOperation,
        )
          ? button.action.serverOperation
          : "start",
      },
    };
  });

  return {
    page: {
      ...page,
      buttons: normalizedButtons,
    },
    servers: normalizedServers,
  };
}

export default function OptionsView() {
  const currentWindow = useMemo(() => getCurrentWindow(), []);
  const {
    activePage,
    updatePage,
  } = useDeckState();
  const { settings, loading: settingsLoading } = useServerSettings();
  const {
    servers,
    snapshots,
    loading,
    ready: serversReady,
    error,
    busyServerId,
    refreshStatuses,
    runServerAction,
    saveServers,
  } = useServerManager(settings.configPath);
  const [draftPage, setDraftPage] = useState<DeckPage>(() => cloneValue(activePage));
  const [draftServers, setDraftServers] = useState<ServerDefinition[]>([]);
  const [selectedButtonId, setSelectedButtonId] = useState(activePage.buttons[0]?.id ?? "");
  const [editorInteraction, setEditorInteraction] = useState<EditorInteraction | null>(null);
  const [editorViewport, setEditorViewport] = useState({ width: 0, height: 0 });
  const [isSaving, setIsSaving] = useState(false);
  const [accentInput, setAccentInput] = useState("#ff7d4d");
  const [isCloseDialogOpen, setIsCloseDialogOpen] = useState(false);
  const editorGridRef = useRef<HTMLDivElement | null>(null);
  const editorShellRef = useRef<HTMLDivElement | null>(null);
  const iconFileInputRef = useRef<HTMLInputElement | null>(null);
  const draftPageRef = useRef<DeckPage>(cloneValue(activePage));
  const draftServersRef = useRef<ServerDefinition[]>([]);
  const activePageRef = useRef<DeckPage>(cloneValue(activePage));
  const serversStateRef = useRef<ServerDefinition[]>(cloneValue(servers));
  const openedSnapshotRef = useRef<DraftSnapshot | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);
  const saveLoopPromiseRef = useRef<Promise<void> | null>(null);
  const latestDraftRevisionRef = useRef(0);
  const persistedRevisionRef = useRef(0);
  const skipNextDraftAutosaveRef = useRef(false);
  const sessionInitializedRef = useRef(false);
  const hasSessionChangesRef = useRef(false);
  const closeInProgressRef = useRef(false);
  const settingsLoadingRef = useRef(settingsLoading);
  const serversReadyRef = useRef(serversReady);
  const activePageSignature = JSON.stringify(activePage);
  const serversSignature = JSON.stringify(servers);

  useEffect(() => {
    activePageRef.current = cloneValue(activePage);
  }, [activePageSignature, activePage]);

  useEffect(() => {
    serversStateRef.current = cloneValue(servers);
  }, [serversSignature, servers]);

  useEffect(() => {
    settingsLoadingRef.current = settingsLoading;
    serversReadyRef.current = serversReady;
  }, [serversReady, settingsLoading]);

  const applyDraftSnapshot = (snapshot: DraftSnapshot) => {
    const nextPage = cloneValue(snapshot.page);
    const nextServers = cloneValue(snapshot.servers);

    skipNextDraftAutosaveRef.current = true;
    draftPageRef.current = nextPage;
    draftServersRef.current = nextServers;
    setDraftPage(nextPage);
    setDraftServers(nextServers);
  };

  const initializeEditSession = () => {
    if (settingsLoadingRef.current || !serversReadyRef.current) {
      void logRuntimeEvent(
        "options_view",
        `initialize_edit_session_skipped settings_loading=${settingsLoadingRef.current} servers_ready=${serversReadyRef.current}`,
      );
      return false;
    }

    const nextSnapshot = {
      page: cloneValue(activePageRef.current),
      servers: cloneValue(serversStateRef.current),
    };

    openedSnapshotRef.current = nextSnapshot;
    latestDraftRevisionRef.current = 0;
    persistedRevisionRef.current = 0;
    hasSessionChangesRef.current = false;
    sessionInitializedRef.current = true;
    applyDraftSnapshot(nextSnapshot);
    void logRuntimeEvent(
      "options_view",
      `initialize_edit_session page_id=${nextSnapshot.page.id} button_count=${nextSnapshot.page.buttons.length} server_count=${nextSnapshot.servers.length}`,
    );
    return true;
  };

  useEffect(() => {
    setSelectedButtonId((current) =>
      draftPage.buttons.some((button) => button.id === current)
        ? current
        : draftPage.buttons[0]?.id ?? "",
    );
  }, [draftPage.buttons]);

  useEffect(() => {
    const nextPage = cloneValue(draftPage);
    const nextServers = cloneValue(draftServers);

    draftPageRef.current = nextPage;
    draftServersRef.current = nextServers;

    if (!sessionInitializedRef.current) {
      return;
    }

    if (skipNextDraftAutosaveRef.current) {
      skipNextDraftAutosaveRef.current = false;
      return;
    }

    latestDraftRevisionRef.current += 1;
    hasSessionChangesRef.current = true;

    if (autosaveTimerRef.current) {
      return;
    }

    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null;
      void runSaveLoop().catch((saveError) => {
        console.error("자동 저장에 실패했습니다.", saveError);
      });
    }, AUTOSAVE_DELAY_MS);
  }, [draftPage, draftServers]);

  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
      }
    };
  }, []);

  const runSaveLoop = () => {
    if (saveLoopPromiseRef.current) {
      void logRuntimeEvent("options_view", "run_save_loop_join_existing");
      return saveLoopPromiseRef.current;
    }

    const savePromise = (async () => {
      setIsSaving(true);
      await logRuntimeEvent(
        "options_view",
        `run_save_loop_start persisted_revision=${persistedRevisionRef.current} latest_revision=${latestDraftRevisionRef.current}`,
      );

      try {
        while (persistedRevisionRef.current < latestDraftRevisionRef.current) {
          const revision = latestDraftRevisionRef.current;
          const snapshot = normalizeDraftSnapshot(
            cloneValue(draftPageRef.current),
            cloneValue(draftServersRef.current),
          );
          await logRuntimeEvent(
            "options_view",
            `run_save_loop_iteration revision=${revision} page_id=${snapshot.page.id} button_count=${snapshot.page.buttons.length} server_count=${snapshot.servers.length}`,
          );

          await saveServers(snapshot.servers);

          if (revision !== latestDraftRevisionRef.current) {
            await logRuntimeEvent(
              "options_view",
              `run_save_loop_revision_superseded revision=${revision} latest_revision=${latestDraftRevisionRef.current}`,
            );
            continue;
          }

          updatePage(snapshot.page.id, snapshot.page);
          persistedRevisionRef.current = revision;
          await logRuntimeEvent(
            "options_view",
            `run_save_loop_iteration_complete revision=${revision}`,
          );
        }
        await logRuntimeEvent(
          "options_view",
          `run_save_loop_complete persisted_revision=${persistedRevisionRef.current}`,
        );
      } catch (error) {
        await logRuntimeEvent(
          "options_view",
          `run_save_loop_failed error=${String(error)}`,
        );
        throw error;
      } finally {
        saveLoopPromiseRef.current = null;
        setIsSaving(false);
      }
    })();

    saveLoopPromiseRef.current = savePromise;
    return savePromise;
  };

  const flushAutosave = async () => {
    await logRuntimeEvent(
      "options_view",
      `flush_autosave requested timer_active=${Boolean(autosaveTimerRef.current)} persisted_revision=${persistedRevisionRef.current} latest_revision=${latestDraftRevisionRef.current}`,
    );
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }

    if (persistedRevisionRef.current < latestDraftRevisionRef.current) {
      await runSaveLoop();
      return;
    }

    if (saveLoopPromiseRef.current) {
      await saveLoopPromiseRef.current;
    }
  };

  const hideOptionsWindow = async () => {
    await logRuntimeEvent("options_view", "hide_options_window_start");
    closeInProgressRef.current = true;
    setIsCloseDialogOpen(false);
    sessionInitializedRef.current = false;
    try {
      await currentWindow.hide();
      await logRuntimeEvent("options_view", "hide_options_window_complete");
    } finally {
      closeInProgressRef.current = false;
    }
  };

  const restoreOpenedState = async () => {
    const openedSnapshot = openedSnapshotRef.current;
    if (!openedSnapshot) {
      return;
    }

    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }

    if (saveLoopPromiseRef.current) {
      await saveLoopPromiseRef.current.catch((saveError) => {
        console.error("기존 저장 완료 대기 중 오류가 발생했습니다.", saveError);
      });
    }

    const restoredSnapshot = {
      page: cloneValue(openedSnapshot.page),
      servers: cloneValue(openedSnapshot.servers),
    };
    const restoreRevision = latestDraftRevisionRef.current + 1;
    await logRuntimeEvent(
      "options_view",
      `restore_opened_state revision=${restoreRevision} page_id=${restoredSnapshot.page.id} server_count=${restoredSnapshot.servers.length}`,
    );

    latestDraftRevisionRef.current = restoreRevision;
    applyDraftSnapshot(restoredSnapshot);
    setIsSaving(true);

    try {
      await saveServers(restoredSnapshot.servers);
      updatePage(restoredSnapshot.page.id, restoredSnapshot.page);
      persistedRevisionRef.current = restoreRevision;
      hasSessionChangesRef.current = false;
    } finally {
      setIsSaving(false);
    }
  };

  useEffect(() => {
    if (!sessionInitializedRef.current) {
      initializeEditSession();
    }
  }, [activePageSignature, serversSignature, serversReady, settingsLoading]);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let unlistenFocus: (() => void) | null = null;

    void currentWindow.onFocusChanged(({ payload: focused }) => {
      if (!focused || sessionInitializedRef.current) {
        return;
      }

      initializeEditSession();
    }).then((dispose) => {
      unlistenFocus = dispose;
    });

    void currentWindow.onCloseRequested(async (event) => {
      event.preventDefault();
      await logRuntimeEvent(
        "options_view",
        `close_requested in_progress=${closeInProgressRef.current} timer_active=${Boolean(
          autosaveTimerRef.current,
        )} save_loop_active=${Boolean(saveLoopPromiseRef.current)} session_changes=${hasSessionChangesRef.current}`,
      );

      if (closeInProgressRef.current) {
        return;
      }

      if (
        autosaveTimerRef.current ||
        saveLoopPromiseRef.current ||
        hasSessionChangesRef.current
      ) {
        setIsCloseDialogOpen(true);
        return;
      }

      sessionInitializedRef.current = false;
      await currentWindow.hide();
    }).then((dispose) => {
      unlisten = dispose;
    });

    return () => {
      unlistenFocus?.();
      unlisten?.();
    };
  }, [currentWindow]);

  const handleCloseKeep = async () => {
    await logRuntimeEvent("options_view", "handle_close_keep");
    await flushAutosave();
    openedSnapshotRef.current = {
      page: cloneValue(draftPageRef.current),
      servers: cloneValue(draftServersRef.current),
    };
    hasSessionChangesRef.current = false;
    await hideOptionsWindow();
  };

  const handleCloseDiscard = async () => {
    await logRuntimeEvent("options_view", "handle_close_discard");
    await restoreOpenedState();
    await hideOptionsWindow();
  };

  const handleCloseCancel = () => {
    void logRuntimeEvent("options_view", "handle_close_cancel");
    setIsCloseDialogOpen(false);
  };

  const selectedButton = useMemo(
    () =>
      draftPage.buttons.find((button) => button.id === selectedButtonId) ??
      draftPage.buttons[0],
    [draftPage.buttons, selectedButtonId],
  );

  useEffect(() => {
    setAccentInput(selectedButton?.accent ?? "#ff7d4d");
  }, [selectedButton?.accent, selectedButton?.id]);

  const selectedServer =
    selectedButton?.action.type === "serverAction"
      ? draftServers.find((server) => server.id === selectedButton.action.serverId) ?? null
      : null;
  const editorRowCount = draftPage.layout.rows;
  const editorCellSize = useMemo(() => {
    const availableWidth = Math.max(editorViewport.width - 24, 1);
    const availableHeight = Math.max(editorViewport.height - 24, 1);
    const cellWidth =
      (availableWidth - EDITOR_GRID_GAP * (draftPage.layout.columns - 1)) /
      draftPage.layout.columns;
    const cellHeight =
      (availableHeight - EDITOR_GRID_GAP * (editorRowCount - 1)) / editorRowCount;

    return Math.max(2, Math.floor(Math.min(cellWidth, cellHeight)));
  }, [draftPage.layout.columns, editorRowCount, editorViewport.height, editorViewport.width]);

  useEffect(() => {
    const target = editorShellRef.current;
    if (!target) {
      return;
    }

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) {
        return;
      }

      setEditorViewport({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      });
    });

    observer.observe(target);

    return () => {
      observer.disconnect();
    };
  }, []);

  const updateDraftPage = (recipe: (current: DeckPage) => DeckPage) => {
    setDraftPage((current) => recipe(cloneValue(current)));
  };

  const updateSelectedButton = (patch: Partial<DeckButton>) => {
    if (!selectedButton) {
      return;
    }

    updateDraftPage((current) => ({
      ...current,
      buttons: current.buttons.map((button) =>
        button.id === selectedButton.id ? { ...button, ...patch } : button,
      ),
    }));
  };

  const updateDraftAction = (patch: Partial<DeckAction>) => {
    if (!selectedButton) {
      return;
    }

    updateSelectedButton({
      action: {
        ...selectedButton.action,
        ...patch,
      },
    });
  };

  const upsertDraftServer = (server: ServerDefinition) => {
    setDraftServers((current) =>
      current.some((entry) => entry.id === server.id)
        ? current.map((entry) => (entry.id === server.id ? server : entry))
        : [...current, server],
    );
  };

  const updateDraftServer = (patch: Partial<ServerDefinition>) => {
    if (!selectedButton) {
      return;
    }

    const baseServer =
      selectedServer ?? createServerDraft(selectedButton.id, selectedButton.label);
    upsertDraftServer({
      ...baseServer,
      ...patch,
    });
  };

  const handleActionTypeChange = (type: ActionType) => {
    if (!selectedButton) {
      return;
    }

    const nextPatch: Partial<DeckButton> = {};
    let nextAction: DeckAction = {
      ...selectedButton.action,
      type,
      target: selectedButton.action.target || "",
    };

    if (type === "runPowerShell") {
      nextAction = {
        ...nextAction,
        command: selectedButton.action.command || "Start-Process notepad.exe",
      };
    }

    if (type === "serverAction") {
      const server =
        selectedServer ?? createServerDraft(selectedButton.id, selectedButton.label);
      nextAction = server
        ? {
            type: "serverAction",
            target: server.name,
            serverId: server.id,
            serverOperation: serverOperations.some(
              (operation) => operation.value === selectedButton.action.serverOperation,
            )
              ? selectedButton.action.serverOperation
              : "start",
          }
        : {
            ...nextAction,
            target: "서버 제어",
            serverId: `server-${selectedButton.id}`,
            serverOperation: "start",
          };
      upsertDraftServer(server);
    }

    if (type === "note") {
      nextAction = {
        type: "note",
        target: "",
      };
      nextPatch.notePosition = selectedButton.notePosition ?? "top-left";
    }

    if (type !== "runPowerShell") {
      delete nextAction.command;
    }

    updateSelectedButton({
      ...nextPatch,
      action: nextAction,
    });
  };

  const saveAllOptions = async () => {
    await logRuntimeEvent("options_view", "save_all_options_click");
    await flushAutosave();
  };

  useEffect(() => {
    if (!editorInteraction) {
      return;
    }

    const handlePointerMove = (event: PointerEvent) => {
      const gridElement = editorGridRef.current;
      if (!gridElement) {
        return;
      }

      const rect = gridElement.getBoundingClientRect();
      const unitWidth = editorCellSize + EDITOR_GRID_GAP;
      const unitHeight = editorCellSize + EDITOR_GRID_GAP;

      if (editorInteraction.mode === "move") {
        const nextX = Math.round(
          (event.clientX - rect.left - editorInteraction.pointerOffsetX) / unitWidth,
        );
        const nextY = Math.round(
          (event.clientY - rect.top - editorInteraction.pointerOffsetY) / unitHeight,
        );

        updateDraftPage((current) => ({
          ...current,
          buttons: current.buttons.map((button) => {
            if (button.id !== editorInteraction.buttonId) {
              return button;
            }

            const nextGrid = trySetButtonGrid(
              current.buttons,
              button.id,
              {
                ...editorInteraction.startGrid,
                x: nextX,
                y: nextY,
              },
              current.layout.columns,
              current.layout.rows,
            );

            return nextGrid ? { ...button, grid: nextGrid } : button;
          }),
        }));
        return;
      }

      const tileLeft = rect.left + editorInteraction.startGrid.x * unitWidth;
      const tileTop = rect.top + editorInteraction.startGrid.y * unitHeight;
      const nextW = Math.round((event.clientX - tileLeft + EDITOR_GRID_GAP) / unitWidth);
      const nextH = Math.round((event.clientY - tileTop + EDITOR_GRID_GAP) / unitHeight);

      updateDraftPage((current) => ({
        ...current,
        buttons: current.buttons.map((button) => {
          if (button.id !== editorInteraction.buttonId) {
            return button;
          }

          const nextGrid = trySetButtonGrid(
            current.buttons,
            button.id,
            {
              ...editorInteraction.startGrid,
              w: nextW,
              h: nextH,
            },
            current.layout.columns,
            current.layout.rows,
          );

          return nextGrid ? { ...button, grid: nextGrid } : button;
        }),
      }));
    };

    const stopInteraction = () => {
      const button = draftPageRef.current.buttons.find(
        (entry) => entry.id === editorInteraction.buttonId,
      );
      void logRuntimeEvent(
        "options_view",
        `stop_interaction mode=${editorInteraction.mode} button_id=${editorInteraction.buttonId} grid=${JSON.stringify(
          button?.grid ?? null,
        )}`,
      );
      setEditorInteraction(null);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", stopInteraction);
    window.addEventListener("pointercancel", stopInteraction);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", stopInteraction);
      window.removeEventListener("pointercancel", stopInteraction);
    };
  }, [
    editorCellSize,
    editorInteraction,
    updateDraftPage,
  ]);

  const startMoveInteraction = (
    event: ReactPointerEvent<HTMLElement>,
    button: DeckButton,
  ) => {
    const gridElement = editorGridRef.current;
    if (!gridElement) {
      return;
    }

    const rect = gridElement.getBoundingClientRect();
    const unitWidth = editorCellSize + EDITOR_GRID_GAP;
    const unitHeight = editorCellSize + EDITOR_GRID_GAP;

    setSelectedButtonId(button.id);
    void logRuntimeEvent(
      "options_view",
      `start_move_interaction button_id=${button.id} grid=${JSON.stringify(button.grid)}`,
    );
    setEditorInteraction({
      mode: "move",
      buttonId: button.id,
      startGrid: button.grid,
      pointerOffsetX: event.clientX - (rect.left + button.grid.x * unitWidth),
      pointerOffsetY: event.clientY - (rect.top + button.grid.y * unitHeight),
    });
  };

  const startResizeInteraction = (
    event: ReactPointerEvent<HTMLElement>,
    button: DeckButton,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setSelectedButtonId(button.id);
    void logRuntimeEvent(
      "options_view",
      `start_resize_interaction button_id=${button.id} grid=${JSON.stringify(button.grid)}`,
    );
    setEditorInteraction({
      mode: "resize",
      buttonId: button.id,
      startGrid: button.grid,
    });
  };

  const applyAccentInput = (value: string) => {
    if (!selectedButton) {
      return;
    }

    if (!isValidHexColor(value)) {
      setAccentInput(selectedButton.accent ?? "#ff7d4d");
      return;
    }

    const normalized = normalizeHexColor(value);
    setAccentInput(normalized);
    updateSelectedButton({
      accent: normalized,
    });
  };

  const handleAccentInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const nextValue = event.target.value.replace(/[^#0-9a-fA-F]/g, "").slice(0, 7);
    setAccentInput(nextValue);

    if (isValidHexColor(nextValue)) {
      updateSelectedButton({
        accent: normalizeHexColor(nextValue),
      });
    }
  };

  const handleAccentInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      applyAccentInput(accentInput);
    }
  };

  const handleIconFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file || !selectedButton) {
      return;
    }

    try {
      const iconDataUrl = await createButtonIconDataUrl(file);
      updateSelectedButton({
        icon: iconDataUrl,
      });
    } catch (error) {
      console.error(error);
    }
  };

  return (
    <div className="options-shell">
      <header className="options-header">
        <div>
          <p className="section-kicker">트레이 설정</p>
          <h1>설정</h1>
        </div>

        <div className="header-actions">
          <button
            className="primary-action"
            disabled={isSaving}
            onClick={() => void saveAllOptions()}
          >
            {isSaving ? "저장 중..." : "저장"}
          </button>
        </div>
      </header>

      <main className="settings-stack">
        <div className="options-layout">
          <section className="workspace-panel card-surface">
            <div className="workspace-header">
              <div>
                <p className="section-kicker">레이아웃 설정</p>
                <h2>현재 레이아웃</h2>
              </div>
            </div>

            <div className="form-grid">
              <label className="field">
                <span>레이아웃 이름</span>
                <input
                  value={draftPage.name}
                  onChange={(event) =>
                    updateDraftPage((current) => ({
                      ...current,
                      name: event.target.value,
                    }))
                  }
                />
              </label>

              <label className="field">
                <span>열 개수</span>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={draftPage.layout.columns}
                  onChange={(event) =>
                    updateDraftPage((current) => ({
                      ...current,
                      layout: {
                        columns: Math.max(1, Number(event.target.value) || 1),
                        rows: current.layout.rows,
                      },
                    }))
                  }
                />
              </label>

              <label className="field">
                <span>행 개수</span>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={draftPage.layout.rows}
                  onChange={(event) =>
                    updateDraftPage((current) => ({
                      ...current,
                      layout: {
                        columns: current.layout.columns,
                        rows: Math.max(1, Number(event.target.value) || 1),
                      },
                    }))
                  }
                />
              </label>

              <div className="metric-chip">
                {draftPage.layout.columns}열 x {draftPage.layout.rows}행
              </div>
            </div>

            <div className="workspace-toolbar">
              <button
                className="primary-action"
                onClick={() => {
                  const nextGrid = getNextButtonGrid(
                    draftPage.buttons,
                    draftPage.layout.columns,
                    draftPage.layout.rows,
                  );
                  if (!nextGrid) {
                    return;
                  }

                  const button = createButton(draftPage.buttons.length + 1);
                  button.grid = nextGrid;
                  updateDraftPage((current) => ({
                    ...current,
                    buttons: [...current.buttons, button],
                  }));
                  if (button.id) {
                    setSelectedButtonId(button.id);
                  }
                }}
              >
                버튼 추가
              </button>
              <button
                className="secondary-action"
                onClick={() => {
                  const nextGrid = getNextButtonGrid(
                    draftPage.buttons,
                    draftPage.layout.columns,
                    draftPage.layout.rows,
                  );
                  if (!nextGrid) {
                    return;
                  }

                  const button = createNoteButton(draftPage.buttons.length + 1);
                  button.grid = nextGrid;
                  updateDraftPage((current) => ({
                    ...current,
                    buttons: [...current.buttons, button],
                  }));
                  if (button.id) {
                    setSelectedButtonId(button.id);
                  }
                }}
              >
                메모 추가
              </button>
              <button
                className="danger-action"
                disabled={!selectedButton}
                onClick={() =>
                  selectedButton &&
                  updateDraftPage((current) => ({
                    ...current,
                    buttons: current.buttons.filter((button) => button.id !== selectedButton.id),
                  }))
                }
              >
                버튼 삭제
              </button>
            </div>

            <div ref={editorShellRef} className="editor-grid-shell">
              <div
                ref={editorGridRef}
                className="editor-grid"
                style={
                  {
                    "--grid-columns": draftPage.layout.columns,
                    "--grid-rows": editorRowCount,
                    "--grid-gap": `${EDITOR_GRID_GAP}px`,
                    "--editor-cell-size": `${editorCellSize}px`,
                  } as CSSProperties
                }
              >
                {Array.from({
                  length: draftPage.layout.columns * editorRowCount,
                }).map((_, index) => {
                  const column = (index % draftPage.layout.columns) + 1;
                  const row = Math.floor(index / draftPage.layout.columns) + 1;
                  return (
                    <div
                      key={`grid-cell-${column}-${row}`}
                      className="editor-grid-cell"
                      style={{
                        gridColumn: column,
                        gridRow: row,
                      }}
                    />
                  );
                })}

                {draftPage.buttons.map((button) => (
                  <button
                    key={button.id}
                    className={`editor-tile ${selectedButton?.id === button.id ? "selected" : ""}`}
                    style={{
                      ...buildTileStyleWithGlow(button),
                      ...buildGridPlacementStyle(button, editorCellSize, EDITOR_GRID_GAP),
                    }}
                    onPointerDown={(event) => startMoveInteraction(event, button)}
                    onClick={() => setSelectedButtonId(button.id)}
                  >
                    {button.action.type === "note" ? (
                      <span className="note-label-copy" style={buildNoteLabelStyle(button)}>
                        <span className="note-label-text">{button.label}</span>
                      </span>
                    ) : (
                      <>
                        <span className="macro-topline">
                          <span className="macro-icon">
                            <ButtonIcon iconId={button.icon} />
                          </span>
                          <span className="macro-badge">{getButtonBadge(button)}</span>
                        </span>
                        <span className="macro-copy">
                          <span className="macro-label">{button.label}</span>
                        </span>
                      </>
                    )}
                    <span
                      className="editor-resize-handle"
                      onPointerDown={(event) => startResizeInteraction(event, button)}
                    />
                  </button>
                ))}
              </div>
            </div>
          </section>

          <aside className="inspector-panel card-surface">
            <div className="workspace-header">
              <div>
                <p className="section-kicker">버튼 편집</p>
                <h2>{selectedButton?.label ?? "버튼을 선택하세요"}</h2>
              </div>
            </div>

            {selectedButton && (
              <div className="editor-stack">
                <label className="field">
                  <span>이름</span>
                  <input
                    value={selectedButton.label}
                    onChange={(event) =>
                      updateSelectedButton({
                        label: event.target.value,
                      })
                    }
                  />
                </label>

                {selectedButton.action.type !== "note" && (
                  <label className="field">
                    <span>아이콘</span>
                    <div className="icon-upload-card">
                      <div className="icon-upload-preview">
                        <ButtonIcon iconId={selectedButton.icon} />
                      </div>
                      <div className="icon-upload-actions">
                        <button
                          type="button"
                          className="secondary-action"
                          onClick={() => iconFileInputRef.current?.click()}
                        >
                          이미지 불러오기
                        </button>
                        {isCustomButtonIconSource(selectedButton.icon) && (
                          <button
                            type="button"
                            className="secondary-action"
                            onClick={() =>
                              updateSelectedButton({
                                icon: "grid",
                              })
                            }
                          >
                            기본 아이콘 사용
                          </button>
                        )}
                        <small className="subtle-copy">
                          PNG, JPG, WEBP 등을 불러오면 아이콘 크기에 맞춰 저장합니다.
                        </small>
                      </div>
                      <input
                        ref={iconFileInputRef}
                        className="hidden-file-input"
                        type="file"
                        accept="image/*"
                        onChange={handleIconFileChange}
                      />
                    </div>
                    <div className="icon-picker-grid">
                      {BUTTON_ICON_IDS.map((iconId) => (
                        <button
                          key={iconId}
                          type="button"
                          className={`icon-picker-button ${
                            !isCustomButtonIconSource(selectedButton.icon) &&
                            normalizeButtonIconId(selectedButton.icon) === iconId
                              ? "active"
                              : ""
                          }`}
                          onClick={() =>
                            updateSelectedButton({
                              icon: iconId,
                            })
                          }
                        >
                          <ButtonIcon iconId={iconId} />
                        </button>
                      ))}
                    </div>
                  </label>
                )}

                <label className="field">
                  <span>강조 색상</span>
                  <div className="accent-editor">
                    <div className="accent-preview-row">
                      <span
                        className="accent-preview-swatch"
                        style={{ backgroundColor: selectedButton.accent ?? "#ff7d4d" }}
                      />
                      <input
                        className="accent-hex-input"
                        value={accentInput}
                        placeholder="#ff7d4d"
                        onChange={handleAccentInputChange}
                        onBlur={() => applyAccentInput(accentInput)}
                        onKeyDown={handleAccentInputKeyDown}
                      />
                    </div>
                    <div className="accent-palette-grid">
                      {ACCENT_SWATCHES.map((accent) => (
                        <button
                          key={accent}
                          type="button"
                          className={`accent-swatch ${
                            (selectedButton.accent ?? "#ff7d4d").toLowerCase() === accent
                              ? "active"
                              : ""
                          }`}
                          style={{ backgroundColor: accent }}
                          onClick={() => {
                            setAccentInput(accent);
                            updateSelectedButton({
                              accent,
                            });
                          }}
                          aria-label={`${accent} 색상 선택`}
                        />
                      ))}
                    </div>
                  </div>
                </label>

                <label className="field">
                  <span>Glow {selectedButton.glow ?? 0}</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={selectedButton.glow ?? 0}
                    onChange={(event) =>
                      updateSelectedButton({
                        glow: Number(event.target.value) || 0,
                      })
                    }
                  />
                </label>

                <label className="field">
                  <span>Glow 색상</span>
                  <div className="glow-control-row">
                    <select
                      value={selectedButton.glowColor === "auto" || !selectedButton.glowColor ? "auto" : "custom"}
                      onChange={(event) =>
                        updateSelectedButton({
                          glowColor:
                            event.target.value === "auto"
                              ? "auto"
                              : selectedButton.glowColor && selectedButton.glowColor !== "auto"
                                ? selectedButton.glowColor
                                : selectedButton.accent,
                        })
                      }
                    >
                      <option value="auto">Auto</option>
                      <option value="custom">직접 지정</option>
                    </select>
                    {selectedButton.glowColor !== "auto" && selectedButton.glowColor && (
                      <input
                        value={selectedButton.glowColor}
                        placeholder="#ff7d4d"
                        onChange={(event) => {
                          const nextValue = event.target.value.replace(/[^#0-9a-fA-F]/g, "").slice(0, 7);
                          if (isValidHexColor(nextValue)) {
                            updateSelectedButton({
                              glowColor: normalizeHexColor(nextValue),
                            });
                          } else {
                            updateSelectedButton({
                              glowColor: nextValue || "#ff7d4d",
                            });
                          }
                        }}
                      />
                    )}
                  </div>
                </label>

                {selectedButton.action.type !== "note" && (
                  <>
                    <label className="field">
                      <span>아이콘 Glow {selectedButton.iconGlow ?? 0}</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={selectedButton.iconGlow ?? 0}
                        onChange={(event) =>
                          updateSelectedButton({
                            iconGlow: Number(event.target.value) || 0,
                          })
                        }
                      />
                    </label>

                    <label className="field">
                      <span>아이콘 Glow 색상</span>
                      <input
                        value={
                          selectedButton.iconGlowColor && selectedButton.iconGlowColor !== "auto"
                            ? selectedButton.iconGlowColor
                            : selectedButton.accent
                        }
                        placeholder="#ff7d4d"
                        onChange={(event) => {
                          const nextValue = event.target.value.replace(/[^#0-9a-fA-F]/g, "").slice(0, 7);
                          if (isValidHexColor(nextValue)) {
                            updateSelectedButton({
                              iconGlowColor: normalizeHexColor(nextValue),
                            });
                          } else {
                            updateSelectedButton({
                              iconGlowColor: nextValue || selectedButton.accent,
                            });
                          }
                        }}
                      />
                    </label>
                  </>
                )}

                <div className="metric-chip">
                  위치 {selectedButton.grid.x + 1}, {selectedButton.grid.y + 1} · 크기{" "}
                  {selectedButton.grid.w}x{selectedButton.grid.h}
                </div>

                <label className="field">
                  <span>동작 종류</span>
                  <select
                    value={selectedButton.action.type ?? "openUrl"}
                    onChange={(event) =>
                      handleActionTypeChange(event.target.value as ActionType)
                    }
                  >
                    {actionOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>

                {selectedButton.action.type === "serverAction" ? (
                  <>
                    <label className="field">
                      <span>서버 이름</span>
                      <input
                        value={selectedServer?.name ?? ""}
                        onChange={(event) => {
                          updateDraftServer({ name: event.target.value });
                        }}
                      />
                    </label>

                    <label className="field">
                      <span>작업 폴더</span>
                      <textarea
                        className="auto-grow-textarea"
                        rows={2}
                        value={selectedServer?.workingDirectory ?? ""}
                        onInput={(event) => growTextarea(event.currentTarget)}
                        onChange={(event) => {
                          updateDraftServer({
                            workingDirectory: event.target.value,
                          });
                        }}
                      />
                    </label>

                    <label className="field">
                      <span>시작 스크립트</span>
                      <textarea
                        className="auto-grow-textarea"
                        rows={2}
                        value={selectedServer?.startScriptPath ?? ""}
                        onInput={(event) => growTextarea(event.currentTarget)}
                        onChange={(event) => {
                          updateDraftServer({
                            startScriptPath: event.target.value,
                          });
                        }}
                      />
                    </label>

                    <label className="field">
                      <span>시작 인수</span>
                      <input
                        value={selectedServer?.startArguments ?? ""}
                        onChange={(event) =>
                          updateDraftServer({
                            startArguments: event.target.value,
                          })
                        }
                      />
                    </label>

                    <label className="field">
                      <span>중지 스크립트</span>
                      <textarea
                        className="auto-grow-textarea"
                        rows={2}
                        value={selectedServer?.stopScriptPath ?? ""}
                        onInput={(event) => growTextarea(event.currentTarget)}
                        onChange={(event) =>
                          updateDraftServer({
                            stopScriptPath: event.target.value || null,
                          })
                        }
                      />
                    </label>

                    <label className="field">
                      <span>중지 인수</span>
                      <input
                        value={selectedServer?.stopArguments ?? ""}
                        onChange={(event) =>
                          updateDraftServer({
                            stopArguments: event.target.value,
                          })
                        }
                      />
                    </label>

                    <label className="field">
                      <span>포트</span>
                      <input
                        type="number"
                        min={1}
                        max={65535}
                        value={selectedServer?.port ?? ""}
                        onChange={(event) =>
                          updateDraftServer({
                            port: event.target.value ? Number(event.target.value) : null,
                          })
                        }
                      />
                    </label>

                    <label className="field">
                      <span>헬스체크 URL</span>
                      <textarea
                        className="auto-grow-textarea"
                        rows={2}
                        value={selectedServer?.healthUrl ?? ""}
                        onInput={(event) => growTextarea(event.currentTarget)}
                        onChange={(event) =>
                          updateDraftServer({
                            healthUrl: event.target.value || null,
                          })
                        }
                      />
                    </label>

                    <label className="field">
                      <span>페이지 URL</span>
                      <textarea
                        className="auto-grow-textarea"
                        rows={2}
                        value={selectedServer?.browserUrl ?? ""}
                        onInput={(event) => growTextarea(event.currentTarget)}
                        onChange={(event) =>
                          updateDraftServer({
                            browserUrl: event.target.value || null,
                          })
                        }
                      />
                    </label>

                    <label className="field">
                      <span>PID 파일 경로</span>
                      <textarea
                        className="auto-grow-textarea"
                        rows={2}
                        value={selectedServer?.pidFilePath ?? ""}
                        onInput={(event) => growTextarea(event.currentTarget)}
                        onChange={(event) =>
                          updateDraftServer({
                            pidFilePath: event.target.value || null,
                          })
                        }
                      />
                    </label>

                    <label className="field">
                      <span>기본 동작</span>
                      <select
                        value={
                          serverOperations.some(
                            (operation) =>
                              operation.value === selectedButton.action.serverOperation,
                          )
                            ? selectedButton.action.serverOperation
                            : "start"
                        }
                        onChange={(event) =>
                          updateDraftAction({
                            serverOperation: event.target.value as ServerOperation,
                          })
                        }
                      >
                        {serverOperations.map((operation) => (
                          <option key={operation.value} value={operation.value}>
                            {operation.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                ) : selectedButton.action.type === "note" ? (
                  <>
                    <label className="field">
                      <span>라벨 텍스트</span>
                      <textarea
                        className="auto-grow-textarea"
                        rows={4}
                        value={selectedButton.label}
                        onInput={(event) => growTextarea(event.currentTarget)}
                        onChange={(event) =>
                          updateSelectedButton({
                            label: event.target.value,
                          })
                        }
                      />
                    </label>

                    <label className="field">
                      <span>정렬 위치</span>
                      <select
                        value={selectedButton.notePosition ?? "top-left"}
                        onChange={(event) =>
                          updateSelectedButton({
                            notePosition: event.target.value as DeckButton["notePosition"],
                          })
                        }
                      >
                        <option value="top-left">좌상단</option>
                        <option value="top-center">상단 가운데</option>
                        <option value="top-right">우상단</option>
                        <option value="center-left">좌측 가운데</option>
                        <option value="center">정가운데</option>
                        <option value="center-right">우측 가운데</option>
                        <option value="bottom-left">좌하단</option>
                        <option value="bottom-center">하단 가운데</option>
                        <option value="bottom-right">우하단</option>
                      </select>
                    </label>
                  </>
                ) : (
                  <>
                    <label className="field">
                      <span>대상</span>
                      <input
                        value={selectedButton.action.target}
                        onChange={(event) =>
                          updateDraftAction({
                            target: event.target.value,
                          })
                        }
                      />
                    </label>

                    {selectedButton.action.type === "launchApp" && (
                      <label className="field">
                        <span>인수</span>
                        <input
                          value={selectedButton.action.args?.join(" ") ?? ""}
                          onChange={(event) =>
                            updateDraftAction({
                              args: event.target.value
                                .split(" ")
                                .map((part) => part.trim())
                                .filter(Boolean),
                            })
                          }
                        />
                      </label>
                    )}

                    {selectedButton.action.type === "runPowerShell" && (
                      <label className="field">
                        <span>PowerShell 명령</span>
                        <textarea
                          rows={5}
                          value={selectedButton.action.command ?? ""}
                          onChange={(event) =>
                            updateDraftAction({
                              command: event.target.value,
                            })
                          }
                        />
                      </label>
                    )}
                  </>
                )}

              </div>
            )}
          </aside>
        </div>

        <section className="servers-layout">
          <section className="card-surface server-settings-panel">
            <div className="workspace-header">
              <div>
                <p className="section-kicker">서버 설정</p>
                <h2>서버 관리</h2>
              </div>
              <button className="secondary-action" onClick={() => void refreshStatuses()}>
                새로고침
              </button>
            </div>

            {loading && <p className="status-message">서버 설정을 불러오는 중입니다...</p>}
            {error && <p className="status-message error">{error}</p>}

            <section className="server-card-grid">
            {servers.map((server) => {
              const snapshot = snapshots[server.id];
              const stateClass = getServerStateClass(snapshot?.state);
              const isBusy = busyServerId === server.id;

              return (
                <article
                  key={server.id}
                  className={`card-surface server-card state-${stateClass}`}
                >
                  <div className="server-card-header">
                    <div>
                      <p className="section-kicker">서버</p>
                      <h3>{server.name}</h3>
                    </div>
                    <span className={`status-pill ${stateClass}`}>{snapshot?.summary ?? "알 수 없음"}</span>
                  </div>

                  <div className="server-meta-grid">
                    <div>
                      <strong>작업 폴더</strong>
                      <span>{server.workingDirectory}</span>
                    </div>
                    <div>
                      <strong>헬스체크</strong>
                      <span>{server.healthUrl || "설정되지 않음"}</span>
                    </div>
                    <div>
                      <strong>페이지 주소</strong>
                      <span>{server.browserUrl || "설정되지 않음"}</span>
                    </div>
                    <div>
                      <strong>상태 상세</strong>
                      <span>{snapshot?.detail ?? "새로고침 대기 중"}</span>
                    </div>
                  </div>

                  <div className="workspace-toolbar">
                    <button
                      className="primary-action"
                      disabled={isBusy}
                      onClick={() => void runServerAction(server.id, "start")}
                    >
                      시작
                    </button>
                    <button
                      className="secondary-action"
                      disabled={isBusy}
                      onClick={() => void runServerAction(server.id, "stop")}
                    >
                      중지
                    </button>
                    <button
                      className="secondary-action"
                      disabled={isBusy}
                      onClick={() => void runServerAction(server.id, "restart")}
                    >
                      재시작
                    </button>
                  </div>
                </article>
              );
            })}

            {!loading && servers.length === 0 && (
              <section className="card-surface server-empty">
                <h3>불러온 서버가 없습니다</h3>
                <p>앱 내부 서버 설정을 확인한 뒤 다시 새로고침하세요.</p>
              </section>
            )}
            </section>
          </section>
        </section>
      </main>

      {isCloseDialogOpen && (
        <div className="close-dialog-backdrop">
          <div className="close-dialog card-surface" role="dialog" aria-modal="true">
            <div className="close-dialog-copy">
              <p className="section-kicker">편집 종료</p>
              <h3>변경사항을 어떻게 처리할까요?</h3>
              <p className="subtle-copy">
                유지하면 현재 수정본을 저장한 채 닫고, 취소하면 옵션 창만 유지합니다.
                되돌리기는 창을 열기 전 상태로 복원합니다.
              </p>
            </div>
            <div className="close-dialog-actions">
              <button className="primary-action" type="button" onClick={() => void handleCloseKeep()}>
                유지하고 닫기
              </button>
              <button className="danger-action" type="button" onClick={() => void handleCloseDiscard()}>
                되돌리고 닫기
              </button>
              <button className="secondary-action" type="button" onClick={handleCloseCancel}>
                취소
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
