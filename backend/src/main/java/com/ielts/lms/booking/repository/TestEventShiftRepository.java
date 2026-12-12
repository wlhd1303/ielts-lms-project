package com.ielts.lms.booking.repository;

import com.ielts.lms.booking.entity.TestEventShift;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface TestEventShiftRepository extends JpaRepository<TestEventShift, Long> {

    List<TestEventShift> findByTestEventId(Long eventId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT s FROM TestEventShift s WHERE s.id = :id")
    Optional<TestEventShift> findByIdForUpdate(@Param("id") Long id);
}
