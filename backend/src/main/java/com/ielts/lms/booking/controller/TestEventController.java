package com.ielts.lms.booking.controller;

import com.ielts.lms.booking.dto.PublicTestEventDto;
import com.ielts.lms.booking.dto.RegisterEventShiftDto;
import com.ielts.lms.booking.entity.TestEventRegistration;
import com.ielts.lms.booking.service.ExamPdfExportService;
import com.ielts.lms.booking.service.TestEventService;
import com.ielts.lms.entity.User;
import com.ielts.lms.service.UserService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/booking/events")
@RequiredArgsConstructor
public class TestEventController {

    private final TestEventService eventService;
    private final com.ielts.lms.booking.service.TestEventExamService examService;
    private final ExamPdfExportService examPdfExportService;
    private final UserService userService;

    /**
     * Danh sách sự kiện thi đang mở đăng ký
     */
    @GetMapping("/open")
    public ResponseEntity<List<PublicTestEventDto>> getOpenEvents() {
        List<PublicTestEventDto> dtos = eventService.getOpenEvents().stream()
                .map(PublicTestEventDto::fromEntity)
                .collect(Collectors.toList());
        return ResponseEntity.ok(dtos);
    }

    /**
     * Danh sách các sự kiện thi đã công khai (phục vụ Bảng Xếp Hạng)
     */
    @GetMapping("/published")
    public ResponseEntity<List<PublicTestEventDto>> getPublishedEvents() {
        List<PublicTestEventDto> dtos = eventService.getPublishedEvents().stream()
                .map(PublicTestEventDto::fromEntity)
                .collect(Collectors.toList());
        return ResponseEntity.ok(dtos);
    }

    /**
     * Bảng xếp hạng đợt thi thử dành cho học viên
     */
    @GetMapping("/{eventId}/leaderboard")
    public ResponseEntity<com.ielts.lms.booking.dto.EventLeaderboardDto> getEventLeaderboard(
            @PathVariable Long eventId,
            @RequestParam(required = false) Long shiftId,
            @RequestParam(required = false) String skill) {
        User currentUser = null;
        try {
            currentUser = userService.getMyProfile();
        } catch (Exception e) {
            // Unauthenticated or guest view
        }
        boolean isAdmin = currentUser != null && ("ROLE_ADMIN".equalsIgnoreCase(currentUser.getRole()) || "ADMIN".equalsIgnoreCase(currentUser.getRole()));
        return ResponseEntity.ok(examService.getEventLeaderboard(eventId, shiftId, skill, currentUser, isAdmin));
    }

    /**
     * Học viên đăng ký tham gia ca thi
     */
    @PostMapping("/register")
    public ResponseEntity<TestEventRegistration> registerShift(
            @Valid @RequestBody RegisterEventShiftDto dto) {
        User currentUser = userService.getMyProfile();
        return ResponseEntity.ok(eventService.registerShift(dto, currentUser));
    }

    /**
     * Lấy các ca thi mà học viên hiện tại đã đăng ký kèm kết quả thi
     */
    @GetMapping("/my-registrations")
    public ResponseEntity<List<TestEventRegistration>> getMyRegistrations() {
        User currentUser = userService.getMyProfile();
        return ResponseEntity.ok(eventService.getMyRegistrations(currentUser));
    }

    /**
     * Hủy đăng ký ca thi trước hạn
     */
    @DeleteMapping("/registrations/{id}/cancel")
    public ResponseEntity<Map<String, String>> cancelRegistration(@PathVariable Long id) {
        User currentUser = userService.getMyProfile();
        eventService.cancelRegistration(id, currentUser);
        return ResponseEntity.ok(Map.of("message", "Đã hủy đăng ký ca thi thành công!"));
    }

    /**
     * Kiểm tra trạng thái truy cập phòng thi (đếm ngược phòng chờ, kiểm tra khung giờ mở đề 1 tiếng)
     */
    @GetMapping("/shifts/{shiftId}/access-status")
    public ResponseEntity<com.ielts.lms.booking.dto.ExamAccessStatusDto> getExamAccessStatus(
            @PathVariable Long shiftId) {
        User currentUser = userService.getMyProfile();
        return ResponseEntity.ok(examService.getExamAccessStatus(shiftId, currentUser));
    }

    /**
     * Học viên bấm Bắt đầu làm bài -> Kích hoạt đồng hồ tính giờ riêng và nhận đề thi
     */
    @PostMapping("/shifts/{shiftId}/start-exam")
    public ResponseEntity<com.ielts.lms.booking.dto.StartExamResponseDto> startExam(
            @PathVariable Long shiftId) {
        User currentUser = userService.getMyProfile();
        return ResponseEntity.ok(examService.startExam(shiftId, currentUser));
    }

    /**
     * Học viên tự động lưu nháp đáp án trong lúc làm bài
     */
    @PostMapping("/shifts/{shiftId}/save-draft")
    public ResponseEntity<Map<String, Object>> saveExamDraft(
            @PathVariable Long shiftId,
            @RequestBody(required = false) com.ielts.lms.booking.dto.SubmitEventExamDto dto) {
        User currentUser = userService.getMyProfile();
        return ResponseEntity.ok(examService.saveExamDraft(shiftId, dto, currentUser));
    }

    /**
     * Học viên nộp bài thi -> Tự động chấm điểm và quy đổi Band Score IELTS
     */
    @PostMapping("/shifts/{shiftId}/submit-exam")
    public ResponseEntity<com.ielts.lms.booking.dto.ExamSubmissionResultDto> submitExam(
            @PathVariable Long shiftId,
            @RequestBody com.ielts.lms.booking.dto.SubmitEventExamDto dto) {
        User currentUser = userService.getMyProfile();
        return ResponseEntity.ok(examService.submitExam(shiftId, dto, currentUser));
    }

    /**
     * Học viên xem kết quả bài thi cá nhân
     */
    @GetMapping("/registrations/{regId}/my-result")
    public ResponseEntity<com.ielts.lms.booking.dto.ExamSubmissionResultDto> getMyExamResult(
            @PathVariable Long regId) {
        User currentUser = userService.getMyProfile();
        return ResponseEntity.ok(examService.getMyExamResult(regId, currentUser));
    }

    /**
     * Tải file PDF Phiếu Đáp Án & Bài Làm đối chiếu của thí sinh
     */
    @GetMapping("/registrations/{regId}/export-answer-pdf")
    public ResponseEntity<byte[]> exportAnswerSheetPdf(@PathVariable Long regId) {
        User currentUser = userService.getMyProfile();
        byte[] pdfBytes = examPdfExportService.generateAnswerSheetPdf(regId, currentUser);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        headers.setContentDisposition(
                ContentDisposition.attachment().filename("Phieu_Dap_An_Reg_" + regId + ".pdf").build()
        );
        headers.setContentLength(pdfBytes.length);
        headers.setCacheControl(CacheControl.noStore());
        return ResponseEntity.ok().headers(headers).body(pdfBytes);
    }

    /**
     * Tải file PDF Đề Thi (không kèm đáp án)
     */
    @GetMapping("/registrations/{regId}/export-exam-pdf")
    public ResponseEntity<Resource> exportExamPaperPdf(@PathVariable Long regId) {
        User currentUser = userService.getMyProfile();
        return examPdfExportService.exportExamPaperPdf(regId, currentUser);
    }

    /**
     * Tải file Audio (MP3/WAV/M4A/OGG) của đề thi Listening
     */
    @GetMapping("/registrations/{regId}/export-audio")
    public ResponseEntity<Resource> exportExamAudio(@PathVariable Long regId) {
        User currentUser = userService.getMyProfile();
        return examPdfExportService.exportExamAudio(regId, currentUser);
    }

    /**
     * Admin tự reset lượt thi của mình trong ca thi để kiểm thử
     */
    @PostMapping("/shifts/{shiftId}/reset-my-exam")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<?> resetMyExam(@PathVariable Long shiftId) {
        User currentUser = userService.getMyProfile();
        examService.resetMyExamInShift(shiftId, currentUser);
        return ResponseEntity.ok(Map.of("message", "Đã đặt lại lượt thi của bạn thành công!"));
    }
}
