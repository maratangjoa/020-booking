package com.o2otravel.api

/** The one response envelope every API returns. */
data class ApiResponse<T>(val success: Boolean, val data: T?, val error: ApiError?) {
    companion object {
        fun <T> ok(data: T) = ApiResponse(true, data, null)
        fun fail(code: String, message: String) = ApiResponse<Nothing>(false, null, ApiError(code, message))
    }
}

data class ApiError(val code: String, val message: String)
