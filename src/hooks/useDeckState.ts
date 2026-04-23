import { useEffect, useMemo, useState } from "react";
import {
  createButton,
  createPage,
  createProfile,
  getNextButtonGrid,
  loadDeckState,
  normalizeDeckState,
  STORAGE_KEY,
  tryMoveButtonGrid,
  tryResizeButtonGrid,
  trySetButtonGrid,
} from "../lib/deckState";
import type { DeckAction, DeckButton, DeckPage, DeckProfile, DeckState } from "../lib/types";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function useDeckState() {
  const [state, setState] = useState<DeckState>(loadDeckState);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [state]);

  useEffect(() => {
    const syncFromStorage = () => {
      setState(loadDeckState());
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        syncFromStorage();
      }
    };

    window.addEventListener("storage", handleStorage);

    return () => {
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const updateState = (recipe: (draft: DeckState) => void) => {
    setState((current) => {
      const draft = clone(current);
      recipe(draft);
      return normalizeDeckState(draft);
    });
  };

  const activeProfile = useMemo(
    () =>
      state.profiles.find((profile) => profile.id === state.activeProfileId) ??
      state.profiles[0],
    [state.activeProfileId, state.profiles],
  );

  const activePage = useMemo(
    () =>
      activeProfile.pages.find((page) => page.id === state.activePageId) ??
      activeProfile.pages[0],
    [activeProfile.pages, state.activePageId],
  );

  const setActiveProfile = (profileId: string) => {
    updateState((draft) => {
      const profile = draft.profiles.find((entry) => entry.id === profileId);
      if (!profile) {
        return;
      }

      draft.activeProfileId = profile.id;
      draft.activePageId = profile.pages[0]?.id ?? draft.activePageId;
    });
  };

  const setActivePage = (pageId: string) => {
    updateState((draft) => {
      draft.activePageId = pageId;
    });
  };

  const updateProfile = (profileId: string, patch: Partial<DeckProfile>) => {
    updateState((draft) => {
      draft.profiles = draft.profiles.map((profile) =>
        profile.id === profileId ? { ...profile, ...patch } : profile,
      );
    });
  };

  const addProfile = () => {
    const profile = createProfile(state.profiles.length + 1);

    updateState((draft) => {
      draft.profiles.push(profile);
      draft.activeProfileId = profile.id;
      draft.activePageId = profile.pages[0].id;
    });

    return profile.id;
  };

  const deleteProfile = (profileId: string) => {
    updateState((draft) => {
      draft.profiles = draft.profiles.filter((profile) => profile.id !== profileId);
    });
  };

  const updatePage = (pageId: string, patch: Partial<DeckPage>, profileId?: string) => {
    const targetProfileId = profileId ?? state.activeProfileId;

    updateState((draft) => {
      draft.profiles = draft.profiles.map((profile) =>
        profile.id !== targetProfileId
          ? profile
          : {
              ...profile,
              pages: profile.pages.map((page) =>
                page.id === pageId ? { ...page, ...patch } : page,
              ),
            },
      );
    });
  };

  const addPage = (profileId = state.activeProfileId) => {
    const profile =
      state.profiles.find((entry) => entry.id === profileId) ?? activeProfile;
    const page = createPage(profile.pages.length + 1);

    updateState((draft) => {
      draft.profiles = draft.profiles.map((entry) =>
        entry.id === profileId
          ? {
              ...entry,
              pages: [...entry.pages, page],
            }
          : entry,
      );
      draft.activeProfileId = profileId;
      draft.activePageId = page.id;
    });

    return page.id;
  };

  const deletePage = (pageId: string, profileId = state.activeProfileId) => {
    updateState((draft) => {
      draft.profiles = draft.profiles.map((profile) =>
        profile.id !== profileId
          ? profile
          : {
              ...profile,
              pages: profile.pages.filter((page) => page.id !== pageId),
            },
      );
    });
  };

  const updateButton = (
    buttonId: string,
    patch: Partial<DeckButton>,
    pageId = state.activePageId,
  ) => {
    updateState((draft) => {
      draft.profiles = draft.profiles.map((profile) =>
        profile.id !== draft.activeProfileId
          ? profile
          : {
              ...profile,
              pages: profile.pages.map((page) =>
                page.id !== pageId
                  ? page
                  : {
                      ...page,
                      buttons: page.buttons.map((button) =>
                        button.id === buttonId ? { ...button, ...patch } : button,
                      ),
                    },
              ),
            },
      );
    });
  };

  const updateButtonAction = (
    buttonId: string,
    action: DeckAction,
    pageId = state.activePageId,
  ) => {
    updateButton(buttonId, { action }, pageId);
  };

  const addButton = (pageId = state.activePageId) => {
    const page = activeProfile.pages.find((entry) => entry.id === pageId) ?? activePage;
    const button = createButton(page.buttons.length + 1);
    const nextGrid = getNextButtonGrid(
      page.buttons,
      page.layout.columns,
      page.layout.rows,
    );
    if (!nextGrid) {
      return "";
    }
    button.grid = nextGrid;

    updateState((draft) => {
      draft.profiles = draft.profiles.map((profile) =>
        profile.id !== draft.activeProfileId
          ? profile
          : {
              ...profile,
              pages: profile.pages.map((entry) =>
                entry.id === pageId
                  ? {
                      ...entry,
                      buttons: [...entry.buttons, button],
                    }
                  : entry,
              ),
            },
      );
    });

    return button.id;
  };

  const deleteButton = (buttonId: string, pageId = state.activePageId) => {
    updateState((draft) => {
      draft.profiles = draft.profiles.map((profile) =>
        profile.id !== draft.activeProfileId
          ? profile
          : {
              ...profile,
              pages: profile.pages.map((page) =>
                page.id !== pageId
                  ? page
                  : {
                      ...page,
                      buttons: page.buttons.filter((button) => button.id !== buttonId),
                    },
              ),
            },
      );
    });
  };

  const moveButton = (
    buttonId: string,
    direction: "left" | "right" | "up" | "down",
    pageId = state.activePageId,
  ) => {
    updateState((draft) => {
      draft.profiles = draft.profiles.map((profile) =>
        profile.id !== draft.activeProfileId
          ? profile
          : {
              ...profile,
              pages: profile.pages.map((page) => {
                if (page.id !== pageId) {
                  return page;
                }

                const nextGrid = tryMoveButtonGrid(
                  page.buttons,
                  buttonId,
                  direction,
                  page.layout.columns,
                  page.layout.rows,
                );
                if (!nextGrid) {
                  return page;
                }

                return {
                  ...page,
                  buttons: page.buttons.map((button) =>
                    button.id === buttonId ? { ...button, grid: nextGrid } : button,
                  ),
                };
              }),
            },
      );
    });
  };

  const resizeButton = (
    buttonId: string,
    axis: "w" | "h",
    delta: -1 | 1,
    pageId = state.activePageId,
  ) => {
    updateState((draft) => {
      draft.profiles = draft.profiles.map((profile) =>
        profile.id !== draft.activeProfileId
          ? profile
          : {
              ...profile,
              pages: profile.pages.map((page) => {
                if (page.id !== pageId) {
                  return page;
                }

                const nextGrid = tryResizeButtonGrid(
                  page.buttons,
                  buttonId,
                  axis,
                  delta,
                  page.layout.columns,
                  page.layout.rows,
                );
                if (!nextGrid) {
                  return page;
                }

                return {
                  ...page,
                  buttons: page.buttons.map((button) =>
                    button.id === buttonId ? { ...button, grid: nextGrid } : button,
                  ),
                };
              }),
            },
      );
    });
  };

  const setButtonGrid = (
    buttonId: string,
    grid: DeckButton["grid"],
    pageId = state.activePageId,
  ) => {
    updateState((draft) => {
      draft.profiles = draft.profiles.map((profile) =>
        profile.id !== draft.activeProfileId
          ? profile
          : {
              ...profile,
              pages: profile.pages.map((page) => {
                if (page.id !== pageId) {
                  return page;
                }

                const nextGrid = trySetButtonGrid(
                  page.buttons,
                  buttonId,
                  grid,
                  page.layout.columns,
                  page.layout.rows,
                );
                if (!nextGrid) {
                  return page;
                }

                return {
                  ...page,
                  buttons: page.buttons.map((button) =>
                    button.id === buttonId ? { ...button, grid: nextGrid } : button,
                  ),
                };
              }),
            },
      );
    });
  };

  return {
    state,
    activeProfile,
    activePage,
    setActiveProfile,
    setActivePage,
    updateProfile,
    addProfile,
    deleteProfile,
    updatePage,
    addPage,
    deletePage,
    updateButton,
    updateButtonAction,
    addButton,
    deleteButton,
    moveButton,
    resizeButton,
    setButtonGrid,
  };
}
