package com.ielts.lms.booking.repository;

import com.ielts.lms.booking.entity.TestEventRegistration;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface TestEventRegistrationRepository extends JpaRepository<TestEventRegistration, Long> {

    List<TestEventRegistration> findByShiftId(Long shiftId);

    List<TestEventRegistration> findByShiftTestEventId(Long eventId);

    List<TestEventRegistration> findByShiftIdOrderByRegisteredAtDesc(Long shiftId);

    List<TestEventRegistration> findByUserIdOrderByRegisteredAtDesc(Long userId);

    @Query(value = "SELECT * FROM test_event_registrations WHERE shift_id = :shiftId AND user_id = :userId AND (status IS NULL OR status != 'CANCELLED') ORDER BY registered_at DESC, id DESC LIMIT 1", nativeQuery = true)
    Optional<TestEventRegistration> findByShiftIdAndUserId(@Param("shiftId") Long shiftId, @Param("userId") Long userId);

    boolean existsByShiftIdAndUserIdAndStatusNot(Long shiftId, Long userId, String status);

    @Query("SELECT r FROM TestEventRegistration r WHERE r.examStartedAt IS NOT NULL AND r.examSubmittedAt IS NULL AND (r.status IS NULL OR r.status NOT IN ('CANCELLED', 'ATTENDED', 'SUBMITTED'))")
    List<TestEventRegistration> findActiveUnsubmittedRegistrations();
}
