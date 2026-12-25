package com.ielts.lms.booking;

import com.ielts.lms.booking.converter.LocalDateStringConverter;
import com.ielts.lms.booking.entity.SupportBooking;
import com.ielts.lms.booking.entity.TaAvailability;
import com.ielts.lms.booking.entity.TestEvent;
import com.ielts.lms.entity.User;
import jakarta.persistence.Convert;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

import java.lang.reflect.Field;
import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

class LocalDateStringConverterTest {

    private final LocalDateStringConverter converter = new LocalDateStringConverter();

    @Test
    void convertToDatabaseColumn_standardDate_returnsIsoString() {
        assertEquals("2026-12-25", converter.convertToDatabaseColumn(LocalDate.of(2026, 12, 25)));
    }

    @Test
    void convertToDatabaseColumn_leapDay_returnsIsoString() {
        assertEquals("2028-02-29", converter.convertToDatabaseColumn(LocalDate.of(2028, 2, 29)));
    }

    @Test
    void convertToDatabaseColumn_null_returnsNull() {
        assertNull(converter.convertToDatabaseColumn(null));
    }

    @ParameterizedTest
    @CsvSource({
            "'2026-12-25', 2026, 12, 25",
            "' 2026-12-25 ', 2026, 12, 25",
            "'2026-12-25 00:00:00', 2026, 12, 25"
    })
    void convertToEntityAttribute_validStrings_returnsLocalDate(String raw, int year, int month, int day) {
        assertEquals(LocalDate.of(year, month, day), converter.convertToEntityAttribute(raw));
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   "})
    void convertToEntityAttribute_blankOrNull_returnsNull(String raw) {
        assertNull(converter.convertToEntityAttribute(raw));
    }

    @Test
    void dateFields_carryLocalDateStringConverterAnnotation() throws NoSuchFieldException {
        assertHasLocalDateStringConverter(TestEvent.class, "eventDate");
        assertHasLocalDateStringConverter(User.class, "targetExamDate");
        assertHasLocalDateStringConverter(SupportBooking.class, "bookingDate");
        assertHasLocalDateStringConverter(TaAvailability.class, "availableDate");
    }

    private void assertHasLocalDateStringConverter(Class<?> entityClass, String fieldName) throws NoSuchFieldException {
        Field field = entityClass.getDeclaredField(fieldName);
        Convert convert = field.getAnnotation(Convert.class);
        assertNotNull(convert, entityClass.getSimpleName() + "#" + fieldName + " must have @Convert");
        assertEquals(LocalDateStringConverter.class, convert.converter(),
                entityClass.getSimpleName() + "#" + fieldName + " must use LocalDateStringConverter");
    }
}
