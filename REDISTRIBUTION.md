# TubeLens Android 외부 구성 요소 재배포 기록

2026-12-20 · 커뮤니티 0.1.70 ARM64

## 적용 범위

TubeLens 자체 코드에는 GNU GPL 버전 3만 적용한다. Mozilla 파일과 다른 외부 구성 요소에는 각 파일의 라이선스가 적용된다. 이 문서는 실제 변경과 검증 범위를 기록하며 배포 허가나 서비스 이용 약관 준수를 보증하지 않는다. [GPL 전문](LICENSE) · [제3자 고지](THIRD_PARTY_NOTICES.md) · [릴리스 런타임 목록](licenses/Android-runtime.txt)

## Google Play services 의존성 분리

이전 커뮤니티 빌드에서 GeckoView가 가져온 Google Play services의 FIDO, Base, Basement, Tasks 클라이언트는 현재 설치 파일에 들어 있지 않다. 빌드 시 GeckoView 원본 AAR 한 개를 전이 의존성 없이 받으며, 런타임 라이브러리는 별도로 선언한다. Google Play services 의존성이 다시 들어오면 Gradle에서 거부한다. Google이 앱에 사용하는 모든 SDK의 재배포를 금지한다고 판단한 것이 아니다. [Android SDK 약관](https://developer.android.com/studio/terms)

| 변경 파일 · TubeLens 소스 ZIP 기준 | 변경 범위 |
| --- | --- |
| `app/community-gecko.gradle` | Mozilla 원본 AAR SHA-256 확인, 인증 구현 두 클래스와 관련 중첩 클래스 제외, 변경 소스 컴파일용 AAR 구성, LGPL 파일 교체 |
| `app/src/main/java/org/mozilla/gecko/util/WebAuthnUtils.java` | FIDO 전용 전송 형식 변환 제거. Mozilla의 원래 MPL 고지를 유지 |
| `app/src/main/java/org/mozilla/geckoview/WebAuthnTokenManager.java` | JNI 세 진입점 유지, Google FIDO 전용 처리를 빼고 Android 14 이상에서 플랫폼 인증 호출 및 지원 불가 처리 |
| `app/src/main/java/org/mozilla/geckoview/PlaylistProcessLimit.java` | TubeLens에서 작성한 재생목록용 보조 클래스. 화면을 끈 상태에서 다음 곡을 준비할 때만 런타임의 웹 프로세스 설정을 조정하며, 원본 AAR의 클래스를 교체하지 않음 |

입력 AAR은 `org.mozilla.geckoview:geckoview:162.0.20261204170453`이며 SHA-256은 `5ce783e36c790be586759716aa1813050b786710875a880bc2d3e0af4a18ee91`이다. Mozilla Java 수정본에는 MPL 2.0을 유지한다. 원본은 [Mozilla 리비전](https://github.com/mozilla-firefox/firefox/tree/28eab01ab96ba4885f9f693a946bf027b7d15658/mobile/android/geckoview/src/main/java/org/mozilla)과 동봉된 전체 아카이브에서 확인할 수 있다. [MPL 전문](licenses/GeckoView-about-license.html#mpl) · [MPL 2.0 제3조](https://www.mozilla.org/en-US/MPL/2.0/)

Android 11~13에서 내장 웹 패스키·보안 키는 지원하지 않는다. Android 14 이상에서는 사이트 출처 전달을 위해 일반 권한 `CREDENTIAL_MANAGER_SET_ORIGIN`을 선언한다. 자격 증명 제공자가 해당 브라우저를 허용해야 한다. 플랫폼 인증기의 가용성을 미리 보증하지 않으며 제공자 승인을 받은 것으로 표시하지 않는다. 패스키 전용 로그인을 전제로 사용하지 않는다. ChatGPT의 외부 브라우저 연결과 자동 번역 코드는 그대로 유지한다. [Android의 브라우저용 인증 조건](https://developer.android.com/identity/sign-in/privileged-apps)

## 기기 내 번역 런타임

기기 내 번역은 Google Maven이 배포한 LiteRT-LM Android 0.18.1을 사용한다. 원본 AAR의 SHA-256은 `05c6bdc8acda834efcca12c0ad5d06d2cd8c83e60770f056d8d222f699f3012b`다. 원본의 라이선스와 제3자 고지 두 파일을 그대로 보존했다. [Google Maven 아티팩트](https://maven.google.com/web/index.html#com.google.ai.edge.litertlm:litertlm-android:0.18.1) · [LiteRT-LM v0.18.1 소스](https://github.com/google-ai-edge/LiteRT-LM/tree/bda624851d74be34d4e1f7fac1fc4155939539c7) · [AAR 라이선스](licenses/supplement/litertlm-android-0.18.1/LICENSE) · [AAR 제3자 고지](licenses/supplement/litertlm-android-0.18.1/THIRD_PARTY_NOTICE.txt) · [업스트림 소스와 해시](licenses/supplement/litertlm-android-0.18.1/SOURCE.md)

Maven Central에서 Gson 2.14.0, Error Prone Annotations 2.48.0, Kotlin Reflect 2.4.0, kotlinx.coroutines Android 및 Core JVM 1.11.0의 소스 JAR을 받아 저장소의 SHA-1과 대조했다. [소스 목록과 SHA-256](licenses/Maven-sources.json)

## 배포 자료와 수정 권리

APK와 같은 다운로드 위치에 TubeLens 소스 ZIP, 별도 GeckoView 원본 전체 소스, 수정·빌드·설치 방법, 라이선스 전문, 저작권 고지와 SHA-256을 둔다. APK가 제공되는 동안 대응 자료도 같은 조건으로 제공한다. APK에 포함된 FFVPX와 SoundTouch의 LGPL 적용 부분을 사용자가 자신의 용도로 수정하고 해당 수정을 디버깅하기 위해 역분석할 수 있다. 사용자는 별도의 서명 키로 수정한 라이브러리를 결합한 앱을 만들 수 있다. [LGPL 2.1 전문](licenses/LGPL-2.1.txt) · [파일별 대응 소스와 재결합 절차](licenses/GeckoView-Android-source.md)

- 기본 빌드에서 GeckoView의 ARM64 네이티브 파일 15개와 `omni.ja`를 공식 AAR과 대조했다. Java 인증 코드만 위와 같이 교체했다.
- 전체 Mozilla 소스의 Git 커밋, 압축 무결성, 중요 파일 27개의 Git 객체 해시를 대조했다. [검증 기록](licenses/geckoview-source-verification.json)
- Google Maven 및 Maven Central의 [소스 JAR 36개](licenses/Maven-sources.json)를 다운로드한 뒤 저장소의 해시와 대조해 TubeLens 소스 ZIP에 포함했다.
- 독립적으로 서명한 재결합 시험판은 원본과 다른 ELF 파일 3종을 두 ABI에서 사용했다. 소스에서 빌드한 새 코덱의 실제 미디어 동작을 검증한 것은 아니다.
- Android 17 x86-64 가상 기기에서 기본판과 교체판의 설치·재설치·실행, 설정 열기와 번역 동의 거절을 오프라인으로 확인했다. ARM64 실기기와 실제 서비스 로그인은 검증하지 않았다.
- Guava의 Public Suffix List는 APK에 들어 있는 Java 상수와 일치하는 소스 및 편집 가능한 규칙을 첨부했다. 생성 당시 사용한 원본 목록의 정확한 시점은 확인하지 못했다. [데이터 검증](licenses/supplement/guava-publicsuffix-33.3.1-android/NOTICE.md)

[설치 및 로그인 제한](INSTALL.md)
