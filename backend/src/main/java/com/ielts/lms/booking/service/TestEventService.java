package com.ielts.lms.booking.service;

import com.ielts.lms.booking.dto.CreateTestEventDto;
import com.ielts.lms.booking.dto.RegisterEventShiftDto;
import com.ielts.lms.booking.dto.UpdateShiftScoreDto;
import com.ielts.lms.booking.entity.TestEvent;
import com.ielts.lms.booking.entity.TestEventQuestion;
import com.ielts.lms.booking.entity.TestEventRegistration;
import com.ielts.lms.booking.entity.TestEventShift;
import com.ielts.lms.booking.repository.TestEventQuestionRepository;
import com.ielts.lms.booking.repository.TestEventRegistrationRepository;
import com.ielts.lms.booking.repository.TestEventRepository;
import com.ielts.lms.booking.repository.TestEventShiftRepository;
import com.ielts.lms.entity.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.*;

@Service
@RequiredArgsConstructor
@Slf4j
public class TestEventService {

    public static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    private final TestEventRepository eventRepository;
    private final TestEventShiftRepository shiftRepository;
    private final TestEventRegistrationRepository registrationRepository;
    private final TestEventQuestionRepository questionRepository;

    /**
     * Lấy danh sách sự kiện thi đang mở đăng ký cho học viên (chỉ lấy sự kiện OPEN và đã CÔNG KHAI)
     */
    public List<TestEvent> getOpenEvents() {
        return eventRepository.findByStatusAndIsPublishedTrueOrderByEventDateAsc("OPEN");
    }

    /**
     * Lấy danh sách sự kiện thi đã công khai cho Bảng xếp hạng (cả OPEN, CLOSED, COMPLETED)
     */
    public List<TestEvent> getPublishedEvents() {
        return eventRepository.findByIsPublishedTrueOrderByEventDateDesc();
    }

    /**
     * Lấy toàn bộ sự kiện cho Admin
     */
    public List<TestEvent> getAllEventsAdmin() {
        return eventRepository.findAllByOrderByEventDateDesc();
    }

    /**
     * Admin tạo sự kiện thi mới và chia ca
     */
    @Transactional
    public TestEvent createEvent(CreateTestEventDto dto, User currentUser) {
        TestEvent event = new TestEvent();
        LocalDate previousEventDate = event.getEventDate();
        event.setTitle(dto.getTitle().trim());
        event.setDescription(dto.getDescription());
        event.setEventDate(dto.getEventDate());
        event.setLocation(dto.getLocation().trim());
        event.setRegistrationDeadline(dto.getRegistrationDeadline());
        event.setStatus("OPEN");
        event.setExamFormat(dto.getExamFormat() != null ? dto.getExamFormat() : "OFFLINE");
        event.setSkillType(dto.getSkillType());
        event.setDurationMinutes(dto.getDurationMinutes() != null ? dto.getDurationMinutes() : 60);
        event.setPdfUrl(dto.getPdfUrl());
        event.setAudioUrl(dto.getAudioUrl());
        event.setPassageText(dto.getPassageText());
        event.setAllowReview(dto.getAllowReview() != null ? dto.getAllowReview() : true);
        event.setIsLeaderboardPublic(dto.getIsLeaderboardPublic() != null ? dto.getIsLeaderboardPublic() : true);
        event.setIsPublished(dto.getIsPublished() != null ? dto.getIsPublished() : false);

        List<TestEventShift> shifts = new ArrayList<>();
        if (dto.getShifts() != null) {
            for (CreateTestEventDto.ShiftDto sDto : dto.getShifts()) {
                TestEventShift shift = new TestEventShift();
                shift.setTestEvent(event);
                shift.setShiftName(sDto.getShiftName().trim());
                shift.setStartTime(sDto.getStartTime().trim());
                shift.setEndTime(sDto.getEndTime().trim());
                shift.setMaxCapacity(sDto.getMaxCapacity());
                shift.setCurrentRegistered(0);
                shifts.add(shift);
            }
        }
        event.setShifts(shifts);

        return eventRepository.save(event);
    }

    /**
     * Admin cập nhật thông tin sự kiện thi và các ca thi
     */
    @Transactional
    public TestEvent updateEvent(Long eventId, CreateTestEventDto dto) {
        TestEvent event = eventRepository.findById(eventId)
                .orElseThrow(() -> new RuntimeException("Không tìm thấy kỳ thi thử có ID " + eventId));

        LocalDate previousEventDate = event.getEventDate();
        event.setTitle(dto.getTitle().trim());
        event.setDescription(dto.getDescription());
        event.setEventDate(dto.getEventDate());
        event.setLocation(dto.getLocation().trim());
        event.setRegistrationDeadline(dto.getRegistrationDeadline());
        if (dto.getStatus() != null && !dto.getStatus().trim().isEmpty()) {
            event.setStatus(dto.getStatus().trim());
        }
        if (dto.getExamFormat() != null) event.setExamFormat(dto.getExamFormat());
        if (dto.getSkillType() != null) event.setSkillType(dto.getSkillType());
        if (dto.getDurationMinutes() != null && dto.getDurationMinutes() > 0) {
            event.setDurationMinutes(dto.getDurationMinutes());
        }
        if (dto.getPdfUrl() != null) event.setPdfUrl(dto.getPdfUrl());
        if (dto.getAudioUrl() != null) event.setAudioUrl(dto.getAudioUrl());
        if (dto.getPassageText() != null) event.setPassageText(dto.getPassageText());
        if (dto.getAllowReview() != null) event.setAllowReview(dto.getAllowReview());
        if (dto.getIsLeaderboardPublic() != null) event.setIsLeaderboardPublic(dto.getIsLeaderboardPublic());
        if (dto.getIsPublished() != null) event.setIsPublished(dto.getIsPublished());

        if (dto.getShifts() != null) {
            List<TestEventShift> currentShifts = event.getShifts();
            if (currentShifts == null) {
                currentShifts = new ArrayList<>();
                event.setShifts(currentShifts);
            }

            Set<Long> keptShiftIds = new HashSet<>();
            List<TestEventShift> shiftsToAdd = new ArrayList<>();

            for (CreateTestEventDto.ShiftDto sDto : dto.getShifts()) {
                TestEventShift shiftToUse = null;
                if (sDto.getId() != null) {
                    for (TestEventShift cur : currentShifts) {
                        if (Objects.equals(cur.getId(), sDto.getId())) {
                            shiftToUse = cur;
                            break;
                        }
                    }
                }
                if (shiftToUse == null) {
                    for (TestEventShift cur : currentShifts) {
                        if (cur.getShiftName().trim().equalsIgnoreCase(sDto.getShiftName().trim())) {
                            shiftToUse = cur;
                            break;
                        }
                    }
                }

                if (shiftToUse != null) {
                    boolean timeOrDateChanged = (shiftToUse.getStartTime() != null && !shiftToUse.getStartTime().trim().equals(sDto.getStartTime().trim()))
                            || (shiftToUse.getEndTime() != null && !shiftToUse.getEndTime().trim().equals(sDto.getEndTime().trim()))
                            || (dto.getEventDate() != null && !dto.getEventDate().equals(previousEventDate));

                    shiftToUse.setShiftName(sDto.getShiftName().trim());
                    shiftToUse.setStartTime(sDto.getStartTime().trim());
                    shiftToUse.setEndTime(sDto.getEndTime().trim());
                    shiftToUse.setMaxCapacity(sDto.getMaxCapacity());
                    if (shiftToUse.getId() != null) {
                        keptShiftIds.add(shiftToUse.getId());
                    }

                    // Nếu giờ thi hoặc ngày thi được thay đổi, tự động reset các lượt thi dở dang chưa nộp bài để có thể thi theo khung giờ mới
                    if (timeOrDateChanged && shiftToUse.getId() != null) {
                        List<TestEventRegistration> regs = registrationRepository.findByShiftId(shiftToUse.getId());
                        boolean hasChanges = false;
                        for (TestEventRegistration r : regs) {
                            if (r.getExamSubmittedAt() == null && r.getExamStartedAt() != null) {
                                r.setExamStartedAt(null);
                                r.setStatus("REGISTERED");
                                r.setStudentAnswers(null);
                                hasChanges = true;
                            }
                        }
                        if (hasChanges) {
                            registrationRepository.saveAll(regs);
                            log.info("Đã tự động reset các lượt thi dở dang của ca ID {} do thay đổi thời gian thi", shiftToUse.getId());
                        }
                    }
                } else {
                    TestEventShift newShift = new TestEventShift();
                    newShift.setTestEvent(event);
                    newShift.setCurrentRegistered(0);
                    newShift.setShiftName(sDto.getShiftName().trim());
                    newShift.setStartTime(sDto.getStartTime().trim());
                    newShift.setEndTime(sDto.getEndTime().trim());
                    newShift.setMaxCapacity(sDto.getMaxCapacity());
                    shiftsToAdd.add(newShift);
                }
            }

            // Xóa các ca thi cũ thực sự bị gỡ bỏ khỏi sự kiện (và xóa đăng ký kèm theo)
            Iterator<TestEventShift> it = currentShifts.iterator();
            while (it.hasNext()) {
                TestEventShift cur = it.next();
                if (cur.getId() != null && !keptShiftIds.contains(cur.getId())) {
                    List<TestEventRegistration> regs = registrationRepository.findByShiftId(cur.getId());
                    if (!regs.isEmpty()) {
                        registrationRepository.deleteAll(regs);
                    }
                    it.remove();
                }
            }

            currentShifts.addAll(shiftsToAdd);
        }

        return eventRepository.save(event);
    }

    /**
     * Admin xóa sự kiện thi và các dữ liệu liên quan
     */
    @Transactional
    public void deleteEvent(Long eventId) {
        TestEvent event = eventRepository.findById(eventId)
                .orElseThrow(() -> new RuntimeException("Không tìm thấy kỳ thi thử có ID " + eventId));

        if (event.getShifts() != null) {
            for (TestEventShift shift : event.getShifts()) {
                List<TestEventRegistration> regs = registrationRepository.findByShiftId(shift.getId());
                if (!regs.isEmpty()) {
                    registrationRepository.deleteAll(regs);
                }
            }
        }
        eventRepository.delete(event);
    }

    /**
     * Học viên đăng ký ca thi với cơ chế khóa số lượng an toàn
     */
    @Transactional
    public TestEventRegistration registerShift(RegisterEventShiftDto dto, User currentUser) {
        if (currentUser == null) {
            throw new RuntimeException("Bạn cần đăng nhập để đăng ký ca thi!");
        }

        TestEventShift shift = shiftRepository.findByIdForUpdate(dto.getShiftId())
                .orElseThrow(() -> new RuntimeException("Không tìm thấy ca thi đã chọn!"));

        TestEvent event = shift.getTestEvent();
        if (event == null || !"OPEN".equals(event.getStatus())) {
            throw new RuntimeException("Sự kiện thi này hiện không mở đăng ký!");
        }

        if (!Boolean.TRUE.equals(event.getIsPublished())) {
            throw new RuntimeException("Kỳ thi này hiện đang tạm ẩn hoặc chưa được công khai!");
        }

        if (event.getRegistrationDeadline() != null && LocalDateTime.now(VN_ZONE).isAfter(event.getRegistrationDeadline())) {
            throw new RuntimeException("Đã hết hạn đăng ký cho kỳ thi này!");
        }

        // Kiểm tra xem học viên đã đăng ký ca này trước đó chưa
        boolean alreadyRegistered = registrationRepository.existsByShiftIdAndUserIdAndStatusNot(
                shift.getId(), currentUser.getId(), "CANCELLED"
        );
        if (alreadyRegistered) {
            throw new RuntimeException("Bạn đã đăng ký tham gia ca thi này rồi!");
        }

        // Kiểm tra sĩ số ca thi
        if (shift.getCurrentRegistered() >= shift.getMaxCapacity()) {
            throw new RuntimeException("Ca thi này đã đủ số lượng học viên (" + shift.getMaxCapacity() + " bạn). Vui lòng chọn ca khác!");
        }

        // Tăng sĩ số ca thi
        shift.setCurrentRegistered(shift.getCurrentRegistered() + 1);
        shiftRepository.save(shift);

        TestEventRegistration registration = new TestEventRegistration();
        registration.setShift(shift);
        registration.setUser(currentUser);
        registration.setFullName(dto.getFullName() != null && !dto.getFullName().trim().isEmpty() 
                ? dto.getFullName().trim() : currentUser.getFullName());
        registration.setPhone(dto.getPhone());
        registration.setEmail(dto.getEmail());
        registration.setStatus("REGISTERED");

        return registrationRepository.save(registration);
    }

    /**
     * Học viên hủy đăng ký ca thi trước hạn
     */
    @Transactional
    public void cancelRegistration(Long registrationId, User currentUser) {
        TestEventRegistration reg = registrationRepository.findById(registrationId)
                .orElseThrow(() -> new RuntimeException("Không tìm thấy thông tin đăng ký ca thi!"));

        boolean isAdmin = currentUser != null && ("ROLE_ADMIN".equalsIgnoreCase(currentUser.getRole()) || "ADMIN".equalsIgnoreCase(currentUser.getRole()));
        boolean isOwner = currentUser != null && reg.getUser() != null && Objects.equals(reg.getUser().getId(), currentUser.getId());

        if (!isAdmin && !isOwner) {
            throw new RuntimeException("Bạn không có quyền hủy đăng ký ca thi này!");
        }

        if ("CANCELLED".equalsIgnoreCase(reg.getStatus())) {
            return;
        }

        if (!isAdmin && (reg.getExamStartedAt() != null
                || reg.getExamSubmittedAt() != null
                || "IN_PROGRESS".equalsIgnoreCase(reg.getStatus())
                || "SUBMITTED".equalsIgnoreCase(reg.getStatus())
                || "ATTENDED".equalsIgnoreCase(reg.getStatus()))) {
            throw new RuntimeException("Không thể hủy đăng ký sau khi đã bắt đầu hoặc hoàn thành bài thi!");
        }

        reg.setStatus("CANCELLED");
        registrationRepository.save(reg);

        // Giảm sĩ số ca thi
        TestEventShift regShift = reg.getShift();
        if (regShift != null) {
            TestEventShift lockedShift = shiftRepository.findByIdForUpdate(regShift.getId()).orElse(regShift);
            if (lockedShift.getCurrentRegistered() != null && lockedShift.getCurrentRegistered() > 0) {
                lockedShift.setCurrentRegistered(lockedShift.getCurrentRegistered() - 1);
                shiftRepository.save(lockedShift);
            }
        }
    }

    /**
     * Lấy các ca thi mà học viên hiện tại đã đăng ký
     */
    public List<TestEventRegistration> getMyRegistrations(User currentUser) {
        if (currentUser == null) {
            return new ArrayList<>();
        }
        return registrationRepository.findByUserIdOrderByRegisteredAtDesc(currentUser.getId());
    }

    /**
     * Admin xem danh sách thí sinh trong 1 ca thi
     */
    public List<TestEventRegistration> getShiftRegistrations(Long shiftId) {
        return registrationRepository.findByShiftId(shiftId);
    }

    /**
     * Admin / Giảng viên cập nhật điểm thi và nhận xét
     */
    @Transactional
    public TestEventRegistration updateRegistrationScore(Long regId, UpdateShiftScoreDto dto) {
        TestEventRegistration reg = registrationRepository.findById(regId)
                .orElseThrow(() -> new RuntimeException("Không tìm thấy lượt đăng ký!"));

        if (dto.getStatus() != null && !dto.getStatus().trim().isEmpty()) {
            reg.setStatus(dto.getStatus().trim());
        } else {
            reg.setStatus("ATTENDED");
        }
        if (dto.getScoreListening() != null) {
            reg.setScoreListening(dto.getScoreListening());
        }
        if (dto.getScoreReading() != null) {
            reg.setScoreReading(dto.getScoreReading());
        }
        if (dto.getScoreWriting() != null) {
            reg.setScoreWriting(dto.getScoreWriting());
        }
        if (dto.getScoreSpeaking() != null) {
            reg.setScoreSpeaking(dto.getScoreSpeaking());
        }
        if (dto.getOverallScore() != null) {
            reg.setOverallScore(dto.getOverallScore());
        }
        if (dto.getFeedback() != null) {
            reg.setFeedback(dto.getFeedback());
        }

        return registrationRepository.save(reg);
    }

    /**
     * Admin bật / tắt trạng thái công khai (ẩn / hiện) kỳ thi
     */
    @Transactional
    public TestEvent togglePublishEvent(Long eventId, Boolean isPublished) {
        TestEvent event = eventRepository.findById(eventId)
                .orElseThrow(() -> new RuntimeException("Không tìm thấy kỳ thi thử có ID " + eventId));
        if (isPublished != null) {
            event.setIsPublished(isPublished);
        } else {
            event.setIsPublished(!Boolean.TRUE.equals(event.getIsPublished()));
        }
        return eventRepository.save(event);
    }

    /**
     * Admin nhân bản (duplicate) kỳ thi sang bản nháp mới
     */
    @Transactional
    public TestEvent duplicateEvent(Long eventId) {
        TestEvent source = eventRepository.findById(eventId)
                .orElseThrow(() -> new RuntimeException("Không tìm thấy kỳ thi thử có ID " + eventId));

        TestEvent clone = new TestEvent();
        clone.setTitle(source.getTitle() + " (Bản sao)");
        clone.setDescription(source.getDescription());
        clone.setEventDate(source.getEventDate());
        clone.setLocation(source.getLocation());
        clone.setRegistrationDeadline(source.getRegistrationDeadline());
        clone.setStatus("OPEN");
        clone.setExamFormat(source.getExamFormat());
        clone.setSkillType(source.getSkillType());
        clone.setDurationMinutes(source.getDurationMinutes());
        clone.setPdfUrl(source.getPdfUrl());
        clone.setAudioUrl(source.getAudioUrl());
        clone.setPassageText(source.getPassageText());
        clone.setAllowReview(source.getAllowReview());
        clone.setIsLeaderboardPublic(source.getIsLeaderboardPublic());
        clone.setIsPublished(false); // Bản sao luôn để là Bản nháp / Chưa công khai

        List<TestEventShift> clonedShifts = new ArrayList<>();
        if (source.getShifts() != null) {
            for (TestEventShift s : source.getShifts()) {
                TestEventShift ns = new TestEventShift();
                ns.setTestEvent(clone);
                ns.setShiftName(s.getShiftName());
                ns.setStartTime(s.getStartTime());
                ns.setEndTime(s.getEndTime());
                ns.setMaxCapacity(s.getMaxCapacity());
                ns.setCurrentRegistered(0); // Reset số lượng học viên
                clonedShifts.add(ns);
            }
        }
        clone.setShifts(clonedShifts);

        TestEvent saved = eventRepository.save(clone);

        // Copy toàn bộ câu hỏi đề thi (nếu có)
        List<TestEventQuestion> sourceQuestions = questionRepository.findByTestEventIdOrderBySkillAscQuestionNumberAsc(eventId);
        if (sourceQuestions != null && !sourceQuestions.isEmpty()) {
            List<TestEventQuestion> clonedQuestions = new ArrayList<>();
            for (TestEventQuestion q : sourceQuestions) {
                TestEventQuestion nq = new TestEventQuestion();
                nq.setTestEvent(saved);
                nq.setSkill(q.getSkill());
                nq.setQuestionNumber(q.getQuestionNumber());
                nq.setQuestionText(q.getQuestionText());
                nq.setCorrectAnswer(q.getCorrectAnswer());
                clonedQuestions.add(nq);
            }
            questionRepository.saveAll(clonedQuestions);
        }

        return saved;
    }
}
