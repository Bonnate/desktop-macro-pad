import { invoke } from "@tauri-apps/api/core";

function stringifyMessage(message: unknown) {
  if (typeof message === "string") {
    return message;
  }

  try {
    return JSON.stringify(message);
  } catch {
    return String(message);
  }
}

export async function logRuntimeEvent(source: string, message: unknown) {
  try {
    await invoke("log_runtime_event", {
      source,
      message: stringifyMessage(message),
    });
  } catch (error) {
    console.error("runtime log failed", error);
  }
}

export async function openLogFolder() {
  try {
    await invoke("open_log_folder");
  } catch (error) {
    console.error("open log folder failed", error);
  }
}
