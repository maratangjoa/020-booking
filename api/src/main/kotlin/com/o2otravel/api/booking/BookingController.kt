package com.o2otravel.api.booking

import com.o2otravel.api.ApiResponse
import com.o2otravel.api.auth.CustomerUser
import com.o2otravel.api.auth.RequestInfo
import com.o2otravel.api.auth.toActor
import jakarta.servlet.http.HttpServletRequest
import java.time.Instant
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** What the checkout page needs to open the payment widget: the server's amount and the hold deadline. */
data class BookingCreated(
    val bookingNo: String,
    val status: String,
    val orderId: String?,
    val orderName: String?,
    val amount: Long?,
    val holdExpiresAt: Instant?,
    val failureReason: String?,
)

/** Customer bookings (docs/11 A4). Signed-in only (SecurityConfig default), CSRF-protected like every POST. */
@RestController
@RequestMapping("/api/bookings")
class BookingController(private val bookings: BookingService) {

    @PostMapping
    fun create(
        @AuthenticationPrincipal(errorOnInvalidType = true) user: CustomerUser,
        @RequestHeader("Idempotency-Key", required = false) key: String?,
        @RequestBody body: CreateBookingBody,
        request: HttpServletRequest,
    ): ApiResponse<BookingCreated> {
        val view = bookings.create(user.toActor(), parseIdempotencyKey(key), body, RequestInfo.of(request).clientIp)
        return ApiResponse.ok(BookingCreated(view.bookingNo, view.status, view.orderId, view.orderName, view.amount, view.holdExpiresAt, view.failureReason))
    }

    @PostMapping("/{bookingNo}/payment/confirm")
    fun confirm(
        @AuthenticationPrincipal(errorOnInvalidType = true) user: CustomerUser,
        @PathVariable bookingNo: String,
        @RequestBody body: PaymentConfirmBody,
    ): ApiResponse<ConfirmView> {
        if (!isBookingNo(bookingNo)) throw com.o2otravel.api.NotFoundException("예약을 찾을 수 없어요.")
        return ApiResponse.ok(bookings.confirm(user.toActor(), bookingNo, body))
    }

    @GetMapping("/{bookingNo}")
    fun detail(
        @AuthenticationPrincipal(errorOnInvalidType = true) user: CustomerUser,
        @PathVariable bookingNo: String,
    ): ApiResponse<BookingDetail> = ApiResponse.ok(bookings.detail(user.toActor(), bookingNo))
}
