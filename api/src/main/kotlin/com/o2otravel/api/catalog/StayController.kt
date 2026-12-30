package com.o2otravel.api.catalog

import com.o2otravel.api.ApiResponse
import com.o2otravel.api.NotFoundException
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/**
 * Public stay search and detail (docs/10 A4). Parameters arrive as strings and are parsed here, so every
 * rejection carries our own Korean message instead of a conversion error.
 */
@RestController
@RequestMapping("/api/stays")
class StayController(private val catalog: CatalogQueries, private val clock: Clock) {

    @GetMapping
    fun list(
        @RequestParam(required = false) region: String?,
        @RequestParam(required = false) ids: String?,
        @RequestParam(required = false) domestic: String?,
        @RequestParam(required = false) freeCancel: String?,
        @RequestParam(required = false) breakfast: String?,
        @RequestParam(required = false) size: String?,
    ): ApiResponse<List<StaySummary>> {
        val idList = parseIds(ids)
        val request = StayListRequest(
            region = parseRegion(region),
            ids = idList,
            domestic = parseOptionalFlag(domestic),
            size = idList?.size ?: parseInt(size, StayLimits.DEFAULT_PAGE_SIZE, "개수", 1, StayLimits.MAX_PAGE_SIZE),
            freeCancel = parseFlag(freeCancel),
            breakfast = parseFlag(breakfast),
        )
        return ApiResponse.ok(catalog.list(request, today()))
    }

    @GetMapping("/search")
    @Suppress("LongParameterList") // one parameter per query-string field of the search form
    fun search(
        @RequestParam(required = false) region: String?,
        @RequestParam(required = false) checkIn: String?,
        @RequestParam(required = false) checkOut: String?,
        @RequestParam(required = false) rooms: String?,
        @RequestParam(required = false) adults: String?,
        @RequestParam(required = false) children: String?,
        @RequestParam(required = false) freeCancel: String?,
        @RequestParam(required = false) breakfast: String?,
        @RequestParam(required = false) sort: String?,
        @RequestParam(required = false) page: String?,
        @RequestParam(required = false) size: String?,
    ): ApiResponse<StayPage> {
        val today = today()
        val request = StaySearchRequest(
            region = parseRegion(region),
            stay = StayRequest.parse(checkIn, checkOut, rooms, adults, children, today),
            freeCancel = parseFlag(freeCancel),
            breakfast = parseFlag(breakfast),
            sort = parseSort(sort),
            page = parseInt(page, 1, "페이지", 1, StayLimits.MAX_PAGE),
            size = parseInt(size, StayLimits.DEFAULT_PAGE_SIZE, "개수", 1, StayLimits.MAX_PAGE_SIZE),
        )
        return ApiResponse.ok(catalog.search(request, today))
    }

    @GetMapping("/{id}")
    fun detail(@PathVariable id: String): ApiResponse<StayDetail> =
        ApiResponse.ok(catalog.detail(stayId(id)) ?: throw NotFoundException(NOT_FOUND))

    @GetMapping("/{id}/offers")
    fun offers(
        @PathVariable id: String,
        @RequestParam(required = false) checkIn: String?,
        @RequestParam(required = false) checkOut: String?,
        @RequestParam(required = false) rooms: String?,
        @RequestParam(required = false) adults: String?,
        @RequestParam(required = false) children: String?,
    ): ApiResponse<List<StayOffer>> {
        val today = today()
        val stay = StayRequest.parse(checkIn, checkOut, rooms, adults, children, today)
        return ApiResponse.ok(catalog.offers(stayId(id), stay, today) ?: throw NotFoundException(NOT_FOUND))
    }

    /** Check-in rules are Korean calendar days, whatever the server's own zone. */
    private fun today(): LocalDate = LocalDate.now(clock.withZone(SEOUL))

    private fun stayId(raw: String): UUID =
        runCatching { UUID.fromString(raw) }.getOrElse { throw NotFoundException(NOT_FOUND) }

    private companion object {
        val SEOUL: ZoneId = ZoneId.of("Asia/Seoul")
        const val NOT_FOUND = "숙소를 찾을 수 없어요."
    }
}
