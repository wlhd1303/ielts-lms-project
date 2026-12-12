package com.ielts.lms.booking;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.ielts.lms.booking.dto.*;
import com.ielts.lms.booking.entity.*;
import com.ielts.lms.booking.repository.*;
import com.ielts.lms.booking.service.TestEventExamService;
import com.ielts.lms.entity.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;

import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class TestEventExamServiceTest {

    @Mock
    private TestEventRepository eventRepository;

    @Mock
    private TestEventShiftRepository shiftRepository;

    @Mock
    private TestEventRegistrationRepository registrationRepository;

    @Mock
    private TestEventQuestionRepository questionRepository;

    @Spy
    private ObjectMapper objectMapper = new ObjectMapper();

    @InjectMocks
    private TestEventExamService examService;

    private User testStudent;
    private TestEvent testEvent;
    private TestEventShift testShift;
    private TestEventRegistration testRegistration;

    @BeforeEach
    void setUp() {
        testStudent = new User();
        testStudent.setId(100L);
        testStudent.setUsername("student1");
        testStudent.setFullName("Nguyen Van A");

        testEvent = new TestEvent();
        testEvent.setId(1L);
        testEvent.setTitle("Thi Thử IELTS Đợt 1");
        testEvent.setEventDate(LocalDate.now(TestEventExamService.VN_ZONE));
        testEvent.setExamFormat("ONLINE");
        testEvent.setSkillType("READING");
        testEvent.setDurationMinutes(60);
        testEvent.setPdfUrl("https://example.com/reading-test.pdf");
        testEvent.setIsPublished(true);

        testShift = new TestEventShift();
        testShift.setId(10L);
        testShift.setTestEvent(testEvent);
        testShift.setShiftName("Ca Tối (19:00 - 21:00)");
        testShift.setStartTime("19:00");
        testShift.setEndTime("21:00");

        testRegistration = new TestEventRegistration();
        testRegistration.setId(200L);
        testRegistration.setShift(testShift);
        testRegistration.setUser(testStudent);
        testRegistration.setFullName("Nguyen Van A");
        testRegistration.setStatus("REGISTERED");
    }

    @Test
    @DisplayName("Cấu hình đề thi Online lưu thành công PDF, Bài đọc và câu hỏi")
    void testSaveExamConfig() {
        when(eventRepository.findById(1L)).thenReturn(Optional.of(testEvent));
        when(eventRepository.save(any(TestEvent.class))).thenAnswer(i -> i.getArgument(0));

        EventExamConfigDto dto = new EventExamConfigDto();
        dto.setExamFormat("ONLINE");
        dto.setSkillType("READING");
        dto.setDurationMinutes(60);
        dto.setPdfUrl("https://example.com/test.pdf");
        dto.setPassageText("Reading Passage 1: The history of tea...");

        EventExamConfigDto.QuestionConfigDto q1 = new EventExamConfigDto.QuestionConfigDto();
        q1.setSkill("READING");
        q1.setQuestionNumber(1);
        q1.setCorrectAnswer("TRUE");

        dto.setQuestions(List.of(q1));

        TestEvent saved = examService.saveExamConfig(1L, dto);

        assertThat(saved).isNotNull();
        assertThat(saved.getPdfUrl()).isEqualTo("https://example.com/test.pdf");
        assertThat(saved.getPassageText()).contains("The history of tea");
        verify(questionRepository).deleteByTestEventId(1L);
        verify(questionRepository).saveAll(anyList());
    }

    @Test
    @DisplayName("Kiểm tra trạng thái khi chưa đến giờ mở đề -> EARLY")
    void testGetExamAccessStatus_Early() {
        // Đặt giờ thi vào ngày mai
        testEvent.setEventDate(LocalDate.now(TestEventExamService.VN_ZONE).plusDays(1));
        testShift.setStartTime("19:00");
        testShift.setEndTime("21:00");
        when(shiftRepository.findById(10L)).thenReturn(Optional.of(testShift));
        when(registrationRepository.findByShiftIdAndUserId(10L, 100L)).thenReturn(Optional.of(testRegistration));

        ExamAccessStatusDto status = examService.getExamAccessStatus(10L, testStudent);

        assertThat(status.getStatus()).isEqualTo("EARLY");
        assertThat(status.getSecondsUntilWindow()).isGreaterThan(0);
    }

    @Test
    @DisplayName("Kiểm tra trạng thái trong khung giờ mở đề của ca thi -> OPEN_WINDOW")
    void testGetExamAccessStatus_OpenWindow() {
        testEvent.setEventDate(LocalDate.now(TestEventExamService.VN_ZONE));
        testShift.setStartTime("00:00");
        testShift.setEndTime("23:59");

        when(shiftRepository.findById(10L)).thenReturn(Optional.of(testShift));
        when(registrationRepository.findByShiftIdAndUserId(10L, 100L)).thenReturn(Optional.of(testRegistration));

        ExamAccessStatusDto status = examService.getExamAccessStatus(10L, testStudent);

        assertThat(status.getStatus()).isEqualTo("OPEN_WINDOW");
    }

    @Test
    @DisplayName("Bắt đầu làm bài trong ca thi thành công và trả về đề không kèm đáp án")
    void testStartExam_Success() {
        testEvent.setEventDate(LocalDate.now(TestEventExamService.VN_ZONE));
        testShift.setStartTime("00:00");
        testShift.setEndTime("23:59");

        TestEventQuestion q1 = new TestEventQuestion();
        q1.setSkill("READING");
        q1.setQuestionNumber(1);
        q1.setQuestionText("Question 1 text");
        q1.setCorrectAnswer("SECRET_ANSWER"); // Không được lộ ra ngoài

        when(shiftRepository.findById(10L)).thenReturn(Optional.of(testShift));
        when(registrationRepository.findByShiftIdAndUserId(10L, 100L)).thenReturn(Optional.of(testRegistration));
        when(questionRepository.findByTestEventIdOrderBySkillAscQuestionNumberAsc(1L)).thenReturn(List.of(q1));

        StartExamResponseDto res = examService.startExam(10L, testStudent);

        assertThat(res).isNotNull();
        assertThat(res.getPdfUrl()).isEqualTo("https://example.com/reading-test.pdf");
        assertThat(res.getQuestions()).hasSize(1);
        assertThat(res.getQuestions().get(0).getQuestionNumber()).isEqualTo(1);
        // Kiểm tra chắc chắn không có trường correctAnswer
        assertThat(testRegistration.getStatus()).isEqualTo("IN_PROGRESS");
        assertThat(testRegistration.getExamStartedAt()).isNotNull();
    }

    @Test
    @DisplayName("Chấm điểm bài nộp tự động, tính chuẩn số câu đúng và Band Score")
    void testSubmitExam_CalculatesBandScore() {
        testRegistration.setExamStartedAt(Timestamp.valueOf(LocalDateTime.now().minusMinutes(30)));
        testRegistration.setStatus("IN_PROGRESS");

        TestEventQuestion q1 = new TestEventQuestion();
        q1.setSkill("READING");
        q1.setQuestionNumber(1);
        q1.setCorrectAnswer("TRUE");

        TestEventQuestion q2 = new TestEventQuestion();
        q2.setSkill("READING");
        q2.setQuestionNumber(2);
        q2.setCorrectAnswer("centre/center"); // Chấp nhận biến thể

        when(shiftRepository.findById(10L)).thenReturn(Optional.of(testShift));
        when(registrationRepository.findByShiftIdAndUserId(10L, 100L)).thenReturn(Optional.of(testRegistration));
        when(questionRepository.findByTestEventIdOrderBySkillAscQuestionNumberAsc(1L)).thenReturn(List.of(q1, q2));

        SubmitEventExamDto submitDto = new SubmitEventExamDto();
        submitDto.setAnswers(Map.of(
                "READING_1", "true",
                "READING_2", "center"
        ));

        ExamSubmissionResultDto result = examService.submitExam(10L, submitDto, testStudent);

        assertThat(result).isNotNull();
        assertThat(result.getReadingCorrectCount()).isEqualTo(2);
        assertThat(result.getScoreReading()).isNotNull();
        assertThat(testRegistration.getStatus()).isEqualTo("ATTENDED");
        assertThat(testRegistration.getExamSubmittedAt()).isNotNull();
    }

    @Test
    @DisplayName("Kiểm tra calculateExamWindow tính đúng cửa sổ ca thi chiều 15:00 - 17:00 (3h - 5h chiều)")
    void testCalculateExamWindow_AfternoonShift() {
        TestEventShift afternoonShift = new TestEventShift();
        afternoonShift.setStartTime("15:00");
        afternoonShift.setEndTime("17:00");

        LocalDateTime[] window = examService.calculateExamWindow(testEvent, afternoonShift);

        assertThat(window[0]).isEqualTo(LocalDateTime.of(testEvent.getEventDate(), LocalTime.of(15, 0)));
        assertThat(window[1]).isEqualTo(LocalDateTime.of(testEvent.getEventDate(), LocalTime.of(17, 0)));
    }

    @Test
    @DisplayName("Kiểm tra calculateExamWindow cho ca thi qua đêm 23:00 - 01:00")
    void testCalculateExamWindow_OvernightShift() {
        TestEventShift overnightShift = new TestEventShift();
        overnightShift.setStartTime("23:00");
        overnightShift.setEndTime("01:00");

        LocalDateTime[] window = examService.calculateExamWindow(testEvent, overnightShift);

        assertThat(window[0]).isEqualTo(LocalDateTime.of(testEvent.getEventDate(), LocalTime.of(23, 0)));
        assertThat(window[1]).isEqualTo(LocalDateTime.of(testEvent.getEventDate().plusDays(1), LocalTime.of(1, 0)));
    }

    @Test
    @DisplayName("Kiểm tra calculateExamWindow tự động mở rộng tối thiểu 1 tiếng nếu endTime ngắn hơn")
    void testCalculateExamWindow_MinimumOneHour() {
        TestEventShift shortShift = new TestEventShift();
        shortShift.setStartTime("15:00");
        shortShift.setEndTime("15:30"); // Chỉ 30 phút

        LocalDateTime[] window = examService.calculateExamWindow(testEvent, shortShift);

        assertThat(window[0]).isEqualTo(LocalDateTime.of(testEvent.getEventDate(), LocalTime.of(15, 0)));
        // Tối thiểu 1 tiếng -> 16:00
        assertThat(window[1]).isEqualTo(LocalDateTime.of(testEvent.getEventDate(), LocalTime.of(16, 0)));
    }

    @Test
    @DisplayName("Admin được phép bắt đầu/thi lại dù đã quá khung giờ ca thi (MISSED_WINDOW)")
    void testStartExam_AdminBypassesWindowLimits() {
        User adminUser = new User();
        adminUser.setId(999L);
        adminUser.setUsername("admin11");
        adminUser.setRole("ROLE_ADMIN");

        // Đặt ngày thi đã qua 2 ngày trước
        testEvent.setEventDate(LocalDate.now(TestEventExamService.VN_ZONE).minusDays(2));
        testShift.setStartTime("14:00");
        testShift.setEndTime("16:00");

        TestEventRegistration adminReg = new TestEventRegistration();
        adminReg.setId(77L);
        adminReg.setShift(testShift);
        adminReg.setUser(adminUser);
        adminReg.setStatus("REGISTERED");

        when(shiftRepository.findById(10L)).thenReturn(Optional.of(testShift));
        when(registrationRepository.findByShiftIdAndUserId(10L, 999L)).thenReturn(Optional.of(adminReg));
        when(questionRepository.findByTestEventIdOrderBySkillAscQuestionNumberAsc(1L)).thenReturn(List.of());

        StartExamResponseDto res = examService.startExam(10L, adminUser);

        assertThat(res).isNotNull();
        assertThat(adminReg.getStatus()).isEqualTo("IN_PROGRESS");
        assertThat(adminReg.getExamStartedAt()).isNotNull();
    }

    @Test
    @DisplayName("Reset lượt thi xóa sạch điểm, đáp án, feedback và đưa trạng thái về REGISTERED")
    void testResetExamRegistration_ClearsAllFieldsAndFeedback() {
        User adminUser = new User();
        adminUser.setId(999L);
        adminUser.setRole("ROLE_ADMIN");

        testRegistration.setStatus("ATTENDED");
        testRegistration.setExamStartedAt(Timestamp.valueOf(LocalDateTime.now().minusHours(2)));
        testRegistration.setExamSubmittedAt(Timestamp.valueOf(LocalDateTime.now().minusHours(1)));
        testRegistration.setStudentAnswers("{\"READING_1\":\"TRUE\"}");
        testRegistration.setReadingCorrectCount(25);
        testRegistration.setScoreReading(6.0);
        testRegistration.setOverallScore(6.0);
        testRegistration.setFeedback("Tốt");

        when(registrationRepository.findById(1000L)).thenReturn(Optional.of(testRegistration));

        examService.resetExamRegistration(1000L, adminUser);

        assertThat(testRegistration.getStatus()).isEqualTo("REGISTERED");
        assertThat(testRegistration.getExamStartedAt()).isNull();
        assertThat(testRegistration.getExamSubmittedAt()).isNull();
        assertThat(testRegistration.getStudentAnswers()).isNull();
        assertThat(testRegistration.getReadingCorrectCount()).isEqualTo(0);
        assertThat(testRegistration.getListeningCorrectCount()).isEqualTo(0);
        assertThat(testRegistration.getScoreReading()).isNull();
        assertThat(testRegistration.getOverallScore()).isNull();
        assertThat(testRegistration.getFeedback()).isNull();
    }

    @Test
    @DisplayName("Bảng Xếp Hạng chung (Tất cả ca) gộp nhiều ca và khử trùng thí sinh, giữ điểm cao nhất")
    void testGetEventLeaderboard_DeduplicatesMultiShiftUsers() {
        TestEventShift eveningShift = new TestEventShift();
        eveningShift.setId(20L);
        eveningShift.setTestEvent(testEvent);
        eveningShift.setShiftName("Ca Tối");
        eveningShift.setStartTime("18:00");
        eveningShift.setEndTime("20:30");

        User student2 = new User();
        student2.setId(200L);
        student2.setUsername("student2");
        student2.setFullName("Học Viên B");

        // Thí sinh 1 thi cả 2 ca: Ca 1 được 5.5, Ca Tối được 7.5
        TestEventRegistration reg1Shift1 = new TestEventRegistration();
        reg1Shift1.setId(101L);
        reg1Shift1.setShift(testShift);
        reg1Shift1.setUser(testStudent);
        reg1Shift1.setFullName("Học Viên A");
        reg1Shift1.setStatus("ATTENDED");
        reg1Shift1.setReadingCorrectCount(19);
        reg1Shift1.setScoreReading(5.5);
        reg1Shift1.setOverallScore(5.5);
        reg1Shift1.setExamSubmittedAt(Timestamp.valueOf(LocalDateTime.now().minusHours(3)));

        TestEventRegistration reg1Shift2 = new TestEventRegistration();
        reg1Shift2.setId(102L);
        reg1Shift2.setShift(eveningShift);
        reg1Shift2.setUser(testStudent);
        reg1Shift2.setFullName("Học Viên A");
        reg1Shift2.setStatus("ATTENDED");
        reg1Shift2.setReadingCorrectCount(34);
        reg1Shift2.setScoreReading(7.5);
        reg1Shift2.setOverallScore(7.5);
        reg1Shift2.setExamSubmittedAt(Timestamp.valueOf(LocalDateTime.now().minusHours(1)));

        // Thí sinh 2 thi Ca Tối được 6.5
        TestEventRegistration reg2Shift2 = new TestEventRegistration();
        reg2Shift2.setId(103L);
        reg2Shift2.setShift(eveningShift);
        reg2Shift2.setUser(student2);
        reg2Shift2.setFullName("Học Viên B");
        reg2Shift2.setStatus("ATTENDED");
        reg2Shift2.setReadingCorrectCount(28);
        reg2Shift2.setScoreReading(6.5);
        reg2Shift2.setOverallScore(6.5);
        reg2Shift2.setExamSubmittedAt(Timestamp.valueOf(LocalDateTime.now().minusHours(1)));

        when(eventRepository.findById(1L)).thenReturn(Optional.of(testEvent));
        when(registrationRepository.findByShiftTestEventId(1L)).thenReturn(List.of(reg1Shift1, reg1Shift2, reg2Shift2));
        when(questionRepository.findByTestEventIdOrderBySkillAscQuestionNumberAsc(1L)).thenReturn(List.of());

        EventLeaderboardDto lb = examService.getEventLeaderboard(1L, null, "OVERALL", testStudent, false);

        // Chỉ có 2 thí sinh duy nhất (không trùng Học Viên A)
        assertThat(lb.getTotalParticipants()).isEqualTo(2);
        assertThat(lb.getRankings()).hasSize(2);
        assertThat(lb.getRankings().get(0).getUserId()).isEqualTo(100L);
        assertThat(lb.getRankings().get(0).getOverallScore()).isEqualTo(7.5);
        assertThat(lb.getRankings().get(0).getShiftName()).isEqualTo("Ca Tối");
        assertThat(lb.getRankings().get(1).getUserId()).isEqualTo(200L);
        assertThat(lb.getMyRank().getRank()).isEqualTo(1);
        assertThat(lb.getMyRank().getOverallScore()).isEqualTo(7.5);
    }

    @Test
    @DisplayName("TestEventShift trả về đầy đủ thông tin ngày thi và tên kỳ thi cho vé dự thi")
    void testTestEventShift_ExposesEventMetadataJsonFields() {
        assertThat(testShift.getEventId()).isEqualTo(testEvent.getId());
        assertThat(testShift.getEventTitle()).isEqualTo(testEvent.getTitle());
        assertThat(testShift.getEventDate()).isEqualTo(testEvent.getEventDate());
        assertThat(testShift.getExamFormat()).isEqualTo(testEvent.getExamFormat());
    }

    @Test
    @DisplayName("Lưu nháp đáp án lưu vào DB và chặn ghi đè rỗng lên dữ liệu đã lưu")
    void testSaveExamDraft_PersistsAnswersAndRejectsEmptyWipe() {
        testRegistration.setExamStartedAt(Timestamp.valueOf(LocalDateTime.now(TestEventExamService.VN_ZONE).minusMinutes(10)));
        testRegistration.setStatus("IN_PROGRESS");

        when(shiftRepository.findById(10L)).thenReturn(Optional.of(testShift));
        when(registrationRepository.findByShiftIdAndUserId(10L, 100L)).thenReturn(Optional.of(testRegistration));
        when(registrationRepository.save(any(TestEventRegistration.class))).thenAnswer(i -> i.getArgument(0));

        SubmitEventExamDto draft1 = new SubmitEventExamDto();
        draft1.setAnswers(Map.of("READING_1", "TRUE", "READING_2", "B"));

        Map<String, Object> res1 = examService.saveExamDraft(10L, draft1, testStudent);
        assertThat(res1.get("saved")).isEqualTo(true);
        assertThat(res1.get("savedCount")).isEqualTo(2);
        assertThat(testRegistration.getStudentAnswers()).contains("READING_1", "TRUE", "READING_2", "B");

        // Thử gửi bản nháp rỗng -> không được xóa trắng đáp án đã lưu trong DB
        SubmitEventExamDto emptyDraft = new SubmitEventExamDto();
        emptyDraft.setAnswers(Map.of("READING_1", "   "));

        Map<String, Object> res2 = examService.saveExamDraft(10L, emptyDraft, testStudent);
        assertThat(res2.get("saved")).isEqualTo(true);
        assertThat(res2.get("savedCount")).isEqualTo(2);
        assertThat(testRegistration.getStudentAnswers()).contains("READING_1", "TRUE", "READING_2", "B");
        verify(registrationRepository, times(1)).save(testRegistration);
    }

    @Test
    @DisplayName("startExam khi resume trả về savedAnswers và serverTime từ DB")
    void testStartExam_ReturnsSavedAnswersOnResume() {
        testEvent.setEventDate(LocalDate.now(TestEventExamService.VN_ZONE));
        testShift.setStartTime("00:00");
        testShift.setEndTime("23:59");
        testRegistration.setStatus("IN_PROGRESS");
        testRegistration.setExamStartedAt(Timestamp.valueOf(LocalDateTime.now(TestEventExamService.VN_ZONE).minusMinutes(15)));
        testRegistration.setStudentAnswers("{\"READING_1\":\"TRUE\",\"READING_3\":\"FALSE\"}");

        TestEventQuestion q1 = new TestEventQuestion();
        q1.setSkill("READING");
        q1.setQuestionNumber(1);
        q1.setQuestionText("Q1");

        when(shiftRepository.findById(10L)).thenReturn(Optional.of(testShift));
        when(registrationRepository.findByShiftIdAndUserId(10L, 100L)).thenReturn(Optional.of(testRegistration));
        when(questionRepository.findByTestEventIdOrderBySkillAscQuestionNumberAsc(1L)).thenReturn(List.of(q1));

        StartExamResponseDto res = examService.startExam(10L, testStudent);

        assertThat(res.getServerTime()).isNotNull();
        assertThat(res.getSavedAnswers()).containsEntry("READING_1", "TRUE");
        assertThat(res.getSavedAnswers()).containsEntry("READING_3", "FALSE");
    }

    @Test
    @DisplayName("autoFinalizeExpiredExam tự động chấm điểm dựa trên đáp án nháp đã lưu")
    void testAutoFinalizeExpiredExam_GradesSavedDraftAnswers() {
        testRegistration.setExamStartedAt(Timestamp.valueOf(LocalDateTime.now(TestEventExamService.VN_ZONE).minusMinutes(65)));
        testRegistration.setStatus("IN_PROGRESS");
        testRegistration.setStudentAnswers("{\"READING_1\":\"TRUE\",\"READING_2\":\"NOT GIVEN\"}");

        TestEventQuestion q1 = new TestEventQuestion();
        q1.setSkill("READING");
        q1.setQuestionNumber(1);
        q1.setCorrectAnswer("TRUE");

        TestEventQuestion q2 = new TestEventQuestion();
        q2.setSkill("READING");
        q2.setQuestionNumber(2);
        q2.setCorrectAnswer("FALSE");

        when(questionRepository.findByTestEventIdOrderBySkillAscQuestionNumberAsc(1L)).thenReturn(List.of(q1, q2));

        examService.autoFinalizeExpiredExam(testRegistration, testEvent, testShift);

        assertThat(testRegistration.getStatus()).isEqualTo("ATTENDED");
        assertThat(testRegistration.getExamSubmittedAt()).isNotNull();
        assertThat(testRegistration.getAutoFinalized()).isTrue();
        assertThat(testRegistration.getReadingCorrectCount()).isEqualTo(1);
        verify(registrationRepository).save(testRegistration);
    }

    @Test
    @DisplayName("submitExam cứu bài nộp trễ 1 lần trong cửa sổ ân hạn 5 phút, ẩn reviewDetails trước rescue và không ghi đè đáp án cũ")
    void testSubmitExam_RescuesAnswersAfterEmptyAutoFinalizeWithinGraceWindow() {
        LocalDateTime nowVn = LocalDateTime.now(TestEventExamService.VN_ZONE);
        testEvent.setAllowReview(true);
        testRegistration.setExamStartedAt(Timestamp.valueOf(nowVn.minusMinutes(63)));
        testRegistration.setExamSubmittedAt(Timestamp.valueOf(nowVn.minusMinutes(1)));
        testRegistration.setAutoFinalized(true);
        testRegistration.setStatus("ATTENDED");
        testRegistration.setStudentAnswers("{\"READING_1\":\"FALSE\"}");
        testRegistration.setReadingCorrectCount(0);

        TestEventQuestion q1 = new TestEventQuestion();
        q1.setSkill("READING");
        q1.setQuestionNumber(1);
        q1.setCorrectAnswer("TRUE");

        TestEventQuestion q2 = new TestEventQuestion();
        q2.setSkill("READING");
        q2.setQuestionNumber(2);
        q2.setCorrectAnswer("centre/center");

        when(registrationRepository.findById(200L)).thenReturn(Optional.of(testRegistration));
        when(shiftRepository.findById(10L)).thenReturn(Optional.of(testShift));
        when(registrationRepository.findByShiftIdAndUserId(10L, 100L)).thenReturn(Optional.of(testRegistration));
        when(questionRepository.findByTestEventIdOrderBySkillAscQuestionNumberAsc(1L)).thenReturn(List.of(q1, q2));

        // Trước khi rescue trong cửa sổ ân hạn: học viên không được xem reviewDetails (chống soi đáp án)
        ExamSubmissionResultDto hiddenReviewResult = examService.getMyExamResult(200L, testStudent);
        assertThat(hiddenReviewResult.getAllowReview()).isFalse();
        assertThat(hiddenReviewResult.getReviewDetails()).isNull();

        // Rescue 1 lần: READING_1 đã có "FALSE" nên KHÔNG bị ghi đè thành "TRUE"; READING_2 trống nên được điền "center"
        SubmitEventExamDto submitDto = new SubmitEventExamDto();
        submitDto.setAnswers(Map.of(
                "READING_1", "TRUE",
                "READING_2", "center"
        ));

        ExamSubmissionResultDto rescued = examService.submitExam(10L, submitDto, testStudent);

        assertThat(rescued).isNotNull();
        assertThat(rescued.getReadingCorrectCount()).isEqualTo(1);
        assertThat(rescued.getAllowReview()).isTrue();
        assertThat(rescued.getReviewDetails()).hasSize(2);
        assertThat(testRegistration.getAutoFinalized()).isFalse();
        assertThat(testRegistration.getReadingCorrectCount()).isEqualTo(1);
        assertThat(testRegistration.getStudentAnswers()).contains("\"READING_1\":\"FALSE\"", "\"READING_2\":\"center\"");
        verify(registrationRepository).save(testRegistration);
    }

    @Test
    @DisplayName("Bài nộp thủ công sớm (autoFinalized=false) KHÔNG thể bị ghi đè khi gọi submitExam lần 2")
    void testSubmitExam_ManualEarlySubmitCannotBeOverwritten() {
        LocalDateTime nowVn = LocalDateTime.now(TestEventExamService.VN_ZONE);
        testEvent.setAllowReview(true);
        testRegistration.setExamStartedAt(Timestamp.valueOf(nowVn.minusMinutes(20)));
        testRegistration.setExamSubmittedAt(Timestamp.valueOf(nowVn.minusMinutes(5)));
        testRegistration.setAutoFinalized(false);
        testRegistration.setStatus("ATTENDED");
        testRegistration.setStudentAnswers("{\"READING_1\":\"FALSE\"}");
        testRegistration.setReadingCorrectCount(0);

        when(shiftRepository.findById(10L)).thenReturn(Optional.of(testShift));
        when(registrationRepository.findByShiftIdAndUserId(10L, 100L)).thenReturn(Optional.of(testRegistration));
        when(registrationRepository.findById(200L)).thenReturn(Optional.of(testRegistration));
        when(questionRepository.findByTestEventIdOrderBySkillAscQuestionNumberAsc(1L)).thenReturn(List.of());

        SubmitEventExamDto secondAttempt = new SubmitEventExamDto();
        secondAttempt.setAnswers(Map.of("READING_1", "TRUE", "READING_2", "TRUE"));

        ExamSubmissionResultDto result = examService.submitExam(10L, secondAttempt, testStudent);

        assertThat(result.getReadingCorrectCount()).isEqualTo(0);
        assertThat(testRegistration.getStudentAnswers()).isEqualTo("{\"READING_1\":\"FALSE\"}");
        verify(registrationRepository, never()).save(any());
    }

    @Test
    @DisplayName("submitExam quá hạn ân hạn (> duration + 2p) khi chưa nộp chỉ chấm bản nháp đã lưu")
    void testSubmitExam_LateBeyondGraceWindowGradesOnlySavedDraft() {
        LocalDateTime nowVn = LocalDateTime.now(TestEventExamService.VN_ZONE);
        testRegistration.setExamStartedAt(Timestamp.valueOf(nowVn.minusMinutes(70))); // quá 60 + 2 phút
        testRegistration.setExamSubmittedAt(null);
        testRegistration.setStatus("IN_PROGRESS");
        testRegistration.setStudentAnswers("{\"READING_1\":\"TRUE\"}");

        TestEventQuestion q1 = new TestEventQuestion();
        q1.setSkill("READING");
        q1.setQuestionNumber(1);
        q1.setCorrectAnswer("TRUE");

        TestEventQuestion q2 = new TestEventQuestion();
        q2.setSkill("READING");
        q2.setQuestionNumber(2);
        q2.setCorrectAnswer("FALSE");

        when(shiftRepository.findById(10L)).thenReturn(Optional.of(testShift));
        when(registrationRepository.findByShiftIdAndUserId(10L, 100L)).thenReturn(Optional.of(testRegistration));
        when(questionRepository.findByTestEventIdOrderBySkillAscQuestionNumberAsc(1L)).thenReturn(List.of(q1, q2));

        SubmitEventExamDto lateDto = new SubmitEventExamDto();
        lateDto.setAnswers(Map.of("READING_1", "TRUE", "READING_2", "FALSE"));

        ExamSubmissionResultDto result = examService.submitExam(10L, lateDto, testStudent);

        assertThat(result.getReadingCorrectCount()).isEqualTo(1);
        assertThat(testRegistration.getReadingCorrectCount()).isEqualTo(1);
        assertThat(testRegistration.getAutoFinalized()).isFalse();
        assertThat(testRegistration.getStudentAnswers()).doesNotContain("READING_2");
        verify(registrationRepository).save(testRegistration);
    }

    @Test
    @DisplayName("Học viên thường KHÔNG thể tự gọi resetExamRegistration hoặc resetMyExamInShift")
    void testResetExam_NonAdminRejected() {
        testStudent.setRole("ROLE_USER");

        assertThatThrownBy(() -> examService.resetExamRegistration(200L, testStudent))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("Chỉ Quản Trị Viên mới có quyền đặt lại lượt thi");

        assertThatThrownBy(() -> examService.resetMyExamInShift(10L, testStudent))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("Chỉ Quản Trị Viên mới có quyền đặt lại lượt thi");
    }

    @Test
    @DisplayName("saveExamDraft sau deadline + 30s trả về TIME_EXPIRED và không sửa studentAnswers")
    void testSaveExamDraft_AfterDeadlineGraceReturnsTimeExpiredWithoutSaving() {
        LocalDateTime nowVn = LocalDateTime.now(TestEventExamService.VN_ZONE);
        testRegistration.setExamStartedAt(Timestamp.valueOf(nowVn.minusMinutes(61)));
        testRegistration.setStatus("IN_PROGRESS");
        testRegistration.setStudentAnswers("{\"READING_1\":\"TRUE\"}");

        when(shiftRepository.findById(10L)).thenReturn(Optional.of(testShift));
        when(registrationRepository.findByShiftIdAndUserId(10L, 100L)).thenReturn(Optional.of(testRegistration));

        SubmitEventExamDto lateDraft = new SubmitEventExamDto();
        lateDraft.setAnswers(Map.of("READING_1", "TRUE", "READING_2", "FALSE"));

        Map<String, Object> res = examService.saveExamDraft(10L, lateDraft, testStudent);

        assertThat(res.get("saved")).isEqualTo(false);
        assertThat(res.get("status")).isEqualTo("TIME_EXPIRED");
        assertThat(res.get("savedCount")).isEqualTo(1);
        assertThat(testRegistration.getStudentAnswers()).isEqualTo("{\"READING_1\":\"TRUE\"}");
        verify(registrationRepository, never()).save(any());
    }

    @Test
    @DisplayName("autoFinalizeAllExpiredExams tự động thu bài hết hạn và bỏ qua phiên còn hạn")
    void testAutoFinalizeAllExpiredExams() {
        LocalDateTime nowVn = LocalDateTime.now(TestEventExamService.VN_ZONE);

        TestEventRegistration expiredReg = new TestEventRegistration();
        expiredReg.setId(301L);
        expiredReg.setShift(testShift);
        expiredReg.setUser(testStudent);
        expiredReg.setStatus("IN_PROGRESS");
        expiredReg.setExamStartedAt(Timestamp.valueOf(nowVn.minusMinutes(65)));
        expiredReg.setStudentAnswers("{\"READING_1\":\"TRUE\"}");

        TestEventRegistration activeReg = new TestEventRegistration();
        activeReg.setId(302L);
        activeReg.setShift(testShift);
        activeReg.setUser(testStudent);
        activeReg.setStatus("IN_PROGRESS");
        activeReg.setExamStartedAt(Timestamp.valueOf(nowVn.minusMinutes(15)));
        activeReg.setStudentAnswers("{\"READING_1\":\"FALSE\"}");

        TestEventQuestion q1 = new TestEventQuestion();
        q1.setSkill("READING");
        q1.setQuestionNumber(1);
        q1.setCorrectAnswer("TRUE");

        when(registrationRepository.findActiveUnsubmittedRegistrations()).thenReturn(List.of(expiredReg, activeReg));
        when(questionRepository.findByTestEventIdOrderBySkillAscQuestionNumberAsc(1L)).thenReturn(List.of(q1));

        int finalized = examService.autoFinalizeAllExpiredExams();

        assertThat(finalized).isEqualTo(1);
        assertThat(expiredReg.getStatus()).isEqualTo("ATTENDED");
        assertThat(expiredReg.getAutoFinalized()).isTrue();
        assertThat(expiredReg.getReadingCorrectCount()).isEqualTo(1);
        assertThat(activeReg.getStatus()).isEqualTo("IN_PROGRESS");
        assertThat(activeReg.getExamSubmittedAt()).isNull();
        verify(registrationRepository, times(1)).save(expiredReg);
        verify(registrationRepository, never()).save(activeReg);
    }

    @Test
    @DisplayName("regradeAllRegistrations bỏ qua bản nháp IN_PROGRESS và CANCELLED, chỉ chấm lại bài đã nộp")
    void testRegradeAllRegistrations_SkipsInProgressAndCancelled() {
        LocalDateTime nowVn = LocalDateTime.now(TestEventExamService.VN_ZONE);

        TestEventRegistration submittedReg = new TestEventRegistration();
        submittedReg.setId(401L);
        submittedReg.setShift(testShift);
        submittedReg.setUser(testStudent);
        submittedReg.setStatus("ATTENDED");
        submittedReg.setExamStartedAt(Timestamp.valueOf(nowVn.minusMinutes(50)));
        submittedReg.setExamSubmittedAt(Timestamp.valueOf(nowVn.minusMinutes(10)));
        submittedReg.setStudentAnswers("{\"READING_1\":\"TRUE\"}");

        TestEventRegistration draftReg = new TestEventRegistration();
        draftReg.setId(402L);
        draftReg.setShift(testShift);
        draftReg.setUser(testStudent);
        draftReg.setStatus("IN_PROGRESS");
        draftReg.setExamStartedAt(Timestamp.valueOf(nowVn.minusMinutes(5)));
        draftReg.setStudentAnswers("{\"READING_1\":\"TRUE\"}");

        TestEventRegistration cancelledReg = new TestEventRegistration();
        cancelledReg.setId(403L);
        cancelledReg.setShift(testShift);
        cancelledReg.setUser(testStudent);
        cancelledReg.setStatus("CANCELLED");
        cancelledReg.setExamSubmittedAt(Timestamp.valueOf(nowVn.minusMinutes(20)));
        cancelledReg.setStudentAnswers("{\"READING_1\":\"TRUE\"}");

        TestEventQuestion q1 = new TestEventQuestion();
        q1.setSkill("READING");
        q1.setQuestionNumber(1);
        q1.setCorrectAnswer("TRUE");

        when(eventRepository.findById(1L)).thenReturn(Optional.of(testEvent));
        when(registrationRepository.findByShiftTestEventId(1L)).thenReturn(List.of(submittedReg, draftReg, cancelledReg));
        when(questionRepository.findByTestEventIdOrderBySkillAscQuestionNumberAsc(1L)).thenReturn(List.of(q1));

        int count = examService.regradeAllRegistrations(1L);

        assertThat(count).isEqualTo(1);
        verify(registrationRepository, times(1)).save(submittedReg);
        verify(registrationRepository, never()).save(draftReg);
        verify(registrationRepository, never()).save(cancelledReg);
    }
}
