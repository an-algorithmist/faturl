/**
 * GlobalExceptionHandler
 * Responsibility : Maps all AppException subtypes to structured error responses — no stack traces
 * Pattern used   : @ControllerAdvice — single place for all HTTP error mapping
 * Dependencies   : AppException hierarchy
 */

package com.faturl.analyticsservice.api.advice

import com.faturl.analyticsservice.exception.AppException
import com.fasterxml.jackson.annotation.JsonProperty
import jakarta.servlet.http.HttpServletRequest
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.access.AccessDeniedException
import org.springframework.security.core.AuthenticationException
import org.springframework.validation.FieldError
import org.springframework.web.bind.MethodArgumentNotValidException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import java.time.OffsetDateTime

data class ErrorResponse(
    @JsonProperty("error") val error: String,
    @JsonProperty("status") val status: Int,
    @JsonProperty("path") val path: String,
    @JsonProperty("timestamp") val timestamp: OffsetDateTime = OffsetDateTime.now(),
    @JsonProperty("errors") val errors: Map<String, List<String>>? = null
)

@RestControllerAdvice
class GlobalExceptionHandler {

    private val log = LoggerFactory.getLogger(javaClass)

    @ExceptionHandler(AppException::class)
    fun handleAppException(ex: AppException, request: HttpServletRequest): ResponseEntity<ErrorResponse> {
        if (ex.statusCode >= 500) {
            log.error("app.exception path={} status={} error={}", request.requestURI, ex.statusCode, ex.message)
        }
        return ResponseEntity.status(ex.statusCode).body(
            ErrorResponse(error = ex.message ?: "error", status = ex.statusCode, path = request.requestURI)
        )
    }

    @ExceptionHandler(MethodArgumentNotValidException::class)
    fun handleValidation(ex: MethodArgumentNotValidException, request: HttpServletRequest): ResponseEntity<ErrorResponse> {
        val fieldErrors = ex.bindingResult.allErrors.associate { error ->
            val field = if (error is FieldError) error.field else error.objectName
            field to listOf(error.defaultMessage ?: "invalid")
        }
        return ResponseEntity.badRequest().body(
            ErrorResponse(
                error = "Validation failed",
                status = 400,
                path = request.requestURI,
                errors = fieldErrors
            )
        )
    }

    @ExceptionHandler(AuthenticationException::class)
    fun handleAuthenticationException(ex: AuthenticationException, request: HttpServletRequest): ResponseEntity<ErrorResponse> {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(
            ErrorResponse(error = "Unauthorized", status = 401, path = request.requestURI)
        )
    }

    @ExceptionHandler(AccessDeniedException::class)
    fun handleAccessDeniedException(ex: AccessDeniedException, request: HttpServletRequest): ResponseEntity<ErrorResponse> {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(
            ErrorResponse(error = "Forbidden", status = 403, path = request.requestURI)
        )
    }

    @ExceptionHandler(Exception::class)
    fun handleGeneric(ex: Exception, request: HttpServletRequest): ResponseEntity<ErrorResponse> {
        log.error("unhandled.exception path={} error={}", request.requestURI, ex.message, ex)
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(
            ErrorResponse(error = "Internal server error", status = 500, path = request.requestURI)
        )
    }
}
