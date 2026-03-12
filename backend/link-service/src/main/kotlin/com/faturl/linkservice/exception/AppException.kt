/**
 * AppException
 * Responsibility : Typed exception hierarchy — every error maps to an HTTP status code
 * Pattern used   : Sealed class hierarchy flowing to GlobalExceptionHandler
 * Dependencies   : None
 */

package com.faturl.linkservice.exception

sealed class AppException(val statusCode: Int, message: String) : RuntimeException(message)

class NotFoundException(message: String = "Resource not found") : AppException(404, message)

class ValidationException(message: String) : AppException(400, message)

class UnauthorizedException(message: String = "Unauthorized") : AppException(401, message)

class ForbiddenException(message: String = "Forbidden") : AppException(403, message)

class ConflictException(
    message: String,
    val details: Map<String, Any?> = emptyMap()
) : AppException(409, message)

class UnprocessableEntityException(message: String) : AppException(422, message)

class TooManyRequestsException(message: String) : AppException(429, message)

class ServiceUnavailableException(message: String) : AppException(503, message)
