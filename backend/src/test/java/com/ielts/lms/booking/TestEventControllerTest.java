package com.ielts.lms.booking;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.ielts.lms.booking.controller.TestEventController;
import com.ielts.lms.booking.dto.RegisterEventShiftDto;
import com.ielts.lms.booking.entity.TestEvent;
import com.ielts.lms.booking.entity.TestEventQuestion;
import com.ielts.lms.booking.entity.TestEventRegistration;
import com.ielts.lms.booking.service.ExamPdfExportService;
import com.ielts.lms.booking.service.TestEventExamService;
import com.ielts.lms.booking.service.TestEventService;
import com.ielts.lms.entity.User;
import com.ielts.lms.exception.GlobalExceptionHandler;
import com.ielts.lms.service.UserService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ExtendWith(MockitoExtension.class)
class TestEventControllerTest {

    private MockMvc mockMvc;

    @Mock
    private TestEventService eventService;

    @Mock
    private TestEventExamService examService;

    @Mock
    private ExamPdfExportService examPdfExportService;

    @Mock
    private UserService userService;

    @InjectMocks
    private TestEventController testEventController;

    private ObjectMapper objectMapper;
    private User mockStudent;

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.standaloneSetup(testEventController)
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
        objectMapper = new ObjectMapper();

        mockStudent = new User();
        mockStudent.setId(50L);
        mockStudent.setUsername("student50");
    }

    @Test
    @DisplayName("TC-EVT-API-01: GET /api/booking/events/open trả về danh sách đợt thi đang mở không lộ đáp án/đề thi")
    void testGetOpenEvents() throws Exception {
        TestEventQuestion q = new TestEventQuestion();
        q.setSkill("READING");
        q.setQuestionNumber(1);
        q.setCorrectAnswer("SECRET_ANSWER");

        TestEvent event = new TestEvent();
        event.setId(1L);
        event.setTitle("Mock Test Tháng 10");
        event.setStatus("OPEN");
        event.setPdfUrl("https://secret.example/test.pdf");
        event.setAudioUrl("https://secret.example/audio.mp3");
        event.setPassageText("Secret passage text");
        event.setQuestions(List.of(q));

        when(eventService.getOpenEvents()).thenReturn(List.of(event));

        mockMvc.perform(get("/api/booking/events/open"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(1))
                .andExpect(jsonPath("$[0].title").value("Mock Test Tháng 10"))
                .andExpect(jsonPath("$[0].questions").doesNotExist())
                .andExpect(jsonPath("$[0].correctAnswer").doesNotExist())
                .andExpect(jsonPath("$[0].pdfUrl").doesNotExist())
                .andExpect(jsonPath("$[0].audioUrl").doesNotExist())
                .andExpect(jsonPath("$[0].passageText").doesNotExist());
    }

    @Test
    @DisplayName("TC-EVT-API-01B: GET /api/booking/events/published trả về các kỳ thi đã công khai (cả OPEN và COMPLETED) không lộ đề")
    void testGetPublishedEvents() throws Exception {
        TestEvent event = new TestEvent();
        event.setId(2L);
        event.setTitle("Mock Test Tháng 9 (Đã Kết Thúc)");
        event.setStatus("COMPLETED");
        event.setIsPublished(true);
        event.setPdfUrl("https://secret.example/past.pdf");

        when(eventService.getPublishedEvents()).thenReturn(List.of(event));

        mockMvc.perform(get("/api/booking/events/published"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(2))
                .andExpect(jsonPath("$[0].status").value("COMPLETED"))
                .andExpect(jsonPath("$[0].pdfUrl").doesNotExist())
                .andExpect(jsonPath("$[0].questions").doesNotExist());
    }

    @Test
    @DisplayName("TC-EVT-API-02: POST /api/booking/events/register đăng ký ca thi thành công")
    void testRegisterShift() throws Exception {
        RegisterEventShiftDto dto = new RegisterEventShiftDto();
        dto.setShiftId(10L);
        dto.setFullName("Nguyen Van Student");
        dto.setPhone("0912345678");

        TestEventRegistration reg = new TestEventRegistration();
        reg.setId(100L);
        reg.setFullName(dto.getFullName());
        reg.setStatus("REGISTERED");

        when(userService.getMyProfile()).thenReturn(mockStudent);
        when(eventService.registerShift(any(RegisterEventShiftDto.class), any(User.class))).thenReturn(reg);

        mockMvc.perform(post("/api/booking/events/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(dto)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(100))
                .andExpect(jsonPath("$.status").value("REGISTERED"));
    }

    @Test
    @DisplayName("TC-EVT-API-03: GET /api/booking/events/my-registrations trả về lịch sử thi của học viên")
    void testGetMyRegistrations() throws Exception {
        TestEventRegistration reg = new TestEventRegistration();
        reg.setId(100L);
        reg.setStatus("REGISTERED");

        when(userService.getMyProfile()).thenReturn(mockStudent);
        when(eventService.getMyRegistrations(mockStudent)).thenReturn(List.of(reg));

        mockMvc.perform(get("/api/booking/events/my-registrations"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(100));
    }

    @Test
    @DisplayName("TC-EVT-API-04: DELETE /api/booking/events/registrations/{id}/cancel hủy đăng ký thành công")
    void testCancelRegistration() throws Exception {
        when(userService.getMyProfile()).thenReturn(mockStudent);

        mockMvc.perform(delete("/api/booking/events/registrations/100/cancel"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Đã hủy đăng ký ca thi thành công!"));

        verify(eventService).cancelRegistration(100L, mockStudent);
    }

    @Test
    @DisplayName("TC-EVT-API-05: GET /export-answer-pdf trả về application/pdf attachment")
    void testExportAnswerSheetPdfEndpoint() throws Exception {
        byte[] samplePdf = "%PDF-1.4\n...".getBytes(StandardCharsets.US_ASCII);
        when(userService.getMyProfile()).thenReturn(mockStudent);
        when(examPdfExportService.generateAnswerSheetPdf(100L, mockStudent)).thenReturn(samplePdf);

        mockMvc.perform(get("/api/booking/events/registrations/100/export-answer-pdf"))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"Phieu_Dap_An_Reg_100.pdf\""))
                .andExpect(content().bytes(samplePdf));
    }

    @Test
    @DisplayName("TC-EVT-API-06: GET /export-exam-pdf trả về PDF Đề Thi attachment")
    void testExportExamPaperPdfEndpoint() throws Exception {
        byte[] samplePdf = "%PDF-1.4\nEXAM".getBytes(StandardCharsets.US_ASCII);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        headers.setContentDisposition(ContentDisposition.attachment().filename("De_Thi_IELTS.pdf").build());

        when(userService.getMyProfile()).thenReturn(mockStudent);
        when(examPdfExportService.exportExamPaperPdf(100L, mockStudent))
                .thenReturn(ResponseEntity.ok().headers(headers).body(new ByteArrayResource(samplePdf)));

        mockMvc.perform(get("/api/booking/events/registrations/100/export-exam-pdf"))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"De_Thi_IELTS.pdf\""))
                .andExpect(content().bytes(samplePdf));
    }

    @Test
    @DisplayName("TC-EVT-API-07: GET /export-answer-pdf trả về 400 JSON message khi service throw RuntimeException")
    void testExportAnswerSheetPdfReturns400JsonOnRuntimeException() throws Exception {
        when(userService.getMyProfile()).thenReturn(mockStudent);
        when(examPdfExportService.generateAnswerSheetPdf(100L, mockStudent))
                .thenThrow(new RuntimeException("Bạn chưa nộp bài thi nên chưa thể tải phiếu đáp án!"));

        mockMvc.perform(get("/api/booking/events/registrations/100/export-answer-pdf"))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.message").value("Bạn chưa nộp bài thi nên chưa thể tải phiếu đáp án!"));
    }

    @Test
    @DisplayName("TC-EVT-API-08: GET /export-audio trả về audio/mpeg attachment")
    void testExportExamAudioEndpoint() throws Exception {
        byte[] sampleAudio = "ID3\u0003\u0000\u0000".getBytes(StandardCharsets.ISO_8859_1);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("audio/mpeg"));
        headers.setContentDisposition(ContentDisposition.attachment().filename("Audio_IELTS.mp3").build());

        when(userService.getMyProfile()).thenReturn(mockStudent);
        when(examPdfExportService.exportExamAudio(100L, mockStudent))
                .thenReturn(ResponseEntity.ok().headers(headers).body(new ByteArrayResource(sampleAudio)));

        mockMvc.perform(get("/api/booking/events/registrations/100/export-audio"))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.parseMediaType("audio/mpeg")))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"Audio_IELTS.mp3\""))
                .andExpect(content().bytes(sampleAudio));
    }

    @Test
    @DisplayName("TC-EVT-API-09: GET /export-audio trả về 400 JSON message khi service throw RuntimeException")
    void testExportExamAudioReturns400JsonOnRuntimeException() throws Exception {
        when(userService.getMyProfile()).thenReturn(mockStudent);
        when(examPdfExportService.exportExamAudio(100L, mockStudent))
                .thenThrow(new RuntimeException("Kỳ thi này hiện chưa có file âm thanh (Audio) để tải về!"));

        mockMvc.perform(get("/api/booking/events/registrations/100/export-audio"))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.message").value("Kỳ thi này hiện chưa có file âm thanh (Audio) để tải về!"));
    }
}
