/**
 * UserAgentParser
 * Responsibility : Extract device_type, browser, and OS from a User-Agent string
 * Pattern used   : Stateless utility — pure function, no dependencies, fail-open
 * Dependencies   : None (regex-free ordered string matching for performance)
 */

package com.faturl.analyticsservice.useragent

import org.springframework.stereotype.Component

data class ParsedUserAgent(
    val deviceType: String,
    val browser: String,
    val os: String
)

@Component
class UserAgentParser {

    fun parse(userAgent: String): ParsedUserAgent {
        val ua = userAgent.lowercase()
        return ParsedUserAgent(
            deviceType = detectDeviceType(ua),
            browser = detectBrowser(ua),
            os = detectOs(ua)
        )
    }

    private fun detectDeviceType(ua: String): String = when {
        ua.contains("ipad") -> "tablet"
        ua.contains("tablet") -> "tablet"
        ua.contains("android") && !ua.contains("mobile") -> "tablet"
        ua.contains("mobile") -> "mobile"
        ua.contains("iphone") -> "mobile"
        ua.contains("android") -> "mobile"
        ua.contains("windows phone") -> "mobile"
        else -> "desktop"
    }

    private fun detectBrowser(ua: String): String = when {
        // Edge must be checked before Chrome — Edge also contains "chrome"
        ua.contains("edg/") || ua.contains("edge/") -> "Edge"
        ua.contains("opr/") || ua.contains("opera") -> "Opera"
        ua.contains("chrome") && !ua.contains("chromium") -> "Chrome"
        ua.contains("chromium") -> "Chromium"
        ua.contains("firefox") || ua.contains("fxios") -> "Firefox"
        // Safari must be checked after Chrome — Safari also in Chrome UA
        ua.contains("safari") -> "Safari"
        ua.contains("msie") || ua.contains("trident") -> "Internet Explorer"
        else -> "Other"
    }

    private fun detectOs(ua: String): String = when {
        ua.contains("windows phone") -> "Windows Phone"
        ua.contains("windows") -> "Windows"
        ua.contains("iphone") || ua.contains("ipad") -> "iOS"
        ua.contains("mac os") || ua.contains("macintosh") -> "macOS"
        ua.contains("android") -> "Android"
        ua.contains("linux") -> "Linux"
        ua.contains("cros") -> "ChromeOS"
        else -> "Other"
    }
}
