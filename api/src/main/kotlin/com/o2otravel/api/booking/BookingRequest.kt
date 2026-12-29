package com.o2otravel.api.booking

import com.o2otravel.api.BadRequestException
import com.o2otravel.api.catalog.StayRequest
import java.time.LocalDate
import java.util.UUID

data class BookerBody(val name: String? = null, val email: String? = null, val phone: String? = null)

/** POST /api/bookings body as sent; every field is checked in [validate], so nothing here is trusted yet. */
data class CreateBookingBody(
    val stayId: UUID? = null,
    val roomTypeId: UUID? = null,
    val ratePlanId: UUID? = null,
    val checkIn: String? = null,
    val checkOut: String? = null,
    val rooms: Int? = null,
    val adults: Int? = null,
    val children: Int? = null,
    val booker: BookerBody? = null,
    val agreeThirdParty: Boolean? = null,
)

data class Booker(val name: String, val email: String, val phoneDigits: String)

/** A booking request after validation. Prices are not part of it: the server computes them (docs/11 A2-3). */
data class NewBooking(val stayId: UUID, val roomTypeId: UUID, val ratePlanId: UUID, val stay: StayRequest, val booker: Booker) {
    /** Canonical form for the idempotency fingerprint: same key + different content is refused (docs/11 A2-6). */
    fun canonical(): ByteArray =
        listOf(stayId, roomTypeId, ratePlanId, stay.checkIn, stay.checkOut, stay.rooms, stay.adults, stay.children,
            booker.name, booker.email, booker.phoneDigits).joinToString("\u001f").toByteArray()
}

data class PaymentConfirmBody(val paymentKey: String? = null, val orderId: String? = null, val amount: Long? = null)

private val CONTROL = Regex("""[\p{Cc}\p{Cf}]""")
private val EMAIL = Regex("""^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$""")
private val MOBILE = Regex("""^01[016789]\d{7,8}$""")
private val IDEMPOTENCY_KEY = Regex("""^[A-Za-z0-9_-]{16,64}$""")
private val BOOKING_NO = Regex("""^[A-Z0-9]{10}$""")
private val PAYMENT_KEY = Regex("""^[A-Za-z0-9_-]{1,200}$""")
private const val MAX_NAME = 30
private const val MAX_EMAIL = 100

fun CreateBookingBody.validate(today: LocalDate): NewBooking {
    if (agreeThirdParty != true) bad("숙소에 예약자 정보를 제공하는 데 동의해야 예약할 수 있어요.")
    val stay = StayRequest.parse(checkIn, checkOut, rooms?.toString(), adults?.toString(), children?.toString(), today)
    return NewBooking(
        stayId = stayId ?: bad("숙소를 다시 선택해 주세요."),
        roomTypeId = roomTypeId ?: bad("객실을 다시 선택해 주세요."),
        ratePlanId = ratePlanId ?: bad("요금을 다시 선택해 주세요."),
        stay = stay,
        booker = (booker ?: bad("예약자 정보를 입력해 주세요.")).validate(),
    )
}

private fun BookerBody.validate(): Booker {
    val cleanName = name?.trim().orEmpty()
    if (cleanName.isEmpty() || cleanName.length > MAX_NAME || CONTROL.containsMatchIn(cleanName)) bad("예약자 이름을 확인해 주세요.")
    val cleanEmail = email?.trim().orEmpty()
    if (cleanEmail.length > MAX_EMAIL || !EMAIL.matches(cleanEmail)) bad("이메일 주소를 확인해 주세요.")
    val rawPhone = phone.orEmpty()
    val digits = rawPhone.filter { it.isDigit() }
    if (!MOBILE.matches(digits) || rawPhone.any { !it.isDigit() && it != '-' && it != ' ' }) bad("휴대폰 번호를 확인해 주세요.")
    return Booker(cleanName, cleanEmail.lowercase(), digits)
}

fun parseIdempotencyKey(raw: String?): String =
    raw?.takeIf { IDEMPOTENCY_KEY.matches(it) } ?: bad("요청 키가 올바르지 않아요. 화면을 새로 고쳐 주세요.")

/** A malformed number cannot belong to anyone, so it reads as not found (no oracle for valid shapes). */
fun isBookingNo(raw: String): Boolean = BOOKING_NO.matches(raw)

data class PaymentConfirmation(val paymentKey: String, val orderId: String, val amount: Long)

fun PaymentConfirmBody.validate(): PaymentConfirmation {
    val key = paymentKey?.takeIf { PAYMENT_KEY.matches(it) } ?: bad("결제 정보가 올바르지 않아요.")
    val order = orderId?.takeIf { it.length in 6..64 } ?: bad("결제 정보가 올바르지 않아요.")
    val value = amount?.takeIf { it > 0 } ?: bad("결제 금액이 올바르지 않아요.")
    return PaymentConfirmation(key, order, value)
}

private fun bad(message: String): Nothing = throw BadRequestException(message)
