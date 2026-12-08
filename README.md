> **Desktop Macro Pad**: an on-screen macro pad for Windows (Tauri, React, TypeScript) to launch apps, open URLs and run PowerShell.

# Desktop Macro Pad

Windows용 데스크톱 매크로 패드 앱입니다.  
Tauri, React, TypeScript로 만들었고, 앱 실행, 폴더 열기, URL 열기, PowerShell 실행, 서버 제어 같은 작업을 버튼 그리드로 다룰 수 있게 구성했습니다.

## 주요 기능

- 여러 페이지를 가진 매크로 버튼 그리드
- 버튼 라벨, 색상, 아이콘, 액션 편집
- 앱 실행, 경로 열기, URL 열기, PowerShell 명령 실행
- 서버 시작, 중지, 재시작, 상태 확인용 액션 구조
- 로컬 상태 저장 기반의 샘플 프로필 제공
- 메인 창과 옵션 창이 분리된 Windows 데스크톱 앱 UI

## 기술 스택

- Tauri 2
- React 19
- TypeScript
- Vite
- Rust

## 개발 환경

Windows 기준으로 아래 환경이 필요합니다.

- Node.js
- Rust
- Tauri 빌드에 필요한 Visual Studio C++ Build Tools

## 실행 방법

```bash
npm install
npm run tauri dev
```

프런트엔드만 확인하려면 아래처럼 실행할 수 있습니다.

```bash
npm run dev
```

## 빌드

```bash
npm install
npm run tauri build
```

빌드 결과물은 Tauri 기본 출력 폴더에 생성됩니다.

## 공개 저장소 기준 안내

- 샘플 프로필에는 개인 PC 경로, 비밀값, 사내 서버 정보 등을 넣지 않는 것을 전제로 합니다.
- 공개 저장소에는 일반적인 예시 경로만 유지하고, 실제 운영 경로는 로컬 환경에서 직접 바꾸는 방식이 안전합니다.
- 서버 제어 기능을 확장할 경우 실행 스크립트 경로와 로그 경로는 문서화하고 민감한 정보는 분리하는 편이 좋습니다.
- 기본 서버 설정과 샘플 프로필은 공개용 예시 데이터만 포함하며, 내부 프로젝트 경로나 개인 환경 경로는 포함하지 않습니다.

## 현재 상태

이 저장소는 매크로 패드의 기본 구조와 편집 흐름을 갖춘 초기 버전입니다.  
실사용에 맞게 버튼 데이터 구조, 서버 설정, 액션 처리 로직을 프로젝트 환경에 맞춰 확장하는 것을 전제로 합니다.
