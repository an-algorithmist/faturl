package com.faturl.linkservice.config

import org.springframework.context.annotation.Configuration
import org.springframework.core.convert.converter.Converter
import org.springframework.core.convert.converter.ConverterFactory
import org.springframework.format.FormatterRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer

@Configuration
class WebConfig : WebMvcConfigurer {
    override fun addFormatters(registry: FormatterRegistry) {
        registry.addConverterFactory(CaseInsensitiveEnumConverterFactory())
    }
}

class CaseInsensitiveEnumConverterFactory : ConverterFactory<String, Enum<*>> {
    override fun <T : Enum<*>> getConverter(targetType: Class<T>): Converter<String, T> {
        return StringToEnumConverter(targetType)
    }

    private class StringToEnumConverter<T : Enum<*>>(private val enumType: Class<T>) : Converter<String, T> {
        override fun convert(source: String): T {
            return enumType.enumConstants.firstOrNull { it.name.equals(source, ignoreCase = true) }
                ?: throw IllegalArgumentException("No enum constant ${enumType.canonicalName}.$source")
        }
    }
}
