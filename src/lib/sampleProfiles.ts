import type { DeckState } from "./types";

export const sampleDeckState: DeckState = {
  activeProfileId: "sample-workspace",
  activePageId: "sample-operations",
  profiles: [
    {
      id: "sample-workspace",
      name: "샘플 워크스페이스",
      pages: [
        {
          id: "sample-operations",
          name: "샘플 자동화",
          description: "앱 실행과 서버 제어 예시를 담은 공개용 샘플 패드입니다.",
          layout: {
            columns: 4,
            rows: 3,
          },
          buttons: [
            {
              id: "sample-web-api",
              label: "웹 API",
              hint: "샘플 웹 API 서버를 시작하거나 중지합니다.",
              icon: "chat",
              accent: "#ff7d4d",
              glow: 0,
              grid: { x: 0, y: 0, w: 1, h: 1 },
              action: {
                type: "serverAction",
                target: "샘플 웹 API",
                serverId: "sample-web-api",
                serverOperation: "toggle",
              },
            },
            {
              id: "sample-worker",
              label: "백그라운드 워커",
              hint: "샘플 작업 워커를 시작하거나 중지합니다.",
              icon: "play",
              accent: "#56f29d",
              glow: 0,
              grid: { x: 1, y: 0, w: 1, h: 1 },
              action: {
                type: "serverAction",
                target: "샘플 워커",
                serverId: "sample-worker",
                serverOperation: "toggle",
              },
            },
            {
              id: "sample-dashboard",
              label: "로컬 대시보드",
              hint: "샘플 대시보드 서버를 시작하거나 중지합니다.",
              icon: "layers",
              accent: "#69afff",
              glow: 0,
              grid: { x: 2, y: 0, w: 1, h: 1 },
              action: {
                type: "serverAction",
                target: "샘플 대시보드",
                serverId: "sample-dashboard",
                serverOperation: "toggle",
              },
            },
            {
              id: "sample-tool-open",
              label: "도구 열기",
              hint: "자주 쓰는 로컬 도구나 문서를 여는 예시 버튼입니다.",
              icon: "monitor",
              accent: "#d88cff",
              glow: 0,
              grid: { x: 3, y: 0, w: 1, h: 1 },
              action: {
                type: "openPath",
                target: "C:\\Path\\To\\Useful Tool.lnk",
              },
            },
            {
              id: "sample-status-page",
              label: "상태 페이지",
              hint: "상태 확인용 웹 페이지를 여는 예시 버튼입니다.",
              icon: "cursor",
              accent: "#ff9f6e",
              glow: 0,
              grid: { x: 0, y: 1, w: 1, h: 1 },
              action: {
                type: "openUrl",
                target: "https://example.com/status",
              },
            },
          ],
        },
      ],
    },
  ],
};
