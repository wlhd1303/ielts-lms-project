package com.ielts.lms.booking;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.ielts.lms.booking.dto.ExamSubmissionResultDto;
import com.ielts.lms.booking.entity.TestEvent;
import com.ielts.lms.booking.entity.TestEventQuestion;
import com.ielts.lms.booking.entity.TestEventRegistration;
import com.ielts.lms.booking.entity.TestEventShift;
import com.ielts.lms.booking.repository.TestEventQuestionRepository;
import com.ielts.lms.booking.repository.TestEventRegistrationRepository;
import com.ielts.lms.booking.service.AudioProxyService;
import com.ielts.lms.booking.service.ExamPdfExportService;
import com.ielts.lms.booking.service.PdfProxyService;
import com.ielts.lms.booking.service.TestEventExamService;
import com.ielts.lms.entity.User;
import com.lowagie.text.pdf.BaseFont;
import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ExamPdfExportServiceTest {

    @Mock
    private TestEventExamService examService;

    @Mock
    private TestEventRegistrationRepository registrationRepository;

    @Mock
    private TestEventQuestionRepository questionRepository;

    @Mock
    private AudioProxyService audioProxyService;

    private PdfProxyService pdfProxyService;
    private ObjectMapper objectMapper;
    private ExamPdfExportService pdfExportService;

    private User student;
    private User admin;

    @BeforeEach
    void setUp() {
        pdfProxyService = new PdfProxyService(new AudioProxyService());
        objectMapper = new ObjectMapper();
        pdfExportService = new ExamPdfExportService(
                examService,
                registrationRepository,
                questionRepository,
                pdfProxyService,
                audioProxyService,
                objectMapper
        );

        student = new User();
        student.setId(101L);
        student.setUsername("student1");
        student.setFullName("Nguyễn Văn Thí Sinh");
        student.setRole("ROLE_USER");

        admin = new User();
        admin.setId(1L);
        admin.setUsername("admin");
        admin.setFullName("Quản Trị Viên");
        admin.setRole("ROLE_ADMIN");
    }

    @Test
    @DisplayName("1. Kiểm tra nạp font LiberationSans hỗ trợ đầy đủ dấu tiếng Việt")
    void testVietnameseFontGlyphsSupported() {
        BaseFont bfRegular = pdfExportService.loadClasspathFont("liberation/LiberationSans-Regular.ttf");
        BaseFont bfBold = pdfExportService.loadClasspathFont("liberation/LiberationSans-Bold.ttf");

        char[] vietnameseChars = {'đ', 'Đ', 'ế', 'ệ', 'ợ', 'ử', 'ă', 'ơ', 'ư'};
        for (char c : vietnameseChars) {
            assertThat(bfRegular.charExists(c))
                    .as("Regular font must support '%s'", c)
                    .isTrue();
            assertThat(bfBold.charExists(c))
                    .as("Bold font must support '%s'", c)
                    .isTrue();
        }
    }

    @Test
    @DisplayName("2. Xuất PDF Phiếu Đáp Án cho bài Reading & Listening hợp lệ")
    void testGenerateAnswerSheetPdfReadingAndListening() throws Exception {
        List<ExamSubmissionResultDto.QuestionReviewDetailDto> readingDetails = new ArrayList<>();
        for (int i = 1; i <= 40; i++) {
            String studentAns = (i % 5 == 0) ? "" : (i % 2 == 0 ? "TRUE" : "WRONG");
            readingDetails.add(ExamSubmissionResultDto.QuestionReviewDetailDto.builder()
                    .skill("READING")
                    .questionNumber(i)
                    .studentAnswer(studentAns)
                    .correctAnswer("TRUE")
                    .isCorrect(i % 2 == 0 && i % 5 != 0)
                    .build());
        }

        ExamSubmissionResultDto readingResult = ExamSubmissionResultDto.builder()
                .registrationId(55L)
                .eventId(10L)
                .shiftId(20L)
                .studentName("Nguyễn Văn Thí Sinh")
                .eventTitle("Thi Thử IELTS Đợt Tháng 12")
                .shiftName("Ca Sáng (08:00 - 10:00)")
                .skillType("READING")
                .readingCorrectCount(16)
                .scoreReading(5.0)
                .overallScore(5.0)
                .submittedAt(LocalDateTime.of(2026, 12, 12, 9, 30))
                .feedback("Cần chú ý dạng bài True/False/Not Given ở Passage 2.")
                .allowReview(true)
                .reviewDetails(readingDetails)
                .build();

        TestEventRegistration reg55 = new TestEventRegistration();
        reg55.setId(55L);
        reg55.setUser(student);
        reg55.setStatus("ATTENDED");
        reg55.setExamSubmittedAt(Timestamp.valueOf(LocalDateTime.now()));
        when(registrationRepository.findById(55L)).thenReturn(Optional.of(reg55));
        when(examService.getMyExamResult(55L, student)).thenReturn(readingResult);

        byte[] readingPdf = pdfExportService.generateAnswerSheetPdf(55L, student);
        assertThat(readingPdf).isNotEmpty();
        assertThat(new String(readingPdf, 0, 5, StandardCharsets.US_ASCII)).isEqualTo("%PDF-");

        PdfReader reader = new PdfReader(readingPdf);
        String extracted = new PdfTextExtractor(reader).getTextFromPage(1);
        reader.close();
        assertThat(extracted).contains("IELTS TEST REPORT & ANSWER SHEET");
        assertThat(extracted).contains("Nguyễn Văn Thí Sinh");
        assertThat(extracted).contains("READING BAND");

        // Listening check
        List<ExamSubmissionResultDto.QuestionReviewDetailDto> listeningDetails = new ArrayList<>();
        for (int i = 1; i <= 40; i++) {
            listeningDetails.add(ExamSubmissionResultDto.QuestionReviewDetailDto.builder()
                    .skill("LISTENING")
                    .questionNumber(i)
                    .studentAnswer("library")
                    .correctAnswer("library")
                    .isCorrect(true)
                    .build());
        }
        ExamSubmissionResultDto listeningResult = ExamSubmissionResultDto.builder()
                .registrationId(56L)
                .eventId(11L)
                .shiftId(21L)
                .studentName("Trần Thị B")
                .eventTitle("IELTS Listening Mock Test")
                .shiftName("Ca Tối")
                .skillType("LISTENING")
                .listeningCorrectCount(40)
                .scoreListening(9.0)
                .overallScore(9.0)
                .allowReview(true)
                .reviewDetails(listeningDetails)
                .build();

        TestEventRegistration reg56 = new TestEventRegistration();
        reg56.setId(56L);
        reg56.setUser(student);
        reg56.setStatus("ATTENDED");
        reg56.setExamSubmittedAt(Timestamp.valueOf(LocalDateTime.now()));
        when(registrationRepository.findById(56L)).thenReturn(Optional.of(reg56));
        when(examService.getMyExamResult(56L, student)).thenReturn(listeningResult);
        byte[] listeningPdf = pdfExportService.generateAnswerSheetPdf(56L, student);
        assertThat(listeningPdf).isNotEmpty();
        assertThat(new String(listeningPdf, 0, 5, StandardCharsets.US_ASCII)).isEqualTo("%PDF-");
    }

    @Test
    @DisplayName("3. Từ chối xuất PDF Phiếu Đáp Án khi reviewDetails bị ẩn hoặc rỗng")
    void testGenerateAnswerSheetPdfThrowsWhenDisallowed() {
        ExamSubmissionResultDto blocked = ExamSubmissionResultDto.builder()
                .registrationId(77L)
                .allowReview(false)
                .reviewDetails(null)
                .build();

        TestEventRegistration reg77 = new TestEventRegistration();
        reg77.setId(77L);
        reg77.setUser(student);
        reg77.setStatus("ATTENDED");
        reg77.setExamSubmittedAt(Timestamp.valueOf(LocalDateTime.now()));
        when(registrationRepository.findById(77L)).thenReturn(Optional.of(reg77));
        when(examService.getMyExamResult(77L, student)).thenReturn(blocked);

        assertThatThrownBy(() -> pdfExportService.generateAnswerSheetPdf(77L, student))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("chưa cho phép tải phiếu đáp án");
    }

    @Test
    @DisplayName("3b. Chặn học viên chưa nộp bài tải PDF Phiếu Đáp Án dù allowReview = true")
    void testGenerateAnswerSheetPdfRejectsUnsubmittedStudentEvenWhenAllowReviewTrue() {
        TestEventRegistration unsubmitted = new TestEventRegistration();
        unsubmitted.setId(78L);
        unsubmitted.setUser(student);
        unsubmitted.setStatus("IN_PROGRESS");
        unsubmitted.setExamSubmittedAt(null);

        when(registrationRepository.findById(78L)).thenReturn(Optional.of(unsubmitted));

        assertThatThrownBy(() -> pdfExportService.generateAnswerSheetPdf(78L, student))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("chưa nộp bài thi");
    }

    @Test
    @DisplayName("4. Xuất PDF Đề Thi sinh động cho Listening 40 câu khi pdfUrl rỗng và KHÔNG lộ đáp án chuẩn")
    void testExportExamPaperPdfGeneratedWithoutLeakingAnswers() throws Exception {
        TestEvent event = new TestEvent();
        event.setId(9L);
        event.setTitle("Đề Thi Thử Listening Tháng 12");
        event.setSkillType("LISTENING");
        event.setDurationMinutes(35);
        event.setAllowReview(true);
        event.setPdfUrl("");
        event.setPassageText("{\"passages\":[{\"id\":1,\"title\":\"Part 1\",\"instruction\":\"Questions 1-10\",\"content\":\"Context for Part 1\"}]}");

        TestEventShift shift = new TestEventShift();
        shift.setId(30L);
        shift.setShiftName("Ca 1");
        shift.setTestEvent(event);

        TestEventRegistration reg = new TestEventRegistration();
        reg.setId(88L);
        reg.setUser(student);
        reg.setFullName("Nguyễn Văn Thí Sinh");
        reg.setStatus("ATTENDED");
        reg.setExamSubmittedAt(Timestamp.valueOf(LocalDateTime.now()));
        reg.setShift(shift);

        List<TestEventQuestion> questions = new ArrayList<>();
        for (int i = 1; i <= 40; i++) {
            TestEventQuestion q = new TestEventQuestion();
            q.setTestEvent(event);
            q.setSkill("LISTENING");
            q.setQuestionNumber(i);
            if (i <= 10) {
                q.setQuestionText("{\"prompt\":\"Write the hotel name [" + i + "]\",\"type\":\"FILL_IN_BLANK\"}");
            } else if (i <= 20) {
                q.setQuestionText("{\"prompt\":\"Choose the best option\",\"type\":\"MULTIPLE_CHOICE\",\"options\":{\"A\":\"City Hall\",\"B\":\"Museum\",\"C\":\"Park\",\"D\":\"Station\"}}");
            } else {
                q.setQuestionText("Plain question " + i);
            }
            q.setCorrectAnswer("SECRET_KEY_XYZ_" + i);
            questions.add(q);
        }

        when(registrationRepository.findById(88L)).thenReturn(Optional.of(reg));
        when(examService.isWithinAutoFinalizeGraceWindow(eq(reg), eq(event), any(LocalDateTime.class))).thenReturn(false);
        when(questionRepository.findByTestEventIdOrderBySkillAscQuestionNumberAsc(9L)).thenReturn(questions);

        ResponseEntity<Resource> response = pdfExportService.exportExamPaperPdf(88L, student);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getHeaders().getContentType()).isEqualTo(MediaType.APPLICATION_PDF);
        assertThat(response.getHeaders().getFirst(HttpHeaders.CONTENT_DISPOSITION))
                .contains("attachment")
                .contains("De_Thi_De_Thi_Thu_Listening_Thang_12.pdf");

        byte[] pdfBytes = response.getBody().getInputStream().readAllBytes();
        assertThat(new String(pdfBytes, 0, 5, StandardCharsets.US_ASCII)).isEqualTo("%PDF-");

        PdfReader reader = new PdfReader(pdfBytes);
        StringBuilder fullText = new StringBuilder();
        PdfTextExtractor extractor = new PdfTextExtractor(reader);
        for (int p = 1; p <= reader.getNumberOfPages(); p++) {
            fullText.append(extractor.getTextFromPage(p)).append("\n");
        }
        reader.close();

        String text = fullText.toString();
        assertThat(text).contains("PART 1");
        assertThat(text).contains("PART 4");
        assertThat(text).contains("City Hall");
        assertThat(text).doesNotContain("SECRET_KEY_XYZ");
    }

    @Test
    @DisplayName("5. Chặn học viên chưa nộp bài hoặc không phải chủ sở hữu tải PDF Đề Thi")
    void testExportExamPaperPdfSecurityChecks() {
        TestEvent event = new TestEvent();
        event.setId(5L);
        event.setTitle("Test Event");
        event.setAllowReview(true);

        TestEventShift shift = new TestEventShift();
        shift.setId(15L);
        shift.setTestEvent(event);

        TestEventRegistration reg = new TestEventRegistration();
        reg.setId(99L);
        reg.setUser(student);
        reg.setStatus("IN_PROGRESS");
        reg.setExamSubmittedAt(null);
        reg.setShift(shift);

        when(registrationRepository.findById(99L)).thenReturn(Optional.of(reg));

        // Chưa nộp bài -> chặn học viên
        assertThatThrownBy(() -> pdfExportService.exportExamPaperPdf(99L, student))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("hoàn thành và nộp bài");

        // Người dùng khác -> chặn
        User otherUser = new User();
        otherUser.setId(999L);
        otherUser.setRole("ROLE_USER");
        assertThatThrownBy(() -> pdfExportService.exportExamPaperPdf(99L, otherUser))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("không có quyền");

        // Admin được phép tải ngay cả khi allowReview = false
        event.setAllowReview(false);
        when(questionRepository.findByTestEventIdOrderBySkillAscQuestionNumberAsc(5L)).thenReturn(List.of());
        ResponseEntity<Resource> adminResp = pdfExportService.exportExamPaperPdf(99L, admin);
        assertThat(adminResp.getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    @DisplayName("6. PdfProxyService chặn SSRF vào localhost, private IP, cloud metadata và file://")
    void testPdfProxyServiceRejectsSsrfUrls() {
        assertThat(pdfProxyService.proxyPdfStream("http://127.0.0.1/secret.pdf", true, "de.pdf").getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(pdfProxyService.proxyPdfStream("http://169.254.169.254/latest/meta-data", true, "de.pdf").getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(pdfProxyService.proxyPdfStream("file:///etc/passwd", false, "de.pdf").getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    @DisplayName("7. exportExamAudio stream qua AudioProxyService khi thí sinh đã nộp bài và allowReview = true")
    void testExportExamAudioAllowedForSubmittedStudent() {
        TestEvent event = new TestEvent();
        event.setId(21L);
        event.setTitle("Thi Thử Listening Đợt 12");
        event.setSkillType("LISTENING");
        event.setAllowReview(true);
        event.setAudioUrl("https://cdn.example.com/listening-12.mp3");

        TestEventShift shift = new TestEventShift();
        shift.setId(31L);
        shift.setTestEvent(event);

        TestEventRegistration reg = new TestEventRegistration();
        reg.setId(120L);
        reg.setUser(student);
        reg.setStatus("ATTENDED");
        reg.setExamSubmittedAt(Timestamp.valueOf(LocalDateTime.now()));
        reg.setShift(shift);

        byte[] audioBytes = "FAKE_MP3_BYTES".getBytes(StandardCharsets.US_ASCII);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("audio/mpeg"));
        headers.setContentDisposition(ContentDisposition.attachment().filename("Audio_Thi_Thu_Listening_Dot_12.mp3").build());

        when(registrationRepository.findById(120L)).thenReturn(Optional.of(reg));
        when(examService.isWithinAutoFinalizeGraceWindow(eq(reg), eq(event), any(LocalDateTime.class))).thenReturn(false);
        when(audioProxyService.proxyAudioStream(
                "https://cdn.example.com/listening-12.mp3",
                null,
                true,
                "Audio_Thi_Thu_Listening_Dot_12"
        )).thenReturn(ResponseEntity.ok().headers(headers).body(new ByteArrayResource(audioBytes)));

        ResponseEntity<Resource> response = pdfExportService.exportExamAudio(120L, student);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getHeaders().getContentType()).isEqualTo(MediaType.parseMediaType("audio/mpeg"));
        assertThat(response.getHeaders().getFirst(HttpHeaders.CONTENT_DISPOSITION))
                .contains("attachment")
                .contains("Audio_Thi_Thu_Listening_Dot_12.mp3");
        verify(audioProxyService).proxyAudioStream(
                "https://cdn.example.com/listening-12.mp3",
                null,
                true,
                "Audio_Thi_Thu_Listening_Dot_12"
        );
    }

    @Test
    @DisplayName("8. exportExamAudio chặn thí sinh chưa nộp bài, allowReview = false, trong grace window và URL không hợp lệ")
    void testExportExamAudioSecurityAndValidationChecks() {
        TestEvent event = new TestEvent();
        event.setId(22L);
        event.setTitle("Listening Security Test");
        event.setSkillType("LISTENING");
        event.setAllowReview(true);
        event.setAudioUrl("https://cdn.example.com/test.mp3");

        TestEventShift shift = new TestEventShift();
        shift.setId(32L);
        shift.setTestEvent(event);

        TestEventRegistration reg = new TestEventRegistration();
        reg.setId(121L);
        reg.setUser(student);
        reg.setStatus("IN_PROGRESS");
        reg.setExamSubmittedAt(null);
        reg.setShift(shift);

        when(registrationRepository.findById(121L)).thenReturn(Optional.of(reg));

        // Chưa nộp bài -> chặn
        assertThatThrownBy(() -> pdfExportService.exportExamAudio(121L, student))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("hoàn thành và nộp bài");

        // Người khác -> chặn
        User other = new User();
        other.setId(999L);
        other.setRole("ROLE_USER");
        assertThatThrownBy(() -> pdfExportService.exportExamAudio(121L, other))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("không có quyền");

        // Đã nộp nhưng allowReview = false -> chặn học viên
        reg.setStatus("ATTENDED");
        reg.setExamSubmittedAt(Timestamp.valueOf(LocalDateTime.now()));
        event.setAllowReview(false);
        when(examService.isWithinAutoFinalizeGraceWindow(eq(reg), eq(event), any(LocalDateTime.class))).thenReturn(false);
        assertThatThrownBy(() -> pdfExportService.exportExamAudio(121L, student))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("chưa mở cho phép tải");

        // Admin vẫn tải được dù allowReview = false
        when(audioProxyService.proxyAudioStream(
                "https://cdn.example.com/test.mp3",
                null,
                true,
                "Audio_Listening_Security_Test"
        )).thenReturn(ResponseEntity.ok().body(new ByteArrayResource(new byte[]{1, 2, 3})));
        ResponseEntity<Resource> adminResp = pdfExportService.exportExamAudio(121L, admin);
        assertThat(adminResp.getStatusCode()).isEqualTo(HttpStatus.OK);

        // Trong grace window -> chặn học viên dù allowReview = true
        event.setAllowReview(true);
        when(examService.isWithinAutoFinalizeGraceWindow(eq(reg), eq(event), any(LocalDateTime.class))).thenReturn(true);
        assertThatThrownBy(() -> pdfExportService.exportExamAudio(121L, student))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("chưa mở cho phép tải");

        // URL thiếu / rỗng / không phải http(s) -> thông báo thân thiện
        when(examService.isWithinAutoFinalizeGraceWindow(eq(reg), eq(event), any(LocalDateTime.class))).thenReturn(false);
        event.setAudioUrl("");
        assertThatThrownBy(() -> pdfExportService.exportExamAudio(121L, student))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("chưa có file âm thanh (Audio)");

        event.setAudioUrl("ftp://cdn.example.com/test.mp3");
        assertThatThrownBy(() -> pdfExportService.exportExamAudio(121L, student))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("chưa có file âm thanh (Audio)");
    }
}
