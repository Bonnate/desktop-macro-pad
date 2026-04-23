import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { ServerSettings } from "../lib/types";

const STORAGE_KEY = "desktop-macro-pad.server-settings";

function loadSettings(): ServerSettings {
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (!stored) {
    return {
      configPath: "",
    };
  }

  try {
    return JSON.parse(stored) as ServerSettings;
  } catch {
    return {
      configPath: "",
    };
  }
}

export function useServerSettings() {
  const [settings, setSettings] = useState<ServerSettings>(loadSettings);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    const sync = () => setSettings(loadSettings());
    const handleStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        sync();
      }
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener("focus", sync);

    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("focus", sync);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    setLoading(true);
    void invoke<string>("detect_default_server_config_path")
      .then((configPath) => {
        if (cancelled || !configPath) {
          return;
        }

        setSettings((current) =>
          current.configPath.trim().length > 0
            ? current
            : {
                configPath,
              },
        );
      })
      .catch(() => {
        // Default path detection is best-effort; keep the stored setting if it fails.
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [settings.configPath]);

  const setConfigPath = (configPath: string) => {
    setSettings({
      configPath,
    });
  };

  return {
    settings,
    loading,
    setConfigPath,
  };
}
