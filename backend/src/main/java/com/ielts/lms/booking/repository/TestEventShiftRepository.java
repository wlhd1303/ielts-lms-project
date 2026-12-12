package com.ielts.lms.booking.repository;

import com.ielts.lms.booking.entity.TestEventShift;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface TestEventShiftRepository extends JpaRepository<TestEventShift, Long> {

    List<TestEventShift> findByTestEventId(Long eventId);

    @Query(value = "SELECT * FROM test_event_shifts WHERE id = :id FOR UPDATE", nativeQuery = true)
    Optional<TestEventShift> findByIdForUpdate(@Param("id") Long id);
}
