package com.o2otravel.api.catalog

import com.o2otravel.api.BadRequestException
import java.time.LocalDate
import java.time.format.DateTimeParseException
import java.time.temporal.ChronoUnit
import java.util.UUID

/** Limits shared with the web search form (web/src/lib/search/types.ts LIMITS). */
object StayLimits {
    const val MAX_NIGHTS = 30
    const val MAX_DAYS_AHEAD = 365L
    const val MAX_ROOMS = 9
    const val MAX_GUESTS = 9
    const val MAX_PAGE_SIZE = 50
    const val DEFAULT_PAGE_SIZE = 20
    const val MAX_IDS = 50
    const val MAX_PAGE = 100
    /** Window for the "1박 최저가" shown when no dates are chosen (docs/10 A2-7). */
    const val FROM_PRICE_DAYS = 30
}

private val REGION_ID = Regex("^[a-z][a-z0-9-]{1,31}$")

/** A validated stay: dates and party size, checked the same way for search and for one property's offers. */
data class StayRequest(val checkIn: LocalDate, val checkOut: LocalDate, val rooms: Int, val adults: Int, val children: Int) {
    val nights: Int get() = ChronoUnit.DAYS.between(checkIn, checkOut).toInt()

    /** Guests per room, rounded up; infants do not count against room capacity. */
    val guestsPerRoom: Int get() = (adults + children + rooms - 1) / rooms

    companion object {
        fun parse(checkIn: String?, checkOut: String?, rooms: String?, adults: String?, children: String?, today: LocalDate): StayRequest {
            val start = parseDate(checkIn, "체크인")
            val end = parseDate(checkOut, "체크아웃")
            val roomCount = parseInt(rooms, 1, "객실 수", 1, StayLimits.MAX_ROOMS)
            val adultCount = parseInt(adults, 2, "성인 수", 1, StayLimits.MAX_GUESTS)
            val childCount = parseInt(children, 0, "아동 수", 0, StayLimits.MAX_GUESTS)
            val nights = ChronoUnit.DAYS.between(start, end)
            when {
                start.isBefore(today) -> bad("체크인은 오늘 이후로 골라 주세요.")
                start.isAfter(today.plusDays(StayLimits.MAX_DAYS_AHEAD)) -> bad("체크인은 1년 안으로 골라 주세요.")
                nights < 1 || nights > StayLimits.MAX_NIGHTS -> bad("숙박은 1박부터 ${StayLimits.MAX_NIGHTS}박까지 검색할 수 있어요.")
                adultCount + childCount > StayLimits.MAX_GUESTS -> bad("인원은 최대 ${StayLimits.MAX_GUESTS}명까지예요.")
                adultCount < roomCount -> bad("객실마다 성인 1명 이상이 필요해요.")
            }
            return StayRequest(start, end, roomCount, adultCount, childCount)
        }
    }
}

enum class StaySort { RECOMMENDED, PRICE }

data class StaySearchRequest(
    val region: String?,
    val stay: StayRequest,
    val freeCancel: Boolean,
    val breakfast: Boolean,
    val sort: StaySort,
    val page: Int,
    val size: Int,
) {
    val offset: Int get() = (page - 1) * size
}

data class StayListRequest(
    val region: String?,
    val ids: List<UUID>?,
    val domestic: Boolean?,
    val size: Int,
    val freeCancel: Boolean = false,
    val breakfast: Boolean = false,
)

fun parseRegion(raw: String?): String? =
    raw?.takeIf { it.isNotBlank() }?.also { if (!REGION_ID.matches(it)) bad("지역을 다시 선택해 주세요.") }

fun parseIds(raw: String?): List<UUID>? {
    if (raw.isNullOrBlank()) return null
    val parts = raw.split(',')
    if (parts.size > StayLimits.MAX_IDS) bad("한 번에 ${StayLimits.MAX_IDS}개까지 조회할 수 있어요.")
    return parts.map { runCatching { UUID.fromString(it.trim()) }.getOrElse { bad("숙소 ID 형식이 올바르지 않아요.") } }.distinct()
}

fun parseSort(raw: String?): StaySort = when (raw) {
    null, "", "recommended" -> StaySort.RECOMMENDED
    "price" -> StaySort.PRICE
    else -> bad("정렬 방식을 다시 선택해 주세요.")
}

fun parseFlag(raw: String?): Boolean = parseOptionalFlag(raw) ?: false

/** Blank means "not given"; anything but 1/true/0/false is rejected rather than silently read as false. */
fun parseOptionalFlag(raw: String?): Boolean? = when (raw?.trim()) {
    null, "" -> null
    "1", "true" -> true
    "0", "false" -> false
    else -> bad("필터 값이 올바르지 않아요.")
}

fun parseInt(raw: String?, default: Int, label: String, min: Int, max: Int): Int {
    if (raw.isNullOrBlank()) return default
    val value = raw.toIntOrNull() ?: bad("$label 형식이 올바르지 않아요.")
    if (value !in min..max) bad("${label}은(는) $min~$max 사이로 골라 주세요.")
    return value
}

private fun parseDate(raw: String?, label: String): LocalDate {
    if (raw.isNullOrBlank()) bad("$label 날짜를 골라 주세요.")
    return try {
        LocalDate.parse(raw)
    } catch (e: DateTimeParseException) {
        bad("$label 날짜 형식이 올바르지 않아요.")
    }
}

private fun bad(message: String): Nothing = throw BadRequestException(message)
