/**
 * AppException
 * Responsibility : Typed exception hierarchy — every error maps to an HTTP status code
 * Pattern used   : Sealed class hierarchy flowing to GlobalExceptionHandler
 * Dependencies   : None
 */

package com.faturl.analyticsservice.exception

sealed class AppException(val statusCode: Int, message: String) : RuntimeException(message)

class NotFoundException(message: String = "Resource not found") : AppException(404, message)

class ForbiddenException(message: String = "Forbidden") : AppException(403, message)

class UnauthorizedException(message: String = "Unauthorized") : AppException(401, message)

class ValidationException(message: String) : AppException(400, message)

class GatewayTimeoutException(message: String = "Analytics data is temporarily unavailable for this link.") : AppException(504, message)

class ServiceUnavailableException(message: String) : AppException(503, message)
