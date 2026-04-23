import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import type { ServerDefinition, ServerSnapshot } from "../lib/types";

export function useServerManager(configPath: string) {
  const [servers, setServers] = useState<ServerDefinition[]>([]);
  const [snapshots, setSnapshots] = useState<Record<string, ServerSnapshot>>({});
  const [loading, setLoading] = useState(false);
  const [loadedConfigPath, setLoadedConfigPath] = useState<string | null>(null);
  const [error, setError] = useState<string>("");
  const [busyServerId, setBusyServerId] = useState<string | null>(null);
  const loadRequestIdRef = useRef(0);

  const loadServers = async () => {
    const targetConfigPath = configPath;
    const requestId = loadRequestIdRef.current + 1;
    loadRequestIdRef.current = requestId;

    const isCurrentRequest = () => requestId === loadRequestIdRef.current;

    if (!configPath.trim()) {
      if (isCurrentRequest()) {
        setServers([]);
        setSnapshots({});
        setError("");
        setLoadedConfigPath(targetConfigPath);
      }
      return;
    }

    setLoading(true);
    setError("");

    try {
      const nextServers = await invoke<ServerDefinition[]>("load_server_config", {
        configPath,
      });
      if (isCurrentRequest()) {
        setServers(nextServers);
      }
    } catch (loadError) {
      if (isCurrentRequest()) {
        setServers([]);
        setSnapshots({});
        setError(loadError instanceof Error ? loadError.message : String(loadError));
      }
    } finally {
      if (isCurrentRequest()) {
        setLoadedConfigPath(targetConfigPath);
        setLoading(false);
      }
    }
  };

  const refreshStatuses = async () => {
    if (!configPath.trim()) {
      setSnapshots({});
      return;
    }

    try {
      const entries = await invoke<ServerSnapshot[]>("get_server_snapshots", {
        configPath,
      });
      setSnapshots(
        Object.fromEntries(entries.map((snapshot) => [snapshot.id, snapshot])),
      );
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : String(refreshError));
    }
  };

  useEffect(() => {
    void loadServers();
  }, [configPath]);

  useEffect(() => {
    if (!configPath.trim()) {
      return;
    }

    void refreshStatuses();
    const timer = window.setInterval(() => {
      void refreshStatuses();
    }, 5000);

    return () => {
      window.clearInterval(timer);
    };
  }, [configPath]);

  const runServerAction = async (
    serverId: string,
    operation: "toggle" | "start" | "stop" | "restart" | "openPage",
  ) => {
    if (!configPath.trim()) {
      return;
    }

    setBusyServerId(serverId);
    setError("");

    try {
      await invoke("run_server_action", {
        configPath,
        serverId,
        operation,
      });
      await refreshStatuses();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : String(actionError));
    } finally {
      setBusyServerId(null);
    }
  };

  const saveServers = async (nextServers: ServerDefinition[]) => {
    if (!configPath.trim()) {
      return;
    }

    setError("");
    await invoke("save_server_config", {
      configPath,
      servers: nextServers,
    });
    setServers(nextServers);
    await refreshStatuses();
  };

  return {
    servers,
    snapshots,
    loading,
    error,
    busyServerId,
    ready: !configPath.trim() || loadedConfigPath === configPath,
    loadServers,
    refreshStatuses,
    runServerAction,
    saveServers,
  };
}
