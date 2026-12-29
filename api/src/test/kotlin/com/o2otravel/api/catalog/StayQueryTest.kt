package com.o2otravel.api.catalog

import com.o2otravel.api.BadRequestException
import java.time.LocalDate
import java.util.UUID
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull

class StayQueryTest {
    private val today = LocalDate.of(2027, 1, 10)

    private fun parse(checkIn: String? = "2027-01-11", checkOut: String? = "2027-01-13", rooms: String? = null,
                      adults: String? = null, children: String? = null) =
        StayRequest.parse(checkIn, checkOut, rooms, adults, children, today)

    private fun rejected(block: () -> Unit): String = assertFailsWith<BadRequestException> { block() }.message.orEmpty()

    @Test
    fun `defaults to one room for two adults and counts nights`() {
        val stay = parse()

        assertEquals(StayRequest(LocalDate.of(2027, 1, 11), LocalDate.of(2027, 1, 13), 1, 2, 0), stay)
        assertEquals(2, stay.nights)
    }

    @Test
    fun `guests per room round up`() {
        assertEquals(3, parse(rooms = "2", adults = "3", children = "2").guestsPerRoom)
    }

    @Test
    fun `rejects bad stays with a Korean message`() {
        assertEquals("체크인 날짜를 골라 주세요.", rejected { parse(checkIn = null) })
        assertEquals("체크아웃 날짜 형식이 올바르지 않아요.", rejected { parse(checkOut = "2027/01/13") })
        assertEquals("체크인은 오늘 이후로 골라 주세요.", rejected { parse(checkIn = "2027-01-09") })
        assertEquals("체크인은 1년 안으로 골라 주세요.", rejected { parse(checkIn = "2028-01-11", checkOut = "2028-01-12") })
        assertEquals("숙박은 1박부터 30박까지 검색할 수 있어요.", rejected { parse(checkOut = "2027-01-11") })
        assertEquals("숙박은 1박부터 30박까지 검색할 수 있어요.", rejected { parse(checkOut = "2027-02-11") })
        assertEquals("인원은 최대 9명까지예요.", rejected { parse(adults = "5", children = "5") })
        assertEquals("객실마다 성인 1명 이상이 필요해요.", rejected { parse(rooms = "3", adults = "2") })
        assertEquals("객실 수 형식이 올바르지 않아요.", rejected { parse(rooms = "abc") })
        assertEquals("객실 수은(는) 1~9 사이로 골라 주세요.", rejected { parse(rooms = "10") })
    }

    @Test
    fun `today and exactly 30 nights are allowed`() {
        assertEquals(30, parse(checkIn = "2027-01-10", checkOut = "2027-02-09").nights)
    }

    @Test
    fun `region, ids and sort accept only known shapes`() {
        assertNull(parseRegion(" "))
        assertEquals("jeju", parseRegion("jeju"))
        assertEquals("지역을 다시 선택해 주세요.", rejected { parseRegion("Jeju'--") })

        val id = UUID.randomUUID()
        assertEquals(listOf(id), parseIds("$id, $id"))
        assertEquals("숙소 ID 형식이 올바르지 않아요.", rejected { parseIds("$id,nope") })
        assertEquals("한 번에 50개까지 조회할 수 있어요.", rejected { parseIds((1..51).joinToString(",") { UUID.randomUUID().toString() }) })

        assertEquals(StaySort.RECOMMENDED, parseSort(null))
        assertEquals(StaySort.PRICE, parseSort("price"))
        assertEquals("정렬 방식을 다시 선택해 주세요.", rejected { parseSort("p.name; drop table x") })

        assertNull(parseOptionalFlag(" "))
        assertEquals(false, parseOptionalFlag("0"))
        assertEquals(true, parseFlag("true"))
        assertEquals("필터 값이 올바르지 않아요.", rejected { parseFlag("TRUE!") })
    }
}
