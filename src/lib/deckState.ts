import { sampleDeckState } from "./sampleProfiles";
import {
  getRandomButtonIconId,
  isCustomButtonIconSource,
  normalizeButtonIconId,
} from "../components/ButtonIcon";
import type {
  DeckButton,
  DeckButtonGrid,
  DeckPage,
  DeckProfile,
  DeckState,
  NotePosition,
} from "./types";

export const STORAGE_KEY = "desktop-macro-pad.state.v5";

const ACCENTS = [
  "#ff7d4d",
  "#56f29d",
  "#69afff",
  "#f5d56d",
  "#94a8ff",
  "#ff6a92",
  "#7d7cff",
  "#87f4ff",
];

function createId(prefix: string) {
  return `${prefix}-${crypto.randomUUID()}`;
}

function pickAccent(index: number) {
  return ACCENTS[index % ACCENTS.length];
}

function sanitizeGlow(glow: number | undefined) {
  return Math.max(0, Math.min(100, Number(glow) || 0));
}

function sanitizeGlowColor(value: string | undefined) {
  if (!value || value === "auto") {
    return "auto";
  }

  const trimmed = value.trim().toLowerCase();
  const normalized = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  return /^#[0-9a-f]{6}$/.test(normalized) ? normalized : "auto";
}

function sanitizeIconGlowColor(value: string | undefined, fallback: string) {
  const trimmed = value?.trim().toLowerCase();
  const normalized = trimmed?.startsWith("#") ? trimmed : `#${trimmed}`;
  const fallbackColor = /^#[0-9a-f]{6}$/.test(fallback.toLowerCase())
    ? fallback.toLowerCase()
    : "#f4f7fc";

  if (!trimmed || trimmed === "auto" || !/^#[0-9a-f]{6}$/.test(normalized)) {
    return fallbackColor;
  }

  return normalized;
}

function sanitizeNotePosition(notePosition: NotePosition | undefined): NotePosition {
  const supportedPositions: NotePosition[] = [
    "top-left",
    "top-center",
    "top-right",
    "center-left",
    "center",
    "center-right",
    "bottom-left",
    "bottom-center",
    "bottom-right",
  ];

  return supportedPositions.includes(notePosition ?? "top-left")
    ? (notePosition as NotePosition)
    : "top-left";
}

function sanitizeGrid(
  grid: Partial<DeckButtonGrid> | undefined,
  columns: number,
  rows: number,
): DeckButtonGrid {
  const width = Math.min(Math.max(1, Number(grid?.w) || 1), columns);
  const height = Math.min(Math.max(1, Number(grid?.h) || 1), rows);
  const x = Math.max(0, Math.min(columns - width, Number(grid?.x) || 0));
  const y = Math.max(0, Math.min(rows - height, Number(grid?.y) || 0));

  return { x, y, w: width, h: height };
}

function collides(a: DeckButtonGrid, b: DeckButtonGrid) {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

function canPlaceGrid(
  buttons: DeckButton[],
  candidate: DeckButtonGrid,
  ignoreButtonId: string | null,
  columns: number,
  rows: number,
) {
  if (
    candidate.x < 0 ||
    candidate.y < 0 ||
    candidate.w < 1 ||
    candidate.h < 1 ||
    candidate.x + candidate.w > columns ||
    candidate.y + candidate.h > rows
  ) {
    return false;
  }

  return buttons.every((button) => {
    if (button.id === ignoreButtonId) {
      return true;
    }

    return !collides(button.grid, candidate);
  });
}

function findOpenGridPosition(
  buttons: DeckButton[],
  width: number,
  height: number,
  columns: number,
  rows: number,
) {
  for (let y = 0; y <= rows - height; y += 1) {
    for (let x = 0; x <= columns - width; x += 1) {
      const candidate = { x, y, w: width, h: height };
      if (canPlaceGrid(buttons, candidate, null, columns, rows)) {
        return candidate;
      }
    }
  }

  return null;
}

function normalizeButtons(buttons: DeckButton[], columns: number, rows: number) {
  const placed: DeckButton[] = [];

  return buttons.map((button) => {
    const preferredGrid = sanitizeGrid(button.grid, columns, rows);
    const grid = canPlaceGrid(placed, preferredGrid, button.id, columns, rows)
      ? preferredGrid
      : findOpenGridPosition(placed, preferredGrid.w, preferredGrid.h, columns, rows) ??
        preferredGrid;

    const nextButton = {
      ...button,
      icon: isCustomButtonIconSource(button.icon)
        ? button.icon
        : normalizeButtonIconId(button.icon),
      glow: sanitizeGlow(button.glow),
      glowColor: sanitizeGlowColor(button.glowColor),
      iconGlow: sanitizeGlow(button.iconGlow),
      iconGlowColor: sanitizeIconGlowColor(button.iconGlowColor, button.accent),
      notePosition: sanitizeNotePosition(button.notePosition),
      grid,
    };

    placed.push(nextButton);
    return nextButton;
  });
}

export function createButton(seed = 1): DeckButton {
  return {
    id: createId("button"),
    label: `버튼 ${seed}`,
    hint: "옵션 창에서 동작을 설정하세요.",
    icon: getRandomButtonIconId(),
    accent: pickAccent(seed - 1),
    glow: 0,
    glowColor: "auto",
    iconGlow: 0,
    iconGlowColor: pickAccent(seed - 1),
    notePosition: "top-left",
    grid: { x: 0, y: 0, w: 1, h: 1 },
    action: {
      type: "openUrl",
      target: "https://example.com/",
    },
  };
}

export function createNoteButton(seed = 1): DeckButton {
  return {
    id: createId("button"),
    label: `메모 ${seed}`,
    hint: "간단한 메모를 표시하는 블럭입니다.",
    icon: "note",
    accent: pickAccent(seed - 1),
    glow: 0,
    glowColor: "auto",
    iconGlow: 0,
    iconGlowColor: pickAccent(seed - 1),
    notePosition: "top-left",
    grid: { x: 0, y: 0, w: 1, h: 1 },
    action: {
      type: "note",
      target: "메모를 입력하세요.",
    },
  };
}

export function createPage(seed = 1): DeckPage {
  return {
    id: createId("page"),
    name: `페이지 ${seed}`,
    description: "새 매크로 페이지입니다.",
    layout: {
      columns: 4,
      rows: 3,
    },
    buttons: [createButton(1)],
  };
}

export function createProfile(seed = 1): DeckProfile {
  return {
    id: createId("profile"),
    name: `프로필 ${seed}`,
    pages: [createPage(1)],
  };
}

function mergeDefaultButtons(state: DeckState): DeckState {
  const defaultButtons = sampleDeckState.profiles[0]?.pages[0]?.buttons ?? [];
  const firstProfile = state.profiles[0];
  const firstPage = firstProfile?.pages[0];

  if (!firstProfile || !firstPage || defaultButtons.length === 0) {
    return state;
  }

  const defaultButtonMap = new Map(defaultButtons.map((button) => [button.id, button]));
  const existingIds = new Set(firstPage.buttons.map((button) => button.id));
  const missingButtons = defaultButtons.filter((button) => !existingIds.has(button.id));
  let changed = missingButtons.length > 0;

  const mergedButtons = firstPage.buttons.map((button) => {
    return button;
  });

  if (!changed) {
    return state;
  }

  return {
    ...state,
    profiles: state.profiles.map((profile, profileIndex) =>
      profileIndex !== 0
        ? profile
        : {
            ...profile,
            pages: profile.pages.map((page, pageIndex) =>
              pageIndex !== 0
                ? page
                : {
                    ...page,
                    buttons: [...mergedButtons, ...missingButtons],
                  },
            ),
          },
    ),
  };
}

export function normalizeDeckState(state: DeckState): DeckState {
  const profiles =
    state.profiles.length > 0
      ? state.profiles.map((profile) => ({
          ...profile,
          pages:
            profile.pages.length > 0
              ? profile.pages.map((page) => {
                  const columns = Math.max(1, page.layout?.columns ?? 4);
                  const rows = Math.max(1, page.layout?.rows ?? 3);
                  return {
                    ...page,
                    layout: {
                      columns,
                      rows,
                    },
                    buttons: normalizeButtons(page.buttons, columns, rows),
                  };
                })
              : [createPage(1)],
        }))
      : [createProfile(1)];

  const activeProfile =
    profiles.find((profile) => profile.id === state.activeProfileId) ?? profiles[0];
  const activePage =
    activeProfile.pages.find((page) => page.id === state.activePageId) ??
    activeProfile.pages[0];

  return {
    profiles,
    activeProfileId: activeProfile.id,
    activePageId: activePage.id,
  };
}

export function loadDeckState(): DeckState {
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (!stored) {
    return normalizeDeckState(sampleDeckState);
  }

  try {
    return normalizeDeckState(mergeDefaultButtons(JSON.parse(stored) as DeckState));
  } catch {
    return normalizeDeckState(sampleDeckState);
  }
}

export function getNextButtonGrid(buttons: DeckButton[], columns: number, rows: number) {
  return findOpenGridPosition(buttons, 1, 1, columns, rows);
}

export function tryMoveButtonGrid(
  buttons: DeckButton[],
  buttonId: string,
  direction: "left" | "right" | "up" | "down",
  columns: number,
  rows: number,
) {
  const target = buttons.find((button) => button.id === buttonId);
  if (!target) {
    return null;
  }

  const offsets = {
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 },
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
  } as const;
  const offset = offsets[direction];
  const candidate = {
    ...target.grid,
    x: target.grid.x + offset.x,
    y: target.grid.y + offset.y,
  };

  return canPlaceGrid(buttons, candidate, buttonId, columns, rows) ? candidate : null;
}

export function tryResizeButtonGrid(
  buttons: DeckButton[],
  buttonId: string,
  axis: "w" | "h",
  delta: -1 | 1,
  columns: number,
  rows: number,
) {
  const target = buttons.find((button) => button.id === buttonId);
  if (!target) {
    return null;
  }

  const candidate = sanitizeGrid(
    {
      ...target.grid,
      [axis]: target.grid[axis] + delta,
    },
    columns,
    rows,
  );

  return canPlaceGrid(buttons, candidate, buttonId, columns, rows) ? candidate : null;
}

export function trySetButtonGrid(
  buttons: DeckButton[],
  buttonId: string,
  grid: DeckButtonGrid,
  columns: number,
  rows: number,
) {
  const candidate = sanitizeGrid(grid, columns, rows);
  return canPlaceGrid(buttons, candidate, buttonId, columns, rows) ? candidate : null;
}
