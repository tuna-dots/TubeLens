// SPDX-License-Identifier: GPL-3.0-only
import CoreFoundation
import Foundation
import Security

enum ChatIdentity {
    private struct KeySet: Decodable {
        let keys: [Key]
    }

    private struct Key: Decodable {
        let kid: String?
        let kty: String?
        let alg: String?
        let use: String?
        let n: String?
        let e: String?
        let keyOps: [String]?

        enum CodingKeys: String, CodingKey {
            case kid, kty, alg, use, n, e
            case keyOps = "key_ops"
        }
    }

    static func verify(_ token: String, clientID: String, nonce: String) async throws -> String {
        guard token.utf8.count <= 32_768 else { throw ChatLoginError.invalidIdentity }
        let parts = token.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count == 3,
              let headerData = decodeBase64URL(String(parts[0])),
              let payload = decodeBase64URL(String(parts[1])),
              let signature = decodeBase64URL(String(parts[2])),
              let header = try? JSONSerialization.jsonObject(with: headerData) as? [String: Any],
              header["alg"] as? String == "RS256", header["crit"] == nil, header["b64"] == nil,
              let kid = header["kid"] as? String, !kid.isEmpty,
              let keysURL = URL(string: "\(ChatLogin.issuer)/.well-known/jwks.json") else {
            throw ChatLoginError.invalidIdentity
        }

        let (data, status) = try await ChatLogin.requestData(URLRequest(url: keysURL), maximumBytes: 131_072)
        guard status == 200, let set = try? JSONDecoder().decode(KeySet.self, from: data) else {
            throw ChatLoginError.invalidIdentity
        }
        let matches = set.keys.filter { key in
            key.kid == kid && key.kty == "RSA" && (key.alg == nil || key.alg == "RS256")
                && (key.use == nil || key.use == "sig") && (key.keyOps?.contains("verify") ?? true)
        }
        let message = Data("\(parts[0]).\(parts[1])".utf8)
        guard matches.count == 1, let key = publicKey(matches[0]),
              SecKeyVerifySignature(key, .rsaSignatureMessagePKCS1v15SHA256,
                                    message as CFData, signature as CFData, nil) else {
            throw ChatLoginError.invalidIdentity
        }

        guard let claims = try? JSONSerialization.jsonObject(with: payload) as? [String: Any] else {
            throw ChatLoginError.invalidIdentity
        }
        let audience = (claims["aud"] as? String).map { [$0] } ?? claims["aud"] as? [String]
        let now = Date().timeIntervalSince1970
        guard let audience, audience.contains(clientID),
              claims["iss"] as? String == ChatLogin.issuer,
              claims["nonce"] as? String == nonce,
              claims["azp"] == nil || claims["azp"] as? String == clientID,
              audience.count == 1 || claims["azp"] as? String == clientID,
              let expires = number(claims["exp"]), expires > now,
              claims["nbf"] == nil || number(claims["nbf"]).map({ $0 <= now }) == true,
              let subject = claims["sub"] as? String, !subject.isEmpty else {
            throw ChatLoginError.invalidIdentity
        }
        return subject
    }

    private static func number(_ value: Any?) -> Double? {
        guard let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID(),
              number.doubleValue.isFinite else { return nil }
        return number.doubleValue
    }

    private static func publicKey(_ key: Key) -> SecKey? {
        guard let modulus = key.n.flatMap(decodeBase64URL), let first = modulus.first, first != 0,
              let exponent = key.e.flatMap(decodeBase64URL), let leadingExponent = exponent.first,
              leadingExponent != 0, exponent.count <= 8 else { return nil }
        let bitCount = modulus.count * 8 - first.leadingZeroBitCount
        guard (2048...8192).contains(bitCount) else { return nil }

        // Security accepts an RSA public key in PKCS #1 DER format.
        var fields = derInteger(modulus)
        fields.append(derInteger(exponent))
        let encoded = der(0x30, fields)
        let attributes: [String: Any] = [
            kSecAttrKeyType as String: kSecAttrKeyTypeRSA,
            kSecAttrKeyClass as String: kSecAttrKeyClassPublic,
            kSecAttrKeySizeInBits as String: bitCount,
        ]
        return SecKeyCreateWithData(encoded as CFData, attributes as CFDictionary, nil)
    }

    private static func derInteger(_ value: Data) -> Data {
        if let first = value.first, first & 0x80 != 0 {
            var positive = Data([0])
            positive.append(value)
            return der(0x02, positive)
        }
        return der(0x02, value)
    }

    private static func der(_ tag: UInt8, _ value: Data) -> Data {
        var output = Data([tag])
        if value.count < 128 {
            output.append(UInt8(value.count))
        } else {
            var length = value.count
            var octets: [UInt8] = []
            while length > 0 {
                octets.append(UInt8(truncatingIfNeeded: length))
                length >>= 8
            }
            output.append(0x80 | UInt8(octets.count))
            output.append(contentsOf: octets.reversed())
        }
        output.append(value)
        return output
    }

    private static func decodeBase64URL(_ encoded: String) -> Data? {
        guard encoded.range(of: #"\A[A-Za-z0-9_-]+\z"#, options: .regularExpression) != nil else { return nil }
        let standard = encoded.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        let padded = standard + String(repeating: "=", count: (4 - standard.utf8.count % 4) % 4)
        guard let data = Data(base64Encoded: padded),
              data.base64EncodedString().replacingOccurrences(of: "=", with: "") == standard else { return nil }
        return data
    }
}
