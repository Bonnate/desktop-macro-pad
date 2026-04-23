import { invoke } from "@tauri-apps/api/core";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { ButtonIcon } from "../components/ButtonIcon";
import { useDeckState } from "../hooks/useDeckState";
import { useServerManager } from "../hooks/useServerManager";
import { useServerSettings } from "../hooks/useServerSettings";
import { logRuntimeEvent } from "../lib/runtimeLog";
import type { DeckButton, ServerSnapshot } from "../lib/types";

const SHELL_PADDING = 18;
const GRID_GAP = 18;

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
  return !color || color === "auto" ? accent : color;
}

function resolveIconColor(accent: string, color: string | undefined) {
  if (!color || color === "auto") {
    return accent;
  }

  const normalized = color.trim().toLowerCase();
  const withHash = normalized.startsWith("#") ? normalized : `#${normalized}`;
  return /^#[0-9a-f]{6}$/.test(withHash) ? withHash : accent;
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

function buildTileStyle(button: DeckButton) {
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

function getServerStatusTone(snapshot: ServerSnapshot | null) {
  switch (snapshot?.state) {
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

function getButtonStatus(button: DeckButton, summary?: string) {
  if (button.action.type === "serverAction") {
    return summary ?? "상태 확인 중";
  }

  if (button.action.type === "note") {
    return "메모";
  }

  return "앱 실행";
}

function isServerCard(button: DeckButton) {
  return button.action.type === "serverAction" && !!button.action.serverId;
}

function isNoteCard(button: DeckButton) {
  return button.action.type === "note";
}

export default function MainDeckView() {
  const { activePage } = useDeckState();
  const { settings } = useServerSettings();
  const { snapshots, refreshStatuses } = useServerManager(settings.configPath);
  const [runningButtonId, setRunningButtonId] = useState<string | null>(null);
  const [expandedServerCardId, setExpandedServerCardId] = useState<string | null>(null);
  const [pendingServerAction, setPendingServerAction] = useState<{
    buttonId: string;
    operation: "start" | "stop" | "restart";
  } | null>(null);
  const [confirmFeedback, setConfirmFeedback] = useState<{
    buttonId: string;
    decision: "accept" | "cancel";
  } | null>(null);
  const [viewport, setViewport] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));
  const mainGridRef = useRef<HTMLDivElement | null>(null);
  const page = activePage;

  useEffect(() => {
    const handleResize = () => {
      setViewport({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };

    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (!expandedServerCardId) {
        return;
      }

      const target = event.target;
      if (
        target instanceof HTMLElement &&
        target.closest(`[data-server-card-id="${expandedServerCardId}"]`)
      ) {
        return;
      }

      setExpandedServerCardId(null);
      setPendingServerAction(null);
      setConfirmFeedback(null);
    };

    window.addEventListener("pointerdown", handlePointerDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [expandedServerCardId]);

  const buttonStatuses = useMemo(
    () =>
      Object.fromEntries(
        page.buttons.map((button) => [
          button.id,
          button.action.type === "serverAction" && button.action.serverId
            ? snapshots[button.action.serverId]
            : null,
        ]),
      ),
    [page.buttons, snapshots],
  );

  const gridLayout = useMemo(() => {
    const columns = page.layout.columns;
    const rows = page.layout.rows;
    const availableWidth = Math.max(viewport.width - SHELL_PADDING * 2, 320);
    const availableHeight = Math.max(viewport.height - SHELL_PADDING * 2, 320);
    const tileWidth = (availableWidth - GRID_GAP * (columns - 1)) / columns;
    const tileHeight = (availableHeight - GRID_GAP * (rows - 1)) / rows;
    const tileSize = Math.max(2, Math.floor(Math.min(tileWidth, tileHeight)));

    return {
      columns,
      rows,
      gap: GRID_GAP,
      tileSize,
      width: columns * tileSize + GRID_GAP * (columns - 1),
      height: rows * tileSize + GRID_GAP * (rows - 1),
    };
  }, [
    page.layout.columns,
    page.layout.rows,
    viewport.height,
    viewport.width,
  ]);

  const runAction = async (button: DeckButton, serverOperation = button.action.serverOperation) => {
    setRunningButtonId(button.id);
    await logRuntimeEvent(
      "main_view",
      `run_action button_id=${button.id} action_type=${button.action.type} server_operation=${serverOperation ?? ""}`,
    );

    try {
      if (button.action.type === "serverAction") {
        await invoke("run_server_action", {
          configPath: settings.configPath,
          serverId: button.action.serverId,
          operation: serverOperation,
        });
        await refreshStatuses();
      } else if (button.action.type === "note") {
        return;
      } else {
        await invoke<string>("run_action", { action: button.action });
      }
    } catch (error) {
      await logRuntimeEvent(
        "main_view",
        `run_action_failed button_id=${button.id} error=${String(error)}`,
      );
      console.error(error);
    } finally {
      setRunningButtonId(null);
      setExpandedServerCardId(null);
      setPendingServerAction(null);
      setConfirmFeedback(null);
    }
  };

  const requestServerAction = (button: DeckButton, operation: "start" | "stop" | "restart") => {
    setExpandedServerCardId(button.id);
    setPendingServerAction({
      buttonId: button.id,
      operation,
    });
  };

  const resolveServerAction = (
    button: DeckButton,
    operation: "start" | "stop" | "restart",
    decision: "accept" | "cancel",
  ) => {
    setConfirmFeedback({
      buttonId: button.id,
      decision,
    });

    window.setTimeout(() => {
      setConfirmFeedback(null);
      setPendingServerAction(null);
      setExpandedServerCardId(null);

      if (decision === "accept") {
        void runAction(button, operation);
      }
    }, 180);
  };

  return (
    <div className="main-shell">
      <div
        ref={mainGridRef}
        className="main-grid"
        style={
          {
            "--grid-columns": gridLayout.columns,
            "--grid-rows": gridLayout.rows,
            "--grid-gap": `${gridLayout.gap}px`,
            "--grid-tile-size": `${gridLayout.tileSize}px`,
            "--grid-width": `${gridLayout.width}px`,
            "--grid-height": `${gridLayout.height}px`,
          } as CSSProperties
        }
      >
        {page.buttons.map((button) => {
          const snapshot = buttonStatuses[button.id];
          const statusText = getButtonStatus(button, snapshot?.summary);
          const serverCard = isServerCard(button);
          const noteCard = isNoteCard(button);

          if (serverCard) {
            const statusTone = getServerStatusTone(snapshot);
            const isExpanded = expandedServerCardId === button.id;
            const isConfirming = pendingServerAction?.buttonId === button.id;
            const confirmOperation = pendingServerAction?.operation;
            const confirmDecision =
              confirmFeedback?.buttonId === button.id ? confirmFeedback.decision : null;
            return (
              <article
                key={button.id}
                data-server-card-id={button.id}
                className={`macro-tile macro-tile-server macro-tile-minimal ${
                  isExpanded ? "is-expanded" : ""
                } ${
                  runningButtonId === button.id ? "is-running" : ""
                }`}
                style={{
                  ...buildTileStyle(button),
                  ...buildGridPlacementStyle(button, gridLayout.tileSize, gridLayout.gap),
                }}
                title={`${button.label} - ${button.hint}`}
              >
                <span className={`macro-status-dot ${statusTone}`} title={statusText} />
                <button
                  className="macro-hero-button"
                  type="button"
                  aria-label={`${button.label} 서버 제어 열기`}
                  onClick={() => {
                    setPendingServerAction((current) =>
                      current?.buttonId === button.id ? null : current,
                    );
                    setExpandedServerCardId((current) =>
                      current === button.id ? null : button.id,
                    );
                  }}
                  title={button.label}
                >
                  <span className="macro-hero-visual">
                    <span className="macro-hero-icon">
                      <ButtonIcon iconId={button.icon} />
                    </span>
                  </span>
                </button>
                <span className="macro-tile-caption" title={button.label}>
                  {button.label}
                </span>
                <div
                  className={`server-card-actions server-card-actions-floating ${
                    isConfirming ? "is-hidden" : ""
                  }`}
                >
                  <button
                    className="server-card-action action-start"
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      requestServerAction(button, "start");
                    }}
                    title="시작"
                    aria-label={`${button.label} 시작`}
                  >
                    <span className="server-card-action-icon">
                      <ButtonIcon iconId="play" />
                    </span>
                    <span className="server-card-action-label">시작</span>
                  </button>
                  <button
                    className="server-card-action action-stop"
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      requestServerAction(button, "stop");
                    }}
                    title="중지"
                    aria-label={`${button.label} 중지`}
                  >
                    <span className="server-card-action-icon">
                      <ButtonIcon iconId="stop" />
                    </span>
                    <span className="server-card-action-label">중지</span>
                  </button>
                  <button
                    className="server-card-action action-restart"
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      requestServerAction(button, "restart");
                    }}
                    title="재시작"
                    aria-label={`${button.label} 재시작`}
                  >
                    <span className="server-card-action-icon">
                      <ButtonIcon iconId="restart" />
                    </span>
                    <span className="server-card-action-label">재시작</span>
                  </button>
                </div>
                <div
                  className={`server-card-confirm server-card-actions-floating ${
                    isConfirming ? "is-visible" : ""
                  }`}
                >
                  <span className="server-card-confirm-copy">
                    {confirmOperation === "start"
                      ? "시작할까요?"
                      : confirmOperation === "restart"
                        ? "재시작할까요?"
                        : "중지할까요?"}
                  </span>
                  <div className="server-card-confirm-actions">
                    <button
                      className={`server-card-confirm-button confirm-accept ${
                        confirmDecision === "accept" ? "is-pulsing" : ""
                      } ${confirmDecision ? "is-dimmed" : ""}`}
                      type="button"
                      disabled={!!confirmDecision}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (!confirmOperation) {
                          return;
                        }
                        resolveServerAction(button, confirmOperation, "accept");
                      }}
                      aria-label={`${button.label} ${
                        confirmOperation === "start"
                          ? "시작 확인"
                          : confirmOperation === "restart"
                            ? "재시작 확인"
                            : "중지 확인"
                      }`}
                    >
                      O
                    </button>
                    <button
                      className={`server-card-confirm-button confirm-cancel ${
                        confirmDecision === "cancel" ? "is-pulsing" : ""
                      } ${confirmDecision ? "is-dimmed" : ""}`}
                      type="button"
                      disabled={!!confirmDecision}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (!confirmOperation) {
                          return;
                        }
                        resolveServerAction(button, confirmOperation, "cancel");
                      }}
                      aria-label={`${button.label} 작업 취소`}
                    >
                      X
                    </button>
                  </div>
                </div>
              </article>
            );
          }

          if (noteCard) {
            return (
              <article
                key={button.id}
                className="macro-tile macro-tile-note"
                style={{
                  ...buildTileStyle(button),
                  ...buildGridPlacementStyle(button, gridLayout.tileSize, gridLayout.gap),
                }}
                title={`${button.label} - ${button.hint}`}
              >
                <span className="note-label-copy" style={buildNoteLabelStyle(button)}>
                  <span className="note-label-text">{button.label}</span>
                </span>
              </article>
            );
          }

          return (
            <button
              key={button.id}
              className={`macro-tile macro-tile-minimal ${runningButtonId === button.id ? "is-running" : ""}`}
              style={{
                ...buildTileStyle(button),
                ...buildGridPlacementStyle(button, gridLayout.tileSize, gridLayout.gap),
              }}
              title={`${button.label} - ${button.hint}`}
              onClick={() => void runAction(button)}
            >
              <span className="macro-hero-visual">
                <span className="macro-hero-icon">
                  <ButtonIcon iconId={button.icon} />
                </span>
              </span>
              <span className="macro-tile-caption" title={button.label}>
                {button.label}
              </span>
            </button>
          );
        })}

        {page.buttons.length === 0 && (
          <div className="empty-state-card">
            <span>버튼이 없습니다</span>
            <small>트레이 메뉴에서 옵션을 열어 설정하세요.</small>
          </div>
        )}
      </div>
    </div>
  );
}
