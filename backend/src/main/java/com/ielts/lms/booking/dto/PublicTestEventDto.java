package com.ielts.lms.booking.dto;

import com.ielts.lms.booking.entity.TestEvent;
import com.ielts.lms.booking.entity.TestEventShift;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PublicTestEventDto {
    private Long id;
    private String title;
    private String description;
    private LocalDate eventDate;
    private String location;
    private LocalDateTime registrationDeadline;
    private String status;
    private String examFormat;
    private String skillType;
    private Integer durationMinutes;
    private Boolean allowReview;
    private Boolean isLeaderboardPublic;
    private Boolean isPublished;
    private Timestamp leaderboardPublishedAt;

    @Builder.Default
    private List<TestEventShift> shifts = new ArrayList<>();

    private Timestamp createdAt;
    private Timestamp updatedAt;

    public static PublicTestEventDto fromEntity(TestEvent event) {
        if (event == null) {
            return null;
        }
        return PublicTestEventDto.builder()
                .id(event.getId())
                .title(event.getTitle())
                .description(event.getDescription())
                .eventDate(event.getEventDate())
                .location(event.getLocation())
                .registrationDeadline(event.getRegistrationDeadline())
                .status(event.getStatus())
                .examFormat(event.getExamFormat())
                .skillType(event.getSkillType())
                .durationMinutes(event.getDurationMinutes())
                .allowReview(event.getAllowReview())
                .isLeaderboardPublic(event.getIsLeaderboardPublic())
                .isPublished(event.getIsPublished())
                .leaderboardPublishedAt(event.getLeaderboardPublishedAt())
                .shifts(event.getShifts() != null ? new ArrayList<>(event.getShifts()) : new ArrayList<>())
                .createdAt(event.getCreatedAt())
                .updatedAt(event.getUpdatedAt())
                .build();
    }
}
