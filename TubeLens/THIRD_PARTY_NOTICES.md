# 제3자 소프트웨어 고지

이 문서는 TubeLens 소스에 포함된 Gradle Wrapper와 TubeLens 커뮤니티 0.1.66 arm64-v8a APK의 제3자 구성 요소 고지 및 소스 입수 방법을 안내한다. 배포판에 사용한 Maven 아티팩트는 [실제 릴리스 의존성 목록](licenses/Android-runtime.txt)에서 확인할 수 있다. GeckoView는 아래와 같이 별도 처리한다.

## Gradle Wrapper

소스 배포본에 포함된 `gradlew`, `gradlew.bat`, `gradle/wrapper/gradle-wrapper.jar`는 Gradle Wrapper다. 실행 스크립트의 Gradle 저작권 고지와 JAR에 들어 있는 Apache License 2.0을 보존한다. Wrapper 설정은 Gradle 9.5.0을 사용하며, 포함된 JAR의 SHA-256은 공식 9.5.0 Wrapper 체크섬과 일치한다. [Apache License 2.0 사본](licenses/Apache-2.0.txt) · [Gradle 9.5.0 소스](https://github.com/gradle/gradle/tree/v9.5.0) · [Gradle 공식 체크섬](https://gradle.org/release-checksums/#9.5.0)

## Mozilla GeckoView

TubeLens는 Mozilla가 배포한 `org.mozilla.geckoview:geckoview:162.0.20261204170453`을 입력으로 사용한다. WebAuthn 구현 두 파일을 교체하며, 원본과 수정본의 조건은 [변경 기록](REDISTRIBUTION.md)에 명시한다. GeckoView의 주 라이선스는 Mozilla Public License 2.0(MPL-2.0)이다. APK의 `assets/omni.ja`와 ARM64 네이티브 라이브러리 15개는 해당 Mozilla AAR의 파일과 SHA-256이 일치한다. [Mozilla Maven POM](https://maven.mozilla.org/maven2/org/mozilla/geckoview/geckoview/162.0.20261204170453/geckoview-162.0.20261204170453.pom) · [MPL 2.0 전문](licenses/GeckoView-about-license.html#mpl)

이 APK의 GeckoView에 대응하는 소스는 아래 Mozilla 저장소에서 받을 수 있다. APK에 내장된 `about:buildconfig`에 기록된 Git 리비전은 `28eab01ab96ba4885f9f693a946bf027b7d15658`이며, 같은 빌드의 POM에 기록된 Mercurial 리비전은 `9fa68de01c402c443a7c85fd9b4d5f6ca3405a07`이다. [정확한 Git 리비전](https://github.com/mozilla-firefox/firefox/tree/28eab01ab96ba4885f9f693a946bf027b7d15658) · [Git 리비전 소스 ZIP](https://github.com/mozilla-firefox/firefox/archive/28eab01ab96ba4885f9f693a946bf027b7d15658.zip) · [Mozilla의 Android 빌드 문서](https://firefox-source-docs.mozilla.org/mobile/android/index.html)

- Mozilla 빌드의 전체 고지는 내장 `about:license` 원문을 참고한다. ANGLE, FFmpeg 등은 원문의 각 구성 요소 고지에 따른다. Mozilla 원문에는 빌드 종류에 따라 포함 여부가 달라지는 라이브러리도 함께 열거되어 있다. [Mozilla 고지 원문](licenses/GeckoView-about-license.html) · [ANGLE 고지](licenses/GeckoView-about-license.html#angle)
- GeckoView에 내장된 PDF.js 리소스의 글꼴과 CMap 고지는 APK에서 추출한 원문을 참고한다. [CMap](licenses/geckoview-pdfjs/LICENSE-CMAPS) · [Arimo](licenses/geckoview-pdfjs/LICENSE_ARIMO) · [Liberation Sans](licenses/geckoview-pdfjs/LICENSE_LIBERATION) · [Noto](licenses/geckoview-pdfjs/LICENSE_NOTO) · [Tinos](licenses/geckoview-pdfjs/LICENSE_TINOS) · [Unicode](licenses/geckoview-pdfjs/LICENSE_UNICODE)

### FFmpeg, SoundTouch 및 Graphite2

이 APK의 GeckoView에는 FFmpeg 코드를 사용하는 Mozilla FFVPX(`libmozavcodec.so`, `libmozavutil.so`)와 SoundTouch(`liblgpllibs.so`)가 포함된다. 두 구성 요소는 GNU Lesser General Public License 2.1 이상을 따른다. 사용자는 자신의 용도로 LGPL 부분을 수정하고, 해당 수정 사항의 디버깅을 위해 역분석할 수 있다. [LGPL 2.1 전문](licenses/LGPL-2.1.txt) · [SoundTouch 저작권 고지](licenses/SoundTouch-NOTICE.txt) · [Mozilla LGPL 고지](licenses/GeckoView-about-license.html#lgpl)

GeckoView에는 Graphite2 1.3.15도 포함된다. Graphite2 원문은 별도 표시가 있는 파일을 제외한 SIL International 코드에 LGPL 2.1 이상, MPL 2.0, GPL 2 이상 및 MIT를 선택지로 제공한다. 이 배포본의 해당 코드는 MPL 2.0에 따라 제공하며 개별 파일의 고지와 조건을 보존한다. [Graphite2 라이선스](licenses/Graphite2-LICENSE.txt) · [해당 리비전의 Graphite2 소스](https://github.com/mozilla-firefox/firefox/tree/28eab01ab96ba4885f9f693a946bf027b7d15658/gfx/graphite2)

[대응 소스와 Android 빌드 방법](licenses/GeckoView-Android-source.md)에서 각 라이브러리의 정확한 Mozilla 소스, ARM64 구성, 빌드 스크립트 및 라이브러리 교체 방법을 확인할 수 있다.

## Google AI Edge LiteRT-LM

APK의 기기 내 번역은 Google Maven의 `com.google.ai.edge.litertlm:litertlm-android:0.18.1`을 사용한다. 배포 아티팩트의 주 라이선스는 Apache License 2.0이다. 원본 AAR이 제공하는 라이선스와 네이티브 구성 요소를 포함한 전체 제3자 고지를 보존한다. 고지 원문에는 Android 이외 플랫폼의 구성 요소도 열거되어 있다. [AAR 라이선스](licenses/supplement/litertlm-android-0.18.1/LICENSE) · [AAR 제3자 고지 원문](licenses/supplement/litertlm-android-0.18.1/THIRD_PARTY_NOTICE.txt) · [LiteRT-LM v0.18.1 소스](https://github.com/google-ai-edge/LiteRT-LM/tree/bda624851d74be34d4e1f7fac1fc4155939539c7)

사용자는 앱에서 모델을 선택해 Hugging Face의 LiteRT Community 저장소에서 가중치 파일을 직접 받는다. APK와 소스 ZIP에 모델 가중치 파일은 포함되지 않는다. 모델의 조건과 출처는 배포자 모델 카드에서 확인할 수 있다. [Qwen3 0.6B](https://huggingface.co/litert-community/Qwen3-0.6B) · [Qwen3 1.7B](https://huggingface.co/litert-community/Qwen3-1.7B)

## APK의 Java 및 Kotlin 라이브러리

TubeLens 소스 ZIP 안의 `third-party-sources/` 폴더에는 Google Maven과 Maven Central에서 확보한 소스 JAR 36개가 있다. [좌표·원본 URL·해시](licenses/Maven-sources.json)를 이용해 대조할 수 있다. 충돌 방지용 빈 `listenablefuture` 아티팩트는 코드가 없어 따로 수록하지 않는다. GeckoView는 별도 전체 아카이브로 제공한다. LiteRT-LM의 소스는 아래 릴리스 링크에서 입수할 수 있다.

아래 구성 요소는 현재 릴리스 의존성 메타데이터와 APK의 DEX 또는 내장 메타데이터에서 확인했다. Apache License 2.0 전문은 [로컬 사본](licenses/Apache-2.0.txt)을 참고한다. 해당 구성 요소의 저작권 및 라이선스 표시를 보존하며, 업스트림 배포본에 적용되는 `NOTICE`가 있는 경우 그 고지를 함께 제공한다. [Apache License 2.0 제4조](https://www.apache.org/licenses/LICENSE-2.0.html#redistribution)

| 구성 요소 | 버전 및 소스 |
| --- | --- |
| AndroidX | Annotation, Annotation Experimental, Arch Core, Collection, Concurrent Futures, Core, Core ViewTree, ExifInterface, Interpolator, Lifecycle, ProfileInstaller, Startup, Tracing, VersionedParcelable. [AndroidX 소스](https://android.googlesource.com/platform/frameworks/support/) · [AndroidX 라이선스](https://android.googlesource.com/platform/frameworks/support/+/androidx-main/LICENSE.txt) |
| AndroidX Media3 | 1.11.1. Common, Container, Database, DataSource, Decoder, ExoPlayer, ExoPlayer HLS, Extractor. [Media3 소스](https://github.com/androidx/media/tree/1.11.1) · [Media3 라이선스](https://github.com/androidx/media/blob/1.11.1/LICENSE) |
| Kotlin 표준 라이브러리 | 2.4.21. [Kotlin 소스 및 제3자 라이선스](https://github.com/JetBrains/kotlin/tree/v2.4.21/license) · [Kotlin 저작권 고지](licenses/Kotlin-stdlib-COPYRIGHT.txt) |
| Kotlin Reflect | 2.4.0. [Kotlin 소스](https://github.com/JetBrains/kotlin/tree/v2.4.0) · [Maven 소스 JAR](https://repo.maven.apache.org/maven2/org/jetbrains/kotlin/kotlin-reflect/2.4.0/) |
| kotlinx.coroutines | Android 및 Core JVM 1.11.0. [소스 및 라이선스](https://github.com/Kotlin/kotlinx.coroutines/tree/1.11.0) |
| Gson | 2.14.0. [소스 및 라이선스](https://github.com/google/gson/tree/gson-parent-2.14.0) |
| Error Prone Annotations | 2.48.0. [소스 및 라이선스](https://github.com/google/error-prone/tree/v2.48.0) |
| JetBrains Annotations | 23.0.0. [소스](https://github.com/JetBrains/java-annotations) |
| SnakeYAML | 2.2. [소스](https://bitbucket.org/snakeyaml/snakeyaml/src/) · [2.2 Maven 산출물](https://repo.maven.apache.org/maven2/org/yaml/snakeyaml/2.2/) |
| Guava 및 FailureAccess | Guava 33.3.1-android, FailureAccess 1.0.2. [Guava 소스](https://github.com/google/guava/tree/v33.3.1) · [FailureAccess 1.0.2 Maven 산출물](https://repo.maven.apache.org/maven2/com/google/guava/failureaccess/1.0.2/) |
| JSpecify | 1.0.0. [JSpecify 소스](https://github.com/jspecify/jspecify/tree/v1.0.0) |

## 추가 고지

- [Kotlin 내장 코드 고지](licenses/supplement/Kotlin-stdlib-2.4.21-NOTICE.txt), [ThreeTenBP BSD 3-Clause](licenses/supplement/Kotlin-ThreeTenBP-BSD-3-Clause.txt), [Boost Software License 1.0](licenses/supplement/Kotlin-Boost-BSL-1.0.txt)
- [SnakeYAML에 포함된 코드](licenses/supplement/SnakeYAML-2.2-NOTICE.txt), [AndroidX Media3 Sonic](licenses/supplement/Media3-Sonic-NOTICE.txt)

- [Guava Public Suffix List 고지·Java 소스와 복원한 규칙](licenses/supplement/guava-publicsuffix-33.3.1-android/NOTICE.md)

빌드 입력인 Mozilla AAR에서 Google 전용 인증 경로를 제외했다. 이 배포판에는 Google Play services 클라이언트 라이브러리를 포함하지 않는다. [GeckoView 변경 및 교체 방법](REDISTRIBUTION.md)
