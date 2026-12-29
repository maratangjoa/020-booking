package com.o2otravel.api.crypto

import java.nio.ByteBuffer
import java.security.Key
import java.security.SecureRandom
import java.util.Base64
import java.util.concurrent.ConcurrentHashMap
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import org.springframework.beans.factory.annotation.Value
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component

/** The ciphertext was altered or belongs to another row or column (AAD mismatch). */
class PiiIntegrityException(message: String, cause: Throwable) : RuntimeException(message, cause)

/** No usable PII key (KEK missing or no ACTIVE row): personal data is not accepted rather than stored in clear. */
class CryptoUnavailableException(message: String) : RuntimeException(message)

/**
 * Envelope encryption for `*_enc` columns (docs/11 A2-13, 01 설계): AES-256-GCM with a data key that is stored in
 * app.crypto_key wrapped (RFC 3394) by the KEK from the environment. Blob = key id (2 bytes) + IV (12) + ciphertext+tag.
 * The AAD names the column and row, so a ciphertext copied onto another row or column does not decrypt.
 * Key lookups run in the caller's actor transaction (every API role may read crypto_key).
 */
@Component
class PiiCipher(private val jdbc: JdbcClient, @Value("\${o2o.pii.kek:}") kekBase64: String) {
    private val kek: Key? = kekBase64.takeIf { it.isNotBlank() }?.let { decodeKek(it) }
    // shortcut: keys are cached for the process lifetime, so a rotation needs a restart; reload on rotation in step 13.
    private val keys = ConcurrentHashMap<Int, SecretKey>()
    private val random = SecureRandom()

    fun encrypt(plain: String, aad: String): ByteArray {
        val (id, key) = activeKey()
        val iv = ByteArray(IV_BYTES).also(random::nextBytes)
        val cipher = Cipher.getInstance(GCM).apply {
            init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))
            updateAAD(aad.toByteArray())
        }
        val body = cipher.doFinal(plain.toByteArray())
        return ByteBuffer.allocate(2 + IV_BYTES + body.size).putShort(id.toShort()).put(iv).put(body).array()
    }

    fun decrypt(blob: ByteArray, aad: String): String {
        require(blob.size > 2 + IV_BYTES) { "ciphertext too short" }
        val buffer = ByteBuffer.wrap(blob)
        val id = buffer.short.toInt()
        val iv = ByteArray(IV_BYTES).also(buffer::get)
        val body = ByteArray(buffer.remaining()).also(buffer::get)
        val cipher = Cipher.getInstance(GCM).apply {
            init(Cipher.DECRYPT_MODE, key(id), GCMParameterSpec(TAG_BITS, iv))
            updateAAD(aad.toByteArray())
        }
        return try {
            String(cipher.doFinal(body))
        } catch (e: javax.crypto.AEADBadTagException) {
            throw PiiIntegrityException("PII ciphertext does not match $aad", e)
        }
    }

    /**
     * Keyed hash for request fingerprints that cover personal data: unlike a plain SHA-256 it cannot be brute-forced
     * from a database dump without the KEK. The HMAC key is derived from the KEK for this one purpose.
     */
    fun fingerprint(data: ByteArray): ByteArray {
        val wrapping = kek ?: throw CryptoUnavailableException("PII_KEK is not set")
        val derived = Mac.getInstance(HMAC).apply { init(SecretKeySpec(wrapping.encoded, HMAC)) }.doFinal(FINGERPRINT_LABEL)
        return Mac.getInstance(HMAC).apply { init(SecretKeySpec(derived, HMAC)) }.doFinal(data)
    }

    private fun activeKey(): Pair<Int, SecretKey> {
        val row = jdbc.sql("select key_id, wrapped_dek from app.crypto_key where purpose = 'PII' and status = 'ACTIVE'")
            .query { rs, _ -> rs.getInt("key_id") to rs.getBytes("wrapped_dek") }.optional()
            .orElseThrow { CryptoUnavailableException("no ACTIVE PII key") }
        return row.first to keys.computeIfAbsent(row.first) { unwrap(row.second) }
    }

    private fun key(id: Int): SecretKey = keys[id] ?: run {
        val wrapped = jdbc.sql("select wrapped_dek from app.crypto_key where key_id = :id and purpose = 'PII' and status <> 'RETIRED'")
            .param("id", id).query { rs, _ -> rs.getBytes(1) }.optional()
            .orElseThrow { CryptoUnavailableException("PII key $id is not available") }
        keys.computeIfAbsent(id) { unwrap(wrapped) }
    }

    private fun unwrap(wrapped: ByteArray): SecretKey {
        val wrapping = kek ?: throw CryptoUnavailableException("PII_KEK is not set")
        val cipher = Cipher.getInstance("AESWrap").apply { init(Cipher.UNWRAP_MODE, wrapping) }
        return cipher.unwrap(wrapped, "AES", Cipher.SECRET_KEY) as SecretKey
    }

    private companion object {
        const val GCM = "AES/GCM/NoPadding"
        const val IV_BYTES = 12
        const val TAG_BITS = 128
        const val KEK_BYTES = 32
        const val HMAC = "HmacSHA256"
        val FINGERPRINT_LABEL = "o2o:idempotency-fingerprint:v1".toByteArray()

        fun decodeKek(base64: String): Key {
            val bytes = runCatching { Base64.getDecoder().decode(base64.trim()) }.getOrNull()
            require(bytes != null && bytes.size == KEK_BYTES) { "PII_KEK must be 32 bytes, base64-encoded" }
            return SecretKeySpec(bytes, "AES")
        }
    }
}

/** `홍길동` → `홍*동`, `김철` → `김*`: the shape a front desk needs to recognise a guest. */
fun maskName(name: String): String = when {
    name.length <= 1 -> "*"
    name.length == 2 -> name.take(1) + "*"
    else -> name.take(1) + "*".repeat(name.length - 2) + name.takeLast(1)
}

/** `01012345678` → `010-****-5678`. */
fun maskPhone(digits: String): String = "${digits.take(3)}-****-${digits.takeLast(4)}"

/**
 * Keeps only the first 6 digits (the card BIN): `43301234****123*` → `433012**********`. Toss's own mask has 8 leading
 * digits, which the V5 CHECK (no run of 7+ digits) refuses, so it is masked again before it is stored.
 */
fun maskCardNumber(raw: String): String {
    var digits = 0
    return raw.map { c -> if (c.isDigit() && ++digits > CARD_BIN_DIGITS) '*' else c }.joinToString("")
}

private const val CARD_BIN_DIGITS = 6
