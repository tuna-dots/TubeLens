# LiteRT-LM Android 0.18.1 소스와 배포 고지

TubeLens가 사용하는 공식 Google Maven AAR의 좌표는 `com.google.ai.edge.litertlm:litertlm-android:0.18.1`이다. 이 디렉터리의 두 고지 파일은 AAR 루트에서 추출한 원본이다. [Google Maven](https://maven.google.com/web/index.html#com.google.ai.edge.litertlm:litertlm-android:0.18.1)

| 원본 파일 | SHA-256 |
| --- | --- |
| `litertlm-android-0.18.1.aar` | `05c6bdc8acda834efcca12c0ad5d06d2cd8c83e60770f056d8d222f699f3012b` |
| [`LICENSE`](LICENSE) | `ec40a2da15ab0e8b44a9f787ab210203d3cad32572f5f99744a88eb90ff9ba4e` |
| [`THIRD_PARTY_NOTICE.txt`](THIRD_PARTY_NOTICE.txt) | `52a70c82685debf85d4ea9d677615b8636ffd3b75435ce71f247bf5982fb2ba2` |
| `jni/arm64-v8a/liblitertlm_jni.so` | `cf4c55139c6fc86425ecfe75f8a907e6193ca665ecc19fbabcaba7ab361bdc43` |

공식 태그 `v0.18.1`의 커밋은 `bda624851d74be34d4e1f7fac1fc4155939539c7`이다. Kotlin API와 JNI 소스, Android 빌드 방법을 이 리비전에서 확인할 수 있다. [태그 소스](https://github.com/google-ai-edge/LiteRT-LM/tree/bda624851d74be34d4e1f7fac1fc4155939539c7) · [Kotlin 및 JNI 소스](https://github.com/google-ai-edge/LiteRT-LM/tree/bda624851d74be34d4e1f7fac1fc4155939539c7/kotlin/java/com/google/ai/edge/litertlm) · [빌드 문서](https://github.com/google-ai-edge/LiteRT-LM/blob/bda624851d74be34d4e1f7fac1fc4155939539c7/docs/getting-started/build-and-run.md)

공개 태그의 Bazel 설정에는 LiteRT `ca21dc99de51c76bdcc572afeea1dd937d3c9e5c` 및 TensorFlow `a1179d3c224967bd979950b823d5ce2a7e8f4c94`가 지정돼 있다. AAR의 Eigen 고지는 해당 라이브러리 소스 위치로 Google 미러를 안내한다. AAR의 네이티브 구성 요소별 정확한 빌드 리비전과 정적 링크 목록은 확인하지 못했다. [LiteRT 소스](https://github.com/google-ai-edge/LiteRT/tree/ca21dc99de51c76bdcc572afeea1dd937d3c9e5c) · [TensorFlow 소스](https://github.com/tensorflow/tensorflow/tree/a1179d3c224967bd979950b823d5ce2a7e8f4c94) · [Eigen 소스 미러](https://eigen.googlesource.com/mirror/)
