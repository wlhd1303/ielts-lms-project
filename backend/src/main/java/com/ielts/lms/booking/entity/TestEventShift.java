package com.ielts.lms.booking.entity;

import com.fasterxml.jackson.annotation.JsonBackReference;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.persistence.*;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDate;

@Entity
@Table(name = "test_event_shifts")
@Data
@NoArgsConstructor
public class TestEventShift {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "event_id", nullable = false)
    @JsonBackReference
    private TestEvent testEvent;

    @Column(name = "shift_name", nullable = false)
    private String shiftName; // e.g. "Ca 1 (08:30 - 11:30)"

    @Column(name = "start_time", nullable = false, length = 10)
    private String startTime; // "08:30"

    @Column(name = "end_time", nullable = false, length = 10)
    private String endTime; // "11:30"

    @Column(name = "max_capacity", nullable = false)
    private Integer maxCapacity; // Số lượng học viên tối đa

    @Column(name = "current_registered", nullable = false)
    private Integer currentRegistered = 0;

    @JsonProperty(value = "eventId", access = JsonProperty.Access.READ_ONLY)
    public Long getEventId() {
        return testEvent != null ? testEvent.getId() : null;
    }

    @JsonProperty(value = "eventTitle", access = JsonProperty.Access.READ_ONLY)
    public String getEventTitle() {
        return testEvent != null ? testEvent.getTitle() : null;
    }

    @JsonProperty(value = "eventDate", access = JsonProperty.Access.READ_ONLY)
    public LocalDate getEventDate() {
        return testEvent != null ? testEvent.getEventDate() : null;
    }

    @JsonProperty(value = "examFormat", access = JsonProperty.Access.READ_ONLY)
    public String getExamFormat() {
        return testEvent != null ? testEvent.getExamFormat() : null;
    }

    @JsonProperty(value = "skillType", access = JsonProperty.Access.READ_ONLY)
    public String getSkillType() {
        return testEvent != null ? testEvent.getSkillType() : null;
    }
}
