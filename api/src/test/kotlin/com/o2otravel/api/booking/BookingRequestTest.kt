package com.o2otravel.api.booking

import com.o2otravel.api.BadRequestException
import java.time.LocalDate
import java.util.UUID
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class BookingRequestTest {
    private val today = LocalDate.of(2027, 1, 10)
    private val body = CreateBookingBody(
        stayId = UUID.randomUUID(), roomTypeId = UUID.randomUUID(), ratePlanId = UUID.randomUUID(),
        checkIn = "2027-01-20", checkOut = "2027-01-22", rooms = 1, adults = 2, children = 0,
        booker = BookerBody(" 홍길동 ", "Hong@Example.com", "010-1234-5678"), agreeThirdParty = true,
    )

    @Test
    fun `a valid body is normalised`() {
        val booking = body.validate(today)

        assertEquals(Booker("홍길동", "hong@example.com", "01012345678"), booking.booker)
        assertEquals(2, booking.stay.nights)
    }

    @Test
    fun `booking needs the partner consent`() {
        val e = assertFailsWith<BadRequestException> { body.copy(agreeThirdParty = false).validate(today) }
        assertTrue(e.message!!.contains("동의"))
        assertFailsWith<BadRequestException> { body.copy(agreeThirdParty = null).validate(today) }
    }

    @Test
    fun `booker fields are checked at the boundary`() {
        listOf(
            BookerBody("", "a@b.co", "01012345678"),
            BookerBody("가".repeat(31), "a@b.co", "01012345678"),
            BookerBody("홍\u0000길동", "a@b.co", "01012345678"),
            BookerBody("홍길동", "not-an-email", "01012345678"),
            BookerBody("홍길동", "a@b.co", "0212345678"),
            BookerBody("홍길동", "a@b.co", "010-1234-567a"),
            BookerBody("홍길동", "a@b.co", null),
        ).forEach { booker ->
            assertFailsWith<BadRequestException>(booker.toString()) { body.copy(booker = booker).validate(today) }
        }
        assertFailsWith<BadRequestException> { body.copy(booker = null).validate(today) }
    }

    @Test
    fun `stay rules are the search rules`() {
        assertFailsWith<BadRequestException> { body.copy(checkIn = "2027-01-09").validate(today) }
        assertFailsWith<BadRequestException> { body.copy(rooms = 3, adults = 2).validate(today) }
        assertFailsWith<BadRequestException> { body.copy(roomTypeId = null).validate(today) }
    }

    @Test
    fun `fingerprint changes with any booked detail`() {
        val a = body.validate(today)

        assertContentEquals(a.canonical(), body.validate(today).canonical())
        assertFalse(a.canonical().contentEquals(body.copy(adults = 1).validate(today).canonical()))
        assertFalse(a.canonical().contentEquals(body.copy(booker = body.booker!!.copy(phone = "01099998888")).validate(today).canonical()))
    }

    @Test
    fun `idempotency key and booking number shapes`() {
        assertEquals("abcdefgh-1234_XYZ", parseIdempotencyKey("abcdefgh-1234_XYZ"))
        listOf(null, "short", "x".repeat(65), "has space 12345678").forEach {
            assertFailsWith<BadRequestException> { parseIdempotencyKey(it) }
        }
        assertTrue(isBookingNo("AB23CD45EF"))
        assertFalse(isBookingNo("ab23cd45ef"))
        assertFalse(isBookingNo("AB23"))
    }

    @Test
    fun `payment confirmation needs key, order and a positive amount`() {
        assertEquals(PaymentConfirmation("pk_1", "O2O-AB23CD45EF", 1000), PaymentConfirmBody("pk_1", "O2O-AB23CD45EF", 1000).validate())
        assertFailsWith<BadRequestException> { PaymentConfirmBody("pk 1", "O2O-AB23CD45EF", 1000).validate() }
        assertFailsWith<BadRequestException> { PaymentConfirmBody("pk_1", "O2O", 1000).validate() }
        assertFailsWith<BadRequestException> { PaymentConfirmBody("pk_1", "O2O-AB23CD45EF", 0).validate() }
    }
}
