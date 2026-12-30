package com.o2otravel.api

import com.o2otravel.api.booking.IdempotencyConflictException
import com.o2otravel.api.crypto.CryptoUnavailableException
import com.o2otravel.api.db.CatalogBusyException
import org.slf4j.LoggerFactory
import org.springframework.dao.DataAccessException
import org.springframework.http.HttpStatus
import org.springframework.transaction.TransactionException
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.MethodArgumentNotValidException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestControllerAdvice

/** A request the API refuses, with a message written for the customer. */
class BadRequestException(message: String) : RuntimeException(message)

class NotFoundException(message: String) : RuntimeException(message)

/** The request is valid but the resource's state refuses it (sold out, expired, in progress). */
class ConflictException(val code: String, message: String) : RuntimeException(message)

/** The member has not finished sign-up consent, so they may not book yet. */
class ForbiddenException(val code: String, message: String) : RuntimeException(message)

/** The PG refused the payment; nothing was charged. */
class PaymentDeclinedException(val code: String, message: String) : RuntimeException(message)

/** A dependency we need for this request (Temporal, the PII key) is not available; nothing was kept. */
class DependencyUnavailableException(message: String, cause: Throwable? = null) : RuntimeException(message, cause)

/** Request errors in the common envelope; messages are our own, never parser or SQL text. */
@RestControllerAdvice
class ApiExceptionHandler {

    @ExceptionHandler(MethodArgumentNotValidException::class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    fun invalid(e: MethodArgumentNotValidException): ApiResponse<Nothing> {
        // A binding failure's default message is Spring's conversion text, not ours.
        val first = e.bindingResult.fieldErrors.firstOrNull()?.takeUnless { it.isBindingFailure }
        return ApiResponse.fail("VALIDATION_FAILED", first?.defaultMessage ?: CHECK_INPUT)
    }

    @ExceptionHandler(BadRequestException::class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    fun badRequest(e: BadRequestException) = ApiResponse.fail("VALIDATION_FAILED", e.message ?: CHECK_INPUT)

    @ExceptionHandler(NotFoundException::class)
    @ResponseStatus(HttpStatus.NOT_FOUND)
    fun notFound(e: NotFoundException) = ApiResponse.fail("NOT_FOUND", e.message ?: "찾을 수 없어요.")

    @ExceptionHandler(ConflictException::class)
    @ResponseStatus(HttpStatus.CONFLICT)
    fun conflict(e: ConflictException) = ApiResponse.fail(e.code, e.message ?: TRY_AGAIN)

    @ExceptionHandler(ForbiddenException::class)
    @ResponseStatus(HttpStatus.FORBIDDEN)
    fun forbidden(e: ForbiddenException) = ApiResponse.fail(e.code, e.message ?: TRY_AGAIN)

    @ExceptionHandler(IdempotencyConflictException::class)
    @ResponseStatus(HttpStatus.UNPROCESSABLE_CONTENT)
    fun idempotency(e: IdempotencyConflictException) =
        ApiResponse.fail("IDEMPOTENCY_MISMATCH", "예약 정보가 바뀌었어요. 상품을 다시 골라 예약해 주세요.")

    @ExceptionHandler(PaymentDeclinedException::class)
    @ResponseStatus(HttpStatus.PAYMENT_REQUIRED)
    fun declined(e: PaymentDeclinedException) = ApiResponse.fail(e.code, e.message ?: "결제가 승인되지 않았어요.")

    @ExceptionHandler(DependencyUnavailableException::class, CryptoUnavailableException::class)
    @ResponseStatus(HttpStatus.SERVICE_UNAVAILABLE)
    fun dependency(e: RuntimeException): ApiResponse<Nothing> {
        log.error("dependency unavailable", e)
        return ApiResponse.fail("SERVICE_UNAVAILABLE", TRY_AGAIN)
    }

    @ExceptionHandler(HttpMessageNotReadableException::class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    fun unreadable(e: HttpMessageNotReadableException) = ApiResponse.fail("MALFORMED_REQUEST", "요청 형식이 올바르지 않아요.")

    @ExceptionHandler(CatalogBusyException::class)
    @ResponseStatus(HttpStatus.SERVICE_UNAVAILABLE)
    fun busy(e: CatalogBusyException): ApiResponse<Nothing> {
        log.warn("catalog read limit reached")
        return ApiResponse.fail("SERVICE_BUSY", "지금 찾는 분이 많아요. 잠시 후 다시 시도해 주세요.")
    }

    @ExceptionHandler(DataAccessException::class, TransactionException::class)
    @ResponseStatus(HttpStatus.SERVICE_UNAVAILABLE)
    fun storage(e: RuntimeException): ApiResponse<Nothing> {
        log.error("storage failure", e)
        return ApiResponse.fail("SERVICE_UNAVAILABLE", "잠시 후 다시 시도해 주세요.")
    }

    private companion object {
        val log = LoggerFactory.getLogger(ApiExceptionHandler::class.java)
        const val CHECK_INPUT = "입력값을 확인해 주세요."
        const val TRY_AGAIN = "잠시 후 다시 시도해 주세요."
    }
}
