/**
 * GlobalExceptionHandler
 * Responsibility : Map all AppException subtypes and Spring validation errors to consistent error responses
 * Pattern used   : @ControllerAdvice — single global error boundary, no HTTP status codes in service layer
 * Dependencies   : AppException hierarchy
 */

package com.faturl.linkservice.api.advice

import com.faturl.linkservice.exception.AppException
import com.faturl.linkservice.exception.ConflictException
import jakarta.servlet.http.HttpServletRequest
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.access.AccessDeniedException
import org.springframework.validation.FieldError
import org.springframework.web.bind.MethodArgumentNotValidException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import java.time.OffsetDateTime

data class ErrorResponse(
    val error: String,
    val message: String,
    val status: Int,
    val path: String,
    val timestamp: String,
    val errors: Map<String, List<String>>? = null,
    val details: Map<String, Any?>? = null
)

@RestControllerAdvice
class GlobalExceptionHandler {

    private val log = LoggerFactory.getLogger(GlobalExceptionHandler::class.java)

    @ExceptionHandler(AppException::class)
    fun handleAppException(ex: AppException, request: HttpServletRequest): ResponseEntity<ErrorResponse> {
        val details = if (ex is ConflictException && ex.details.isNotEmpty()) ex.details else null
        return ResponseEntity
            .status(ex.statusCode)
            .body(
                ErrorResponse(
                    error = httpErrorName(ex.statusCode),
                    message = ex.message ?: "An error occurred.",
                    status = ex.statusCode,
                    path = request.requestURI,
                    timestamp = OffsetDateTime.now().toString(),
                    details = details
                )
            )
    }

    @ExceptionHandler(MethodArgumentNotValidException::class)
    fun handleValidation(ex: MethodArgumentNotValidException, request: HttpServletRequest): ResponseEntity<ErrorResponse> {
        val fieldErrors = ex.bindingResult.allErrors
            .filterIsInstance<FieldError>()
            .groupBy({ it.field }, { it.defaultMessage ?: "Invalid value" })

        return ResponseEntity
            .status(HttpStatus.BAD_REQUEST)
            .body(
                ErrorResponse(
                    error = "bad_request",
                    message = "Validation failed.",
                    status = 400,
                    path = request.requestURI,
                    timestamp = OffsetDateTime.now().toString(),
                    errors = fieldErrors
                )
            )
    }

    @ExceptionHandler(AccessDeniedException::class)
    fun handleAccessDenied(ex: AccessDeniedException, request: HttpServletRequest): ResponseEntity<ErrorResponse> =
        ResponseEntity.status(403).body(
            ErrorResponse("forbidden", "Forbidden.", 403, request.requestURI, OffsetDateTime.now().toString())
        )

    @ExceptionHandler(Exception::class)
    fun handleUnexpected(ex: Exception, request: HttpServletRequest): ResponseEntity<ErrorResponse> {
        log.error("unhandled.exception path=${request.requestURI} error=${ex.message}", ex)
        return ResponseEntity.status(500).body(
            ErrorResponse("internal_server_error", "An unexpected error occurred.", 500, request.requestURI, OffsetDateTime.now().toString())
        )
    }

    private fun httpErrorName(statusCode: Int): String = when (statusCode) {
        400 -> "bad_request"
        401 -> "unauthorized"
        403 -> "forbidden"
        404 -> "not_found"
        409 -> "conflict"
        410 -> "gone"
        422 -> "unprocessable_entity"
        429 -> "too_many_requests"
        503 -> "service_unavailable"
        else -> "error"
    }
}
