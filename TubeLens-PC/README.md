# TubeLens Desktop 0.1.46

쇼츠 하단 진행바를 클릭하거나 드래그해 재생 위치를 바꿀 수 있습니다. 진행바에 키보드 초점을 두면 좌우 방향키로 5초씩 이동할 수 있습니다. 번역 연결은 필요하지 않습니다.

[한국어](#한국어) · [English](#english)

## 한국어

**자막과 재생 시간** — 시간 정보가 있는 자막은 이어진 문장을 함께 번역한 뒤 원래 표시 시간과 번역문의 단어 경계에 맞춰 나눕니다. 영상에서 현재 자막만 제공하는 경우에는 다음 문장을 미리 알 수 없습니다.

**TL 음성 번역에 맞춰 동영상 지연**과 **동영상에 맞춰 채팅 지연**은 기본적으로 꺼져 있습니다. 기존 자막은 최대 60초 앞까지 미리 번역하며 재생을 시작하거나 위치를 옮길 때도 영상을 멈추지 않습니다. 번역이 늦으면 원문 자막이 먼저 보일 수 있습니다. TL 음성 인식은 재생 중인 영상과 소리를 기기에서 임시로 처리해 보통 10~26초 뒤에 표시합니다. 처리 속도가 느리면 지난 자막을 건너뜁니다. 지연 중 탐색하면 TL을 다시 눌러야 합니다. 재인코딩으로 화질이 낮아지거나 기기 부하가 늘 수 있습니다. 채팅 지연을 켜면 TL이 지연한 영상 시점에 맞춰 같은 사이트의 새 채팅을 표시합니다.

**자막이 없는 영상** — 역할별 모델에서 음성 인식과 자막 번역을 선택하고 적용합니다. 고품질은 연결된 GPT-6.3 Astra를 우선합니다. 영상 위에 마우스를 올려 오른쪽 위의 **TL · 음성 번역**을 누르고 전송 대상을 확인합니다. 다른 탭에서도 이 영상의 번역과 API 과금이 계속될 수 있습니다. 중지하려면 TL을 다시 누르세요. 같은 탭에서 같은 영상과 번역 설정으로 다시 켜면 확인창을 생략합니다. **제작자 자막 우선**이 켜져 있으면 TL을 누른 후 확인을 선택해 이번 영상만 음성 번역으로 전환하거나, 취소를 선택해 기존 자막 설정을 유지할 수 있습니다. YouTube 자동 생성 자막은 제외합니다. Windows 시험판에서 로컬 Whisper는 별도로 준비된 모델과 실행기가 필요합니다. Windows에서 클라우드 음성 인식에는 OpenAI, Google Gemini, xAI, Groq, DeepSeek, OpenRouter, Qwen(싱가포르), Z.ai, MiniMax 중 선택한 서비스의 API 키가 필요하며 ChatGPT 로그인은 텍스트에만 사용할 수 있습니다. 모델 접근 권한과 요금은 계정마다 다릅니다. 재생한 음성을 처리하므로 지연이 있으며, 느린 처리 중에는 오래된 대기 구간이 생략될 수 있습니다. 보호된 영상이나 브라우저가 오디오 트랙을 제공하지 않는 경우에는 이용할 수 없습니다. 화자와 발화 시간이 인식되면 겹치는 대사를 별도 줄에 표시합니다. 화자가 빠르게 바뀌면 이전 대사를 최대 1.6초 더 표시합니다. A와 B는 각 음성 구간 안에서만 구분되며, 동영상 지연을 끄면 결과가 도착한 시점부터 표시됩니다.

Gemini 설정에서 이전 모델이 사라졌다면 텍스트 생성 모델을 직접 선택하세요. 자동 번역을 켜기 전에 짧은 예문으로 연결을 시험할 수 있습니다. 테스트에도 API 사용료가 발생할 수 있습니다. 잘못된 요청으로 자동 번역이 중지되면 모델과 키를 확인하고 연결을 다시 시험하세요. 요청 횟수와 토큰 수는 이 기기에서 확인한 값입니다. 제공자가 사용량을 반환하지 않은 경우 실제 토큰 합계와 다를 수 있습니다.

댓글과 채팅은 처음에 최대 3개를 번역합니다. ChatGPT와 OpenAI API에서는 완성된 줄부터 표시하고, 자막은 재생 위치에서 최대 60초 앞까지 준비합니다. 같은 탭에서 최근 영상 세 개로 돌아가면 메모리에 남은 댓글과 자막 번역을 다시 사용합니다. 새로고침하거나 번역 연결을 해제하면 이 기록은 사라집니다.

설정의 **분당 클라우드 번역 요청 수**를 1~60회로 조절할 수 있습니다. 기본값은 12회입니다. 여러 문장을 한 번에 요청할 수 있으며, 한도를 높이면 사용량이나 API 비용이 늘 수 있습니다. TL 음성 자막은 이 한도에서 제외되므로 사용량이 늘 수 있습니다. 영상 지연을 켠 상태에서 API 음성 인식을 이용하면 서로 다른 두 구간을 동시에 처리할 수 있습니다. TL 위에 마우스를 올리면 처리 시간과 누락 통계를 볼 수 있습니다. 서비스 제공자의 한도는 별도로 적용됩니다. 일시적인 제한 중에도 영상은 계속 재생되며 일부 자막이 빠질 수 있습니다. 같은 영상이 자동 반복되면 이번 재생에서 번역한 자막을 재사용합니다. 다음 영상에서는 자동으로 종료합니다.

긴 댓글은 더보기를 누르기 전에도 페이지에 불러온 본문을 번역합니다. 번역 표시는 화면의 댓글이 처리 중이거나 다음 묶음과 짧은 재시도를 기다리는 동안 유지됩니다.

Windows에서 자동 번역을 시작할 때 명령창이 보이면 0.1.6 이상 Windows 설치 프로그램을 한 번 다시 실행해 주세요. 확장 자동 업데이트는 Windows 실행 파일을 교체하지 않습니다.

기본 지원 환경은 Windows x64의 Chrome입니다. 다른 브라우저 및 운영체제는 실험적 지원입니다. Windows의 Chrome에서 ChatGPT로 로그인한 뒤 공개 영상의 제목·설명 수동 번역과 제작자 자막·댓글·실시간 채팅 자동 번역을 확인했습니다.

### 간편 설치

1. 운영체제와 CPU에 맞는 **TubeLens-PC-Setup** 파일을 골라 압축을 모두 풉니다. Windows와 Linux는 Intel/AMD 64비트에 `x64`, ARM 64비트에 `arm64`를 선택합니다. Mac은 Intel에 `darwin-x64`, Apple Silicon에 `darwin-arm64`를 선택합니다. 설치 파일의 SHA-256은 함께 제공되는 `SHA256SUMS.txt`에 있습니다.
2. 압축을 푼 폴더에서 아래 파일을 엽니다. 공식 Node.js v24.24.0 런타임이 포함되어 있어 Node.js를 시스템에 설치하거나 터미널에 명령을 입력할 필요가 없습니다. 브라우저는 미리 설치해 둡니다. [Node.js 릴리스와 체크섬](https://nodejs.org/en/blog/release/v24.24.0/#shasums)

   | 운영체제 | 실행 파일 | 환경 |
   | --- | --- | --- |
   | Windows 10 이상 | `Install TubeLens.exe` | Windows에 포함된 .NET Framework |
   | macOS 13.5 이상 | `Install TubeLens.command` | Finder에서 열면 시스템 대화상자가 표시됩니다. Terminal이 함께 열릴 수 있습니다. |
   | Linux | `Install TubeLens.sh` | 파일 관리자에서 **프로그램으로 실행**을 선택합니다. glibc 2.28 이상과 Zenity 또는 KDialog가 필요합니다. 필요하면 데스크톱 소프트웨어 센터에서 대화상자 도구를 설치합니다. |

   이 설치 프로그램은 별도 배포 서명을 하지 않았습니다. 운영체제나 조직 정책에서 실행을 제한할 수 있습니다. 신뢰하는 출처에서 받은 압축 파일만 사용합니다. [번들 런타임 지원 환경](https://github.com/nodejs/node/blob/v24.24.0/BUILDING.md#platform-list)

3. 설치 화면에서 사용할 브라우저를 고르고 **등록 또는 업데이트**를 선택합니다. 필요하면 먼저 브라우저를 완전히 종료합니다. 등록은 현재 OS 사용자 기준이며 관리자 권한이나 `sudo`가 필요 없습니다. 연결 프로그램과 런타임은 `~/.tubelens-desktop/` 하위에 복사됩니다.
4. 브라우저에서 설치 화면에 표시된 확장 관리 주소를 엽니다. 기존 관리형 확장은 제거하지 말고 새로고침한 뒤 YouTube 탭도 새로고침합니다. 처음 설치할 때는 다음과 같이 진행합니다. **개발자 모드**를 켜고 **압축해제된 확장 프로그램 로드**에서 설치 화면에 표시된 사용자 `extension` 폴더를 선택합니다. Firefox 140 이상에서는 **임시 부가 기능 로드**에서 압축을 푼 폴더의 `firefox/manifest.json`을 선택합니다. Firefox를 쓰는 동안에는 압축을 푼 폴더를 보관하고, 브라우저를 재시작할 때마다 부가 기능을 다시 로드합니다. [Chrome](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) · [Edge](https://learn.microsoft.com/microsoft-edge/extensions-chromium/getting-started/extension-sideloading) · [Firefox](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Your_first_WebExtension#installing) · [Vivaldi](https://help.vivaldi.com/desktop/appearance-customization/extensions/) · [웨일](https://developers.whale.naver.com/tutorials/debugging/)

### 브라우저 등록 경로

| 브라우저 | 운영체제 | 확장 관리 |
| --- | --- | --- |
| Chrome | Windows, macOS, Linux | `chrome://extensions` |
| Edge | Windows, macOS, Linux | `edge://extensions` |
| Chromium | Windows, macOS, Linux | `chrome://extensions` |
| Brave | Windows, macOS, Linux | `brave://extensions` |
| Vivaldi | Windows, macOS, Linux | `vivaldi://extensions` |
| Firefox 140+ | Windows, macOS, Linux | `about:debugging#/runtime/this-firefox` |
| Opera, 네이버 웨일 | Windows 실험적 지원 | `opera://extensions`, `whale://extensions` |

Windows에서는 Chrome, Brave, Vivaldi, Opera, 웨일이 Chrome 호스트 등록을 공유합니다. Opera와 웨일의 실제 연결은 검증 전입니다. 웨일에서 연결에 실패하면 Chrome 또는 Edge에서 사용합니다. Windows Chromium은 별도 Chromium 키를 사용합니다. macOS에서는 Chrome과 Brave가 호스트를 공유합니다. 쓰는 브라우저마다 등록할 수 있으며 공유 호스트는 마지막 등록이 제거될 때 삭제됩니다. [Chromium 등록 소스](https://chromium.googlesource.com/chromium/src/+/main/chrome/browser/extensions/api/messaging/launch_context_win.cc) · [KeePassXC 등록 소스](https://github.com/keepassxreboot/keepassxc/blob/develop/src/browser/NativeMessageInstaller.cpp) · [Opera 포럼](https://forums.opera.com/topic/44677/can-t-integrate-download-manager-into-opera/19?lang=en-GB) · [Brave macOS 등록 소스](https://github.com/brave/brave-core/blob/master/app/brave_main_delegate.cc)

### 소스 ZIP으로 수동 설치

`TubeLens-PC-0.1.46.zip`은 확장과 연결 프로그램의 소스 번들입니다. 이 방식에는 Node.js 22 이상이 필요합니다. 압축을 풀고 `setup.mjs`가 있는 폴더에서 `node setup.mjs install <브라우저>`를 실행한 후 위 표의 주소에서 확장을 로드합니다. 브라우저 이름은 `chrome`, `edge`, `chromium`, `brave`, `vivaldi`, `firefox`, `opera`, `whale`입니다. `node setup.mjs check <브라우저>`로 상태를 확인할 수 있습니다.

### ChatGPT 연결

브라우저의 TubeLens 아이콘에서 설정을 열고, 문구를 OpenAI에 전송하는 데 동의한 뒤 **Continue with ChatGPT**를 누릅니다. 브라우저의 OpenAI 로그인 화면에서 본인 계정으로 권한을 승인하고 TubeLens 설정으로 돌아옵니다. 해당 계정에 제공되는 모델과 번역 언어를 선택합니다. 이 흐름에는 별도 API 키가 필요 없습니다. 번역은 본인 ChatGPT 계정의 플랜 사용량이나 크레딧을 사용합니다. [OpenAI 로그인 안내](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) · [ChatGPT 사용량 설정](https://chatgpt.com/settings/usage)

Windows에서는 같은 브라우저 프로필과 Windows 계정에서 전송 동의가 유효하면 브라우저나 연결 프로그램을 다시 시작해도 연결을 복원합니다. 저장된 연결이 없으면 한 번 로그인하세요. macOS와 Linux에서는 세션이 연결 프로그램의 메모리에 보관되므로 종료 후 다시 로그인합니다. [개인정보 처리 안내](PRIVACY.md)

### Ollama로 이 컴퓨터에서 번역

1. TubeLens 설정에서 Ollama를 선택하면 연결 프로그램이 기기의 하드웨어 정보와 설치된 로컬 모델 목록을 조회합니다. Ollama가 실행 중이지 않으면 공식 설치 페이지에서 최신 버전을 받아 실행한 뒤 TubeLens에서 모델 목록을 새로고침합니다. 로컬 실행을 지정하는 `:local`을 지원하는 Ollama 버전이 필요합니다. 이전 버전에서는 목록을 조회할 수 있어도 번역에 실패할 수 있습니다. [Ollama 공식 다운로드](https://ollama.com/download)
2. **로컬 Ollama로 번역 허용**에 체크합니다. 설치된 로컬 모델은 목록에서 선택할 수 있습니다. 새 모델이 필요하면 `qwen3:1.7b`, `qwen3:4b-instruct`, `qwen3:8b`, `gemma3:12b` 중 하나의 설치 버튼을 누릅니다. 다운로드 진행률을 확인하거나 도중에 취소할 수 있으며, 설치에 성공하면 해당 모델이 번역용으로 선택됩니다.
3. 번역 언어를 선택합니다. 자동 번역을 사용하려면 설정에서 별도로 켠 뒤 자막, 댓글 또는 실시간 채팅 중 필요한 항목을 선택합니다.

연결 프로그램은 이 컴퓨터의 루프백 주소 `127.0.0.1:11434`로만 Ollama에 연결합니다. 번역은 설치된 모델로 기기에서 처리하며, 새 모델 다운로드에는 인터넷 연결이 필요합니다. 모델 추천에는 감지된 메모리와 여유 디스크 공간 등을 사용합니다. 번역 속도나 품질은 실측하지 않습니다. [개인정보 처리 안내](PRIVACY.md)

### 사용 범위와 한계

원문을 함께 표시할 때 제목·설명·댓글·실시간 채팅의 표시 순서를 선택할 수 있습니다. 기본값은 번역 먼저입니다. 원문 먼저를 선택하면 번역문이 작은 회색 글씨로 아래에 표시됩니다. 자막은 기존 방식을 유지합니다.

- `www.youtube.com`과 `m.youtube.com`의 시청 페이지에서 **번역** 버튼으로 제목과 설명을 번역할 수 있습니다. 번역 언어는 17개입니다.
- 자동 번역은 처음에 꺼져 있습니다. 설정에서 켠 뒤 자막, 댓글, 실시간 채팅 중 필요한 항목을 선택합니다. 자막 자동 번역을 켜면 사용 가능한 자막을 자동으로 켭니다. 직접 끄면 현재 영상에서 다시 켜지지 않습니다. **자막 원문 언어 우선순위**에서 원하는 언어를 순서대로 추가하세요. 기본 순서는 한국어 → 일본어 → 영어 → 기타 언어입니다. **자동 생성 자막 허용**을 켜면 제작자 자막이 없을 때 자동 생성 자막을 사용합니다. YouTube 자동 번역 트랙은 제외하며 번역 대상과 같은 언어의 자막은 전송하지 않습니다.
- 자동 댓글 번역은 열린 댓글창의 화면에 보이는 댓글·답글을 대상으로 합니다. **스크롤하기 전에 아래 댓글 최대 6개 미리 번역**을 켜면 화면 바로 아래에서 이미 불러온 댓글도 최대 6개까지 번역합니다. 이 옵션의 기본값은 꺼짐입니다. 숨겨졌거나 열지 않은 댓글 영역은 제외합니다. 실시간 채팅은 영상 지연과 채팅 동기화를 켜면 표시를 기다리는 메시지도 미리 번역할 수 있습니다.
- 데스크톱판은 광고 차단을 지원하지 않습니다. Chrome 시크릿 창과 Edge InPrivate 창에서는 번역을 사용할 수 없습니다. YouTube가 페이지 구조나 자막 형식을 바꾸면 일부 기능이 동작하지 않을 수 있습니다. 모델 답변이나 계정 한도에 따라 번역이 늦거나 실패할 수 있습니다.
- 이 버전은 OS 사용자당 ChatGPT 등록 하나를 재사용합니다. 여러 계정이나 워크스페이스를 관리하는 화면은 제공하지 않습니다.
- 이 ZIP은 Node.js 연결 프로그램을 실행할 수 있는 데스크톱 브라우저용입니다. 스마트폰에서는 Android 앱을 별도로 사용합니다. 모바일 브라우저와 iOS에서 이 데스크톱 확장을 사용하는 방법은 제공하지 않습니다.

### 번역 프롬프트

설정에서 **번역 프롬프트** 탭을 열고 자주 쓰는 표현이나 말투를 적은 뒤 저장하세요. 예를 들어 “推し는 최애로 옮기고, 채팅은 편하게 말하되 인터뷰 답변은 존댓말로 써 주세요.”처럼 작성할 수 있습니다. 최대 1,000자까지 저장하며, 지침을 비우고 저장하거나 초기화하면 기본 번역으로 돌아갑니다.

자막, 댓글, 실시간 채팅, 제목, 설명과 직접 작성하는 초안에 공통으로 적용됩니다. 번역 서비스를 바꿔도 지침은 유지됩니다. 클라우드 번역을 사용할 때는 지침이 선택한 서비스로 전송되므로 민감한 정보를 넣지 마세요.

### 초안 번역

댓글·답글·실시간 채팅 입력란에 초안을 작성한 뒤 옆의 **번역**을 누르세요. 번역할 언어를 골라 **번역**을 다시 누르면 결과를 미리 볼 수 있습니다. **복사**하거나 **입력란에 넣기**를 선택하고, 내용을 확인한 뒤 YouTube에서 직접 게시하세요.

### 미검증 환경

- macOS와 Linux의 등록 경로, 파일 권한과 제거 동작은 임시 디렉터리를 사용하는 자동 테스트의 대상입니다. 추가 브라우저와 macOS·Linux에서 설치 화면 및 실제 브라우저 연결은 검증 전입니다. 설치 대상은 안정판 브라우저의 기본 사용자 데이터 경로입니다. Linux Snap·Flatpak 패키지와 별도 사용자 데이터 디렉터리는 검증 전입니다. Linux Chrome과 Chromium에서는 절대 경로인 CHROME_CONFIG_HOME 또는 XDG_CONFIG_HOME을, Brave·Edge·Vivaldi는 절대 경로인 XDG_CONFIG_HOME을 인식합니다.

### 제거

1. TubeLens 설정에서 연결했던 클라우드 서비스를 선택하고 **연결 해제 및 동의 철회** 또는 **API 키 삭제**를 누릅니다. Windows에서는 이 프로필에 저장된 인증 정보도 지웁니다. ChatGPT 갱신 토큰이 있으면 OpenAI에 폐기를 요청합니다. 원격 폐기를 확인할 수 없다면 ChatGPT 설정에서도 TubeLens 연결을 확인합니다. [ChatGPT 설정](https://chatgpt.com/settings)
2. 브라우저의 확장 관리 페이지에서 TubeLens를 제거합니다. Firefox는 `about:debugging#/runtime/this-firefox`에서 임시 부가 기능을 제거하거나 브라우저를 종료합니다.
3. 브라우저를 종료한 뒤 간편 설치에서 해당 브라우저의 **등록 제거**를 선택합니다. 소스 ZIP으로 설치했다면 `node setup.mjs remove <브라우저>`를 실행합니다. Windows에서 확장만 제거하면 해당 프로필의 암호화된 인증 정보 파일이 남을 수 있습니다. 공유 호스트의 마지막 등록을 제거하면 남은 인증 정보 파일과 호스트 파일, 번들 런타임을 삭제합니다. 스크립트는 재로그인에 쓰는 로컬 등록 ID 파일 두 개를 보존합니다. TubeLens를 모든 브라우저에서 제거했고 등록 정보도 지우려면 `~/.tubelens-desktop/chatgpt-client.json`과 `~/.tubelens-desktop/chatgpt-host.json`을 삭제합니다.

TubeLens에서 연결을 해제하거나 TubeLens를 제거해도 설치된 모델은 Ollama에 남습니다.

### 라이선스

TubeLens Desktop 소스에는 GNU General Public License v3.0 only(`GPL-3.0-only`)가 적용됩니다. TubeLens는 YouTube, Google, OpenAI와 제휴하지 않은 독립 프로젝트입니다. 포함된 Node.js의 라이선스와 제3자 고지는 설치본의 `runtime/LICENSE`에 있습니다. [TubeLens 라이선스 전문](LICENSE)

## English

**Subtitle timing** — TubeLens groups adjacent timed cues into sentences and divides the translation at word boundaries according to the original durations. Only visible text can be translated when the player provides no future cues.

**Video delay** and **chat delay** default to off. Existing subtitles are translated up to 60 seconds ahead without pausing at startup or after seeking. Original captions may appear first if translation is still in progress. With TL speech recognition, TubeLens buffers a local copy of audio and video, typically for 10–26 seconds, and skips expired results. Press TL again after seeking. Re-encoding can reduce image quality and increase device load. Optional chat delay displays new same-origin chat messages as delayed TL playback reaches their arrival time.

**Videos without captions** — Assign speech recognition and a caption translation model under role settings. Apply the plan, move your pointer over the video, press **TL · Voice translation** at the top right and confirm the destinations. Translation and any API charges continue when you switch tabs. Press TL again to stop. Restarting on the same video in this tab with unchanged destinations skips repeat confirmation. **Prefer creator captions** is on by default. On a video with creator captions, press TL and select OK to use speech translation for this video, or Cancel to keep the current caption settings. YouTube auto-generated captions do not trigger this preference. On Windows, use an API key from OpenAI, Google Gemini, xAI, Groq, DeepSeek, OpenRouter, Qwen (Singapore), Z.ai or MiniMax for audio, or configure a local Whisper worker. ChatGPT sign-in is for text only. Account access and billing vary. Captions lag playback during recognition and translation. Slow models can skip older queued chunks. Protected media and inaccessible audio tracks are unsupported. When the model supplies speaker timing, overlapping lines appear separately. In quick exchanges the previous speaker’s line can stay visible up to 1.6 seconds longer. Letters are local to each short audio chunk. With video delay off, timing starts when the translation arrives.

If your Gemini selection is missing, choose a text generation model. Test the connection with a short sample before enabling automatic translation. The test may incur API charges. If invalid requests pause translation, check the model and key and test again. Local request counts and reported token totals may differ from your bill, especially when a provider omits usage details.

TubeLens starts with up to three comments or chat messages. ChatGPT and the OpenAI API can display individual translations as they finish. Captions are prepared up to 60 seconds ahead. Within the same tab, recent comments and captions from up to three previous videos can be reused from memory. Reloading the page or disconnecting the translation service clears these results.

Set **Cloud requests per minute** to a value from 1 to 60. The default is 12. A single request may include several lines. Increasing the limit can increase plan usage or API charges. TL voice captions are excluded from this limit and may increase usage. With video delay enabled, API speech recognition can process two distinct clips concurrently. Hover over TL to check processing time and missed captions. Provider limits still apply. Playback continues during short cooldowns and some captions may be missing. Automatic loops reuse translated lines from this session. Moving to a different video ends the session.

TubeLens can translate the loaded text of a collapsed comment without expanding it. The activity ring stays visible between batches and during short retries.

Click or drag the progress bar below a Short to seek. With the slider focused, press Left or Right to move five seconds. No translation connection is required.

If a command window flashes when translation starts on Windows, run the Windows installer for 0.1.6 or later once. Automatic extension updates leave the Windows launcher in place.

The primary desktop target is Chrome on Windows x64. Other browsers and platforms are experimental. In Chrome on Windows, we signed in with ChatGPT and verified manual title and description translation and automatic translation of creator captions, comments and live chat on public videos.

### Guided installation

1. Choose the **TubeLens-PC-Setup** archive for the operating system and processor, then extract all files. For Windows and Linux, choose `x64` for 64-bit Intel or AMD, or `arm64` for 64-bit ARM. On Mac, use `darwin-x64` for Intel or `darwin-arm64` for Apple silicon. Compare the archive's checksum with the accompanying `SHA256SUMS.txt`.
2. Open the file below in the extracted folder. The official Node.js v24.24.0 runtime is included. The guided setup uses the runtime locally and requires no terminal commands or separate Node.js installation. Install the browser first. [Node.js release and checksums](https://nodejs.org/en/blog/release/v24.24.0/#shasums)

   | Operating system | Open | Requirements |
   | --- | --- | --- |
   | Windows 10 or later | `Install TubeLens.exe` | .NET Framework included in Windows |
   | macOS 13.5 or later | `Install TubeLens.command` | Open in Finder to show the system setup dialogs. Terminal may open alongside them. |
   | Linux | `Install TubeLens.sh` | Choose **Run as a Program** in the file manager. Requires glibc 2.28 or later and Zenity or KDialog. Install a dialog tool from your desktop software center if needed. |

   This installer has no independent distribution signature. Your operating system or organization may restrict its launch. Use an archive from a source you trust. [Bundled runtime platform requirements](https://github.com/nodejs/node/blob/v24.24.0/BUILDING.md#platform-list)

3. Select the browser and choose **Register or update**. Close the browser first if needed. This registers the Native Messaging helper for your OS user. Administrator privileges and `sudo` are unnecessary. The installer copies the helper and runtime under `~/.tubelens-desktop/`.
4. Open the extensions page shown in the installer. For a managed upgrade, keep the existing extension, reload it, and refresh open YouTube tabs. For first-time setup, follow the remaining steps. Enable **Developer mode**, choose **Load unpacked**, and select the per-user `extension` folder shown by the installer. In Firefox 140 or later, choose **Load Temporary Add-on** and select `firefox/manifest.json` from the extracted archive. Keep the extracted files and load the add-on again each time Firefox restarts. [Chrome](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) · [Edge](https://learn.microsoft.com/microsoft-edge/extensions-chromium/getting-started/extension-sideloading) · [Firefox](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Your_first_WebExtension#installing) · [Vivaldi](https://help.vivaldi.com/desktop/appearance-customization/extensions/) · [Whale](https://developers.whale.naver.com/tutorials/debugging/)

### Browser registration paths

| Browser | Operating systems | Extension management |
| --- | --- | --- |
| Chrome | Windows, macOS, Linux | `chrome://extensions` |
| Edge | Windows, macOS, Linux | `edge://extensions` |
| Chromium | Windows, macOS, Linux | `chrome://extensions` |
| Brave | Windows, macOS, Linux | `brave://extensions` |
| Vivaldi | Windows, macOS, Linux | `vivaldi://extensions` |
| Firefox 140+ | Windows, macOS, Linux | `about:debugging#/runtime/this-firefox` |
| Opera, NAVER Whale | Experimental on Windows | `opera://extensions`, `whale://extensions` |

On Windows, Chrome, Brave, Vivaldi, Opera, and Whale share the Chrome host registration. Live connections from Opera and Whale have yet to be verified. Use Chrome or Edge if Whale cannot connect. Chromium on Windows uses the Chromium key. On macOS, Chrome and Brave share a host. Register each browser you use. Removing the last registration for a shared host deletes that host. [Chromium registration source](https://chromium.googlesource.com/chromium/src/+/main/chrome/browser/extensions/api/messaging/launch_context_win.cc) · [KeePassXC registration source](https://github.com/keepassxreboot/keepassxc/blob/develop/src/browser/NativeMessageInstaller.cpp) · [Opera forum](https://forums.opera.com/topic/44677/can-t-integrate-download-manager-into-opera/19?lang=en-GB) · [Brave macOS registration source](https://github.com/brave/brave-core/blob/master/app/brave_main_delegate.cc)

### Manual installation from source ZIP

`TubeLens-PC-0.1.46.zip` is the extension and helper source bundle. This method requires Node.js 22 or later. Extract the archive and run `node setup.mjs install <browser>` from the folder with `setup.mjs`. Then load the extension from the page listed above. Browser IDs are `chrome`, `edge`, `chromium`, `brave`, `vivaldi`, `firefox`, `opera`, and `whale`. To inspect registration, run `node setup.mjs check <browser>`.

### Connect ChatGPT

Click the TubeLens icon to open settings. Consent to sending selected text to OpenAI, then choose **Continue with ChatGPT**. Authorize the connection with your own account on the OpenAI page, then return to TubeLens and select an available model and target language. The flow requires no separate API key. Translations use your ChatGPT plan allowance or credits. [OpenAI sign-in guide](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) · [ChatGPT usage settings](https://chatgpt.com/settings/usage)

On Windows, TubeLens can restore the connection after the browser or helper restarts when you use the same browser profile and Windows account and your consent is still in effect. Sign in once if you have no saved connection. On macOS and Linux, the helper keeps the session in memory. Sign in again after it exits. [Privacy notice](PRIVACY.md)

### Translate on this computer with Ollama

1. In TubeLens settings, choose **On this computer · Ollama**. The helper checks this computer's hardware and lists locally installed models. If Ollama is unavailable, install and run the latest version from its official download page, then refresh the model list in TubeLens. You need an Ollama version that supports the `:local` suffix. Older versions may list models but fail to translate. [Official Ollama download](https://ollama.com/download)
2. Check **Allow translation with local Ollama**. Select a model you already have, or click **Install** for one of the four offered models (`qwen3:1.7b`, `qwen3:4b-instruct`, `qwen3:8b`, or `gemma3:12b`). You can see the download progress and cancel while it is running. TubeLens selects the model after it installs successfully.
3. Choose a target language. To translate captions, comments, or live chat automatically, turn on automatic translation separately in settings and select the categories you want.

The helper connects to Ollama only at this computer's loopback address, `127.0.0.1:11434`. Installed models translate on the device. Downloading a model requires an internet connection. Recommendations use detected memory, free disk space, and other hardware information. TubeLens does not benchmark translation speed or quality. [Privacy notice](PRIVACY.md)

### What it supports

When both languages are visible, choose which text appears first in titles, descriptions, comments and live chat. Translations appear first by default. Choose **Original first** to show the translation underneath in smaller gray text. Caption display stays the same.

- Use the **Translate** buttons to translate titles and descriptions on supported watch pages on `www.youtube.com` and `m.youtube.com`. There are 17 target languages.
- Automatic translation starts off. Turn it on and select captions, comments, live chat, or a combination. With automatic caption translation enabled, TubeLens turns on eligible captions in your preferred order. Turning CC off keeps it off for that video. You can set your source language order independently of the translation target. The default order is Korean, Japanese, English, then other available languages. Enable auto-generated captions to use them when no creator tracks are available. TubeLens excludes YouTube auto-translations and leaves captions in the target language untouched without sending them for translation.
- Automatic comment translation covers visible comments and replies in the open comments pane. With **Pretranslate up to 6 comments below the screen** enabled, it can also translate up to 6 already-loaded comments just below the visible area. The option is off by default. Hidden or unopened sections are skipped. With video delay and chat sync enabled, automatic chat translation can process incoming messages before display. Leaving early does not cancel usage for requests already sent.
- The desktop edition handles translation. It has no ad blocker. Translation is unavailable in incognito and InPrivate windows. YouTube layout or caption format changes can break individual features, and model responses or account limits can delay or prevent translation.
- This version reuses one ChatGPT registration per OS user. It has no account or workspace manager.
- This ZIP is for desktop browsers that can start the Node.js helper. On phones, use the separate Android app. This release provides no desktop extension setup for mobile browsers or iOS.

### Translation prompt

Open **Translation prompt** in Settings to save up to 1,000 characters of guidance for wording and tone. For example, “Keep product names in Japanese. Use casual language in chat and a polite tone in interviews.” The prompt applies to captions, comments, live chat, titles, descriptions and drafts. It stays on this device when you change providers. Cloud translations include it in the request, so keep sensitive details out. Reset it or save an empty prompt to use the defaults.

### Translate a draft

Write a comment, reply, or live chat message and choose **Translate** next to its editor. Pick a target language and choose **Translate** to preview the result. **Copy** it or choose **Insert into editor**, then review the text and post it yourself in YouTube.

### Untested environments

- Automated tests exercise macOS and Linux registration paths, permissions and removal in temporary directories. The additional browsers and the macOS and Linux setup dialogs have yet to be tested in their live environments. Registration targets the stable browser's default user data location. Custom user data directories and Linux Snap and Flatpak browser packages have yet to be verified. On Linux, Chrome and Chromium honor absolute CHROME_CONFIG_HOME or XDG_CONFIG_HOME overrides. Brave, Edge, and Vivaldi honor an absolute XDG_CONFIG_HOME override.

### Uninstall

1. Select the cloud service you connected to in TubeLens settings and choose **Disconnect and withdraw consent** or **Delete API key**. On Windows, this also clears the saved credential for this profile. TubeLens requests revocation from OpenAI if a ChatGPT refresh token is available. If remote revocation cannot be confirmed, check the TubeLens connection in ChatGPT settings too. [ChatGPT settings](https://chatgpt.com/settings)
2. Remove TubeLens from your browser’s extensions page. In Firefox, remove the temporary add-on at `about:debugging#/runtime/this-firefox` or exit the browser.
3. Close the browser, then choose **Remove registration** for it in the guided installer. If you used the source ZIP, run `node setup.mjs remove <browser>` instead. If you remove only the extension on Windows, the profile’s encrypted credential files can be left behind. Removing the last registration for a shared host deletes any remaining credential files along with the host and bundled runtime. The script keeps the two local registration files for future sign-ins. After removing TubeLens from all browsers, you can also delete `~/.tubelens-desktop/chatgpt-client.json` and `~/.tubelens-desktop/chatgpt-host.json` to remove those identifiers.

Ollama keeps installed models if you disconnect or uninstall TubeLens.

### License

TubeLens Desktop source is licensed under the GNU General Public License v3.0 only (`GPL-3.0-only`). TubeLens is an independent project without affiliation with YouTube, Google, or OpenAI. The Node.js license and third-party notices are included in the installer at `runtime/LICENSE`. [TubeLens license](LICENSE)

## 개인 API 키 · Personal API keys

설정에서 **OpenAI API**, **Anthropic Claude API**, **Google Gemini Developer API**, **xAI Grok API**, **OpenRouter API**, DeepSeek, Qwen, Kimi, GLM, MiniMax, Groq 또는 사용자 지정 OpenAI 호환 API 중 하나를 선택합니다. 전송 대상과 공급자의 사용 요금을 확인하고 동의한 뒤 본인 키를 입력해 연결합니다. 모델 목록에서 텍스트 번역 모델을 선택하세요. API 사용량은 해당 공급자가 청구하거나 한도에 반영합니다. OpenRouter는 선택한 모델을 호스팅하는 서비스에 번역 텍스트를 전달합니다. [개인정보 처리 안내](PRIVACY.md)

Windows에서는 연결 프로그램이 개인 API 키를 현재 Windows 계정의 DPAPI로 보호해 저장합니다. 같은 브라우저 프로필에서 연결을 다시 사용할 때 키를 다시 입력할 필요가 없습니다. macOS와 Linux에서는 연결 프로그램이 종료되면 키를 다시 입력합니다. **API 키 삭제**로 기기에 저장된 키를 지우고 전송 동의를 철회할 수 있습니다. 키 자체를 폐기하려면 발급한 공급자의 계정에서 삭제합니다.

In settings, choose **OpenAI API**, **Anthropic Claude API**, **Google Gemini Developer API**, **xAI Grok API**, **OpenRouter API**, DeepSeek, Qwen, Kimi, GLM, MiniMax, Groq, or a custom OpenAI-compatible API. Review who will receive your text and how they bill, consent to transmission, and connect with your own API key. Choose a text model from the model list. API usage counts toward the selected provider’s billing or quota. OpenRouter sends translation text to a service that hosts the selected model. [Privacy notice](PRIVACY.md)

On Windows, the helper saves the API key using DPAPI protection tied to your Windows account, so you can reuse the connection in the same browser profile. On macOS and Linux, enter the key again after the helper exits. Select **Delete API key** to clear the local copy and withdraw consent. Revoke the key with its issuer to invalidate it.

ChatGPT나 개인 API를 쓰다가 로컬 번역으로 전환하면 기존 클라우드 연결과 동의, 모델 선택이 보관됩니다. 같은 클라우드 서비스를 다시 선택하면 보관한 연결을 복원합니다. macOS와 Linux에서 인증 정보는 연결 프로그램이 실행 중일 때만 유지됩니다. 다른 클라우드로 전환해도 연결별로 보관합니다. 연결을 지우려면 해당 서비스에서 로그아웃하거나 키를 삭제하세요. 번역 방식이 바뀔 때마다 자동 번역은 꺼집니다.

Switching from ChatGPT or a personal API to local translation keeps the previous cloud connection, consent, and model selection. Select the same cloud service to restore the connection. On macOS and Linux, credentials are available while the helper is still running. Switching cloud services also keeps separate connections. To remove one, select that service and sign out or delete its key. Automatic translation turns off each time you switch services.

### 호환 API · Compatible APIs

모델 목록은 인증 없이도 공개될 수 있습니다. 키와 모델의 접근 권한은 **예문 테스트**로 확인하세요. 테스트와 수동 모델 연결 시 보내는 예문도 분당 요청 한도에 포함됩니다. 전송 직전에 모델이나 대상 언어가 달라지면 요청을 취소합니다. 일시적인 목록 조회 오류가 발생하면 자동 번역 설정을 유지합니다. 연결이 복구되면 목록을 다시 불러오세요.

Some services publish a model list without checking the key. Run a sample to check access to the chosen model. Samples count toward the per-minute request limit, including those sent when connecting a manual model ID. TubeLens cancels the sample if the selected model or target language changes before sending. Temporary catalog errors preserve your automatic translation preference. Reload the model list after the connection recovers.

신뢰하는 서비스의 API 기본 주소(예: https://example.com/v1)를 입력합니다. 키, 쿼리와 마지막 경로는 제외하세요. 모델 ID를 비우면 목록을 조회합니다. 직접 입력하면 연결 시 예문을 전송하므로 요금이 발생할 수 있습니다. 저장된 사용자 지정 주소를 바꾸려면 기존 키를 삭제하고 새 주소와 키로 다시 동의합니다.

Enter a trusted HTTPS API base URL such as https://example.com/v1 without credentials, query strings or the final route. The service must accept Bearer keys and Chat Completions requests. Leave the model ID blank to discover models. A manual ID triggers a sample translation on connection and may incur charges. To change a saved custom URL, delete its key and authorize the new destination.

## 업데이트 · Updates

**0.1.46** 일반 영상에서 제목·설명 번역 버튼이 가려지는 문제를 고치고 첫 화면이 뜨기 전의 처리량을 줄였어요.

**0.1.46** Fixed hidden title and description translation buttons on watch pages and reduced work before the first video frame.

**0.1.45** 제작자 자막이 있어도 TL에서 이번 영상만 음성 번역으로 전환할 수 있습니다.

**0.1.45** Use TL to choose speech translation for a single video even when creator captions are available.

**0.1.44** PC 도우미 버전을 확인하고 API 번역 테스트의 실패 원인을 표시해요. 응답 형식 오류나 시간 초과 후에는 잠시 뒤 예문을 다시 시험할 수 있어요. 앞서 저장된 차단 기록과 안전 정책에 따른 거절은 유지됩니다.

**0.1.44** Settings check the desktop helper version and explain API translation test failures. Retry the sample after a short wait if the response is unreadable or times out. Existing blocks and safety refusals are preserved.

**0.1.43** 기존 자막을 번역할 때 첫 재생과 탐색 직후에 영상이 잠시 멈추던 문제를 수정했습니다.

**0.1.43** Existing subtitles are translated ahead without pausing the video at startup or after seeking.

**0.1.42** 제작자 자막의 원래 표시 시간을 우선하고, 문장이 이어지는 단서가 있을 때만 최대 3개 구간을 묶어 번역합니다. 번역문은 문장부호와 단어 경계를 고려해 나눕니다.

**0.1.42** Creator captions retain their original timing. Up to three cues are translated together when they form a clear continuation. Translated text is split using punctuation and word boundaries.

**0.1.41** Windows 음성 인식에 xAI, Groq, DeepSeek, OpenRouter, Qwen(싱가포르), Z.ai, MiniMax를 추가했습니다. 고품질은 사용 가능한 GPT-6.3 Astra를 우선합니다.

**0.1.41** Windows speech recognition now supports xAI, Groq, DeepSeek, OpenRouter, Qwen (Singapore), Z.ai and MiniMax. High Quality prioritizes GPT-6.3 Astra when available.

**0.1.40** — Windows에서 최신 PC 연결 프로그램을 설치하고 Google Gemini Developer API 키를 연결합니다. 역할별 모델에서 음성 인식과 자막에 Gemini Flash Latest 등 지원 모델을 선택하고 적용합니다. 영상에서 TL을 누른 뒤 전송 대상을 확인하세요. 음성 인식과 텍스트 번역은 별도로 요청되며 각각 요금이 발생할 수 있습니다.

**0.1.40** — Update the Windows helper and connect a Google Gemini Developer API key. Select a supported Gemini model such as Gemini Flash Latest for speech and captions, apply the plan, then press TL in the player. Review both destinations. Speech and text requests may each incur charges.

**0.1.39** — 오류로 일시 중지된 모델은 연결 및 번역 테스트에 성공하면 역할별 모델 목록에 다시 나타납니다. 계정 보호 상태와 번역 테스트를 모두 확인할 수 없다면 최신 설치 프로그램에서 사용 중인 브라우저를 선택하고 **등록 또는 업데이트**를 실행한 뒤 브라우저를 다시 시작하세요.

**0.1.39** — A successful translation test restores a paused model to the role selectors. If both the protection status and translation test are unavailable, run the latest installer for your browser to update the desktop helper, then restart the browser.

설정의 변경 내역에서 스크롤하면 이전 버전도 볼 수 있습니다. 0.1.38에는 긴 동영상의 자동 자막 감지, 역할별 모델 연결, 지연 재생 개선이 포함됩니다. 짧게 되감을 때는 준비된 자막과 채팅을 재사용합니다. 저장된 범위를 벗어나면 다시 준비할 수 있습니다.

Scroll through release history in Settings to review missed versions. Version 0.1.38 includes improvements to automatic captions in long videos, role connections and delayed playback. Short rewinds reuse available translations for captions and chat. Seeking outside the cached range can require buffering again.

업데이트를 적용한 뒤 처음 여는 YouTube 탭에서 변경 내역을 한 번 안내합니다. 설정의 업데이트 항목 위에서도 다시 볼 수 있습니다.

After an upgrade, the first eligible YouTube tab shows a one-time summary. Read it again above the update controls in settings.

0.1.4부터 Chromium 계열 브라우저에서 설치 프로그램이 표시한 확장 폴더(`~/.tubelens-desktop/<브라우저 등록 폴더>/current/extension`)를 로드하면 TubeLens 설정에서 업데이트를 설치할 수 있습니다. 이전에 압축을 푼 폴더에서 확장을 로드했다면 최신 설치 프로그램을 실행하고 화면에 표시된 새 폴더를 한 번 로드합니다. Firefox 임시 부가 기능과 소스에서 직접 로드한 확장은 **릴리스 다운로드**에서 새 버전을 받아 수동으로 설치합니다.

- **업데이트 확인**으로 최신 버전을 확인합니다. 지원되는 설치에서 새 버전이 있으면 **업데이트 설치**를 선택할 수 있습니다.
- **자동으로 업데이트 설치**는 기본적으로 꺼져 있습니다. 켜면 브라우저를 시작할 때 24시간에 최대 한 번 확인하고 검증된 업데이트를 설치합니다. **매일 GitHub에서 업데이트 확인**만 켜면 설치 없이 릴리스만 확인합니다. 이전의 매일 확인 설정은 그대로 사용합니다.
- 업데이트를 설치하면 브라우저를 완전히 종료한 뒤 다시 엽니다. 브라우저를 계속 실행 중인 다른 프로필에도 업데이트를 적용하려면 함께 닫습니다.

Starting with 0.1.4, Chromium-based browsers can install updates from TubeLens settings when they load the unpacked extension folder shown by the installer (`~/.tubelens-desktop/<browser registration>/current/extension`). If you previously loaded the extension from an extracted archive, run the latest installer and load the new folder it shows once. For a temporary Firefox add-on or an extension loaded from source, use **Release downloads** and install the new version manually.

- Select **Check for updates** to look for a new version. On a supported installation, choose **Install update** when one is available.
- **Install updates automatically** defaults to off. When enabled, TubeLens checks for and installs verified updates at browser startup at most once every 24 hours. Enable only **Check GitHub daily** to keep the startup check without automatic installation. Any previous daily check preference still applies.
- Once an update is installed, quit the browser completely and reopen it. Close any other running profiles of the same browser so they can pick up the update too.
