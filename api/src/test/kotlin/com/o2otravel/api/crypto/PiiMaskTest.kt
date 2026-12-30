package com.o2otravel.api.crypto

import javax.crypto.Cipher
import javax.crypto.spec.SecretKeySpec
import kotlin.test.Test
import kotlin.test.assertEquals

class PiiMaskTest {
    @Test
    fun `card numbers keep only the BIN, so no run of 7 digits reaches the V5 CHECK`() {
        val masked = maskCardNumber("43301234****123*")
        assertEquals("433012**********", masked)
        assertEquals(false, Regex("[0-9]{7,}").containsMatchIn(masked))
        assertEquals("1234-56**-****-****", maskCardNumber("1234-5678-9012-3456"))
    }

    @Test
    fun `names and phones are masked for display`() {
        assertEquals("*", maskName("홍"))
        assertEquals("김*", maskName("김철"))
        assertEquals("홍*동", maskName("홍길동"))
        assertEquals("남**수", maskName("남궁민수"))
        assertEquals("010-****-5678", maskPhone("01012345678"))
    }

    @Test
    fun `JDK key wrap matches RFC 3394 and so the openssl wrap in db-local pg sh`() {
        // RFC 3394 §4.6: 256-bit key data with a 256-bit KEK.
        val kek = SecretKeySpec(hex("000102030405060708090A0B0C0D0E0F101112131415161718191A1B1C1D1E1F"), "AES")
        val wrapped = hex("28C9F404C4B810F4CBCCB35CFB87F8263F5786E2D80ED326CBC7F0E71A99F43BFB988B9B7A02DD21")

        val key = Cipher.getInstance("AESWrap").apply { init(Cipher.UNWRAP_MODE, kek) }.unwrap(wrapped, "AES", Cipher.SECRET_KEY)

        assertEquals("00112233445566778899AABBCCDDEEFF000102030405060708090A0B0C0D0E0F", key.encoded.joinToString("") { "%02X".format(it) })
    }

    private fun hex(s: String) = ByteArray(s.length / 2) { s.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
}
