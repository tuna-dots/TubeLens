# Public Suffix List in Guava 33.3.1-android

TubeLens Android includes the Public Suffix List data carried by `com.google.guava:guava:33.3.1-android`. Guava uses it for public suffix and registry suffix lookups. [Guava 33.3.1-android API documentation](https://guava.dev/releases/33.3.1-android/api/docs/com/google/common/net/InternetDomainName.html)

The supplied Java files are original bytes from `com/google/thirdparty/publicsuffix/` in the official Maven Central source archive. The source archive SHA-256 is `1933a9fb7ee8535749600d7298fa9511589631010e90907db8459797c31238ca`. [Versioned source JAR](https://repo.maven.apache.org/maven2/com/google/guava/guava/33.3.1-android/guava-33.3.1-android-sources.jar)

| Source file | Role |
| --- | --- |
| [PublicSuffixPatterns.java](PublicSuffixPatterns.java) | Generated Java source containing the exact, wildcard, and exception tries |
| [TrieParser.java](TrieParser.java) | Parser for the encoded domain names |
| [PublicSuffixType.java](PublicSuffixType.java) | Distinction between ICANN registry suffixes and private suffixes |

The Java sources retain Guava's copyright and Apache 2.0 notices. The upstream Public Suffix List is licensed under MPL 2.0. The source JAR contains the Java files and their headers. The license texts here come from the respective projects' repositories. [Guava license](Guava-Apache-2.0-LICENSE.txt) · [Public Suffix List license](Public-Suffix-List-MPL-2.0.txt)

## Data verification

All nine literals that make up the three encoded tries in `PublicSuffixPatterns.java` match the string constants in the TubeLens Android 0.1.19-rc1 ARM64 APK's DEX files byte for byte in DEX modified UTF-8. The Maven source file also matches the [Guava data update committed August 6, 2024](https://github.com/google/guava/commit/cab8ad16b049b41f46dbf08a78854e58512679f0) byte for byte. The SHA-256 of the generated Java source is `6401e43183078d22da65354181e56b6d7f1d65ccfbbcf10e533af1877b08c86e`.

We decoded the packaged tries as 9,783 distinct rules and compared normalized domain names, wildcard and exception markers, and ICANN/private types against 27 changes to the upstream list from July 20 through August 8, 2024 (UTC). The closest upstream revision contains 9,782 matching rules. Guava also contains `pp.ni` as an ICANN rule. The August 4 revision is a comparison reference. The exact input snapshot and the procedure Google used to generate this release's tries could not be established from the public source. [Closest upstream revision](https://github.com/publicsuffix/list/blob/64b89a3287905733e7791d3d8c443d6c8547cb43/public_suffix_list.dat)

[Editable rules reconstructed from the shipped tries](Guava-PSL-reconstructed.txt) preserve 10,243 literal entries, including Unicode and ASCII aliases, in their Guava representation. Sorting, comments and formatting differ from upstream. This is a decoded copy of the actual rules, not an asserted upstream input revision.
