import { useEffect, useMemo } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { logRuntimeEvent, openLogFolder } from "./lib/runtimeLog";
import MainDeckView from "./views/MainDeckView";
import OptionsView from "./views/OptionsView";

function App() {
  const currentWindow = useMemo(() => getCurrentWindow(), []);

  useEffect(() => {
    void logRuntimeEvent("frontend", `window mounted label=${currentWindow.label}`);

    const handleContextMenu = (event: MouseEvent) => {
      event.preventDefault();
      void logRuntimeEvent("frontend", `contextmenu open_log_folder label=${currentWindow.label}`);
      void openLogFolder();
    };

    const handleError = (event: ErrorEvent) => {
      void logRuntimeEvent(
        "frontend_error",
        `message=${event.message} filename=${event.filename} line=${event.lineno} column=${event.colno}`,
      );
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      void logRuntimeEvent("frontend_error", `unhandledrejection reason=${String(event.reason)}`);
    };

    window.addEventListener("contextmenu", handleContextMenu);
    window.addEventListener("error", handleError);
    window.addEventListener("unhandledrejection", handleUnhandledRejection);

    return () => {
      window.removeEventListener("contextmenu", handleContextMenu);
      window.removeEventListener("error", handleError);
      window.removeEventListener("unhandledrejection", handleUnhandledRejection);
    };
  }, [currentWindow]);

  if (currentWindow.label === "options") {
    return <OptionsView />;
  }

  return <MainDeckView />;
}

export default App;
