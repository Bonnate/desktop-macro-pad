export type ActionType =
  | "note"
  | "launchApp"
  | "openUrl"
  | "openPath"
  | "runPowerShell"
  | "serverAction";

export type NotePosition =
  | "top-left"
  | "top-center"
  | "top-right"
  | "center-left"
  | "center"
  | "center-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

export type ServerOperation = "toggle" | "start" | "stop" | "restart" | "openPage";

export interface DeckAction {
  type: ActionType;
  target: string;
  args?: string[];
  command?: string;
  serverId?: string;
  serverOperation?: ServerOperation;
}

export interface DeckButtonGrid {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DeckButton {
  id: string;
  label: string;
  hint: string;
  icon: string;
  accent: string;
  glow: number;
  glowColor?: string;
  iconGlow?: number;
  iconGlowColor?: string;
  notePosition?: NotePosition;
  action: DeckAction;
  grid: DeckButtonGrid;
}

export interface DeckPageLayout {
  columns: number;
  rows: number;
}

export interface DeckPage {
  id: string;
  name: string;
  description: string;
  layout: DeckPageLayout;
  buttons: DeckButton[];
}

export interface DeckProfile {
  id: string;
  name: string;
  pages: DeckPage[];
}

export interface DeckState {
  profiles: DeckProfile[];
  activeProfileId: string;
  activePageId: string;
}

export interface ServerDefinition {
  id: string;
  name: string;
  description: string;
  workingDirectory: string;
  startScriptPath: string;
  startArguments: string;
  stopScriptPath?: string | null;
  stopArguments: string;
  port?: number | null;
  healthUrl?: string | null;
  browserUrl?: string | null;
  pidFilePath?: string | null;
  logPaths: string[];
}

export type ServerState = "unknown" | "stopped" | "starting" | "running" | "error";

export interface ServerSnapshot {
  id: string;
  state: ServerState;
  summary: string;
  detail: string;
  pid?: number | null;
  portListening: boolean;
  healthOk: boolean;
}

export interface ServerSettings {
  configPath: string;
}
