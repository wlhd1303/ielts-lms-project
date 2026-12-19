package com.ielts.lms.booking.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ielts.lms.booking.dto.ExamSubmissionResultDto;
import com.ielts.lms.booking.entity.TestEvent;
import com.ielts.lms.booking.entity.TestEventQuestion;
import com.ielts.lms.booking.entity.TestEventRegistration;
import com.ielts.lms.booking.entity.TestEventShift;
import com.ielts.lms.booking.repository.TestEventQuestionRepository;
import com.ielts.lms.booking.repository.TestEventRegistrationRepository;
import com.ielts.lms.entity.User;
import com.lowagie.text.Chunk;
import com.lowagie.text.Document;
import com.lowagie.text.DocumentException;
import com.lowagie.text.Element;
import com.lowagie.text.Font;
import com.lowagie.text.PageSize;
import com.lowagie.text.Paragraph;
import com.lowagie.text.Phrase;
import com.lowagie.text.pdf.BaseFont;
import com.lowagie.text.pdf.PdfPCell;
import com.lowagie.text.pdf.PdfPTable;
import com.lowagie.text.pdf.PdfWriter;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.text.Normalizer;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
@Slf4j
public class ExamPdfExportService {

    private static final String FONT_REGULAR_PATH = "liberation/LiberationSans-Regular.ttf";
    private static final String FONT_BOLD_PATH = "liberation/LiberationSans-Bold.ttf";
    private static final String FONT_ITALIC_PATH = "liberation/LiberationSans-Italic.ttf";
    private static final String FONT_MONO_PATH = "liberation/LiberationMono-Regular.ttf";

    private static final Pattern BLANK_PLACEHOLDER_PATTERN = Pattern.compile("\\[(\\d+)\\](?!\\s*[._]{4,})");
    private static final DateTimeFormatter DATE_TIME_FMT = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");
    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private static final Color COLOR_NAVY = new Color(15, 23, 42);
    private static final Color COLOR_BLUE_DARK = new Color(30, 58, 138);
    private static final Color COLOR_BLUE_LIGHT = new Color(239, 246, 255);
    private static final Color COLOR_BLUE_BORDER = new Color(191, 219, 254);
    private static final Color COLOR_SLATE_50 = new Color(248, 250, 252);
    private static final Color COLOR_SLATE_100 = new Color(241, 245, 249);
    private static final Color COLOR_SLATE_200 = new Color(226, 232, 240);
    private static final Color COLOR_SLATE_500 = new Color(100, 116, 139);
    private static final Color COLOR_SLATE_700 = new Color(51, 65, 85);
    private static final Color COLOR_GREEN_BG = new Color(240, 253, 244);
    private static final Color COLOR_GREEN_TEXT = new Color(21, 128, 61);
    private static final Color COLOR_GREEN_BORDER = new Color(187, 247, 208);
    private static final Color COLOR_RED_BG = new Color(254, 242, 242);
    private static final Color COLOR_RED_TEXT = new Color(185, 28, 28);
    private static final Color COLOR_AMBER_BG = new Color(255, 251, 235);
    private static final Color COLOR_AMBER_TEXT = new Color(146, 64, 14);
    private static final Color COLOR_AMBER_BORDER = new Color(253, 230, 138);
    private static final Color COLOR_PURPLE_BG = new Color(243, 232, 255);
    private static final Color COLOR_PURPLE_TEXT = new Color(107, 33, 168);

    private final TestEventExamService examService;
    private final TestEventRegistrationRepository registrationRepository;
    private final TestEventQuestionRepository questionRepository;
    private final PdfProxyService pdfProxyService;
    private final AudioProxyService audioProxyService;
    private final ObjectMapper objectMapper;

    /**
     * Nạp font TTF Unicode từ classpath dưới dạng byte array (chạy ổn định trong Spring Boot fat JAR).
     */
    public BaseFont loadClasspathFont(String resourcePath) {
        try (InputStream is = ExamPdfExportService.class.getClassLoader().getResourceAsStream(resourcePath)) {
            if (is == null) {
                throw new IllegalStateException("Không tìm thấy font resource: " + resourcePath);
            }
            byte[] fontBytes = is.readAllBytes();
            return BaseFont.createFont(resourcePath, BaseFont.IDENTITY_H, BaseFont.EMBEDDED, true, fontBytes, null);
        } catch (IOException | DocumentException e) {
            throw new IllegalStateException("Không thể nạp font Unicode: " + resourcePath, e);
        }
    }

    /**
     * Xuất file PDF Phiếu Đáp Án & Bài Làm đối chiếu cho thí sinh / Admin.
     */
    public byte[] generateAnswerSheetPdf(Long registrationId, User currentUser) {
        TestEventRegistration reg = registrationRepository.findById(registrationId)
                .orElseThrow(() -> new RuntimeException("Không tìm thấy thông tin đăng ký ID " + registrationId));

        boolean isAdmin = isAdminUser(currentUser);
        if (!isAdmin && (currentUser == null || reg.getUser() == null || !Objects.equals(reg.getUser().getId(), currentUser.getId()))) {
            throw new RuntimeException("Bạn không có quyền xem kết quả của học viên này!");
        }

        boolean isSubmitted = reg.getExamSubmittedAt() != null
                || "SUBMITTED".equalsIgnoreCase(reg.getStatus())
                || "ATTENDED".equalsIgnoreCase(reg.getStatus());
        if (!isAdmin && !isSubmitted) {
            throw new RuntimeException("Bạn chưa nộp bài thi nên chưa thể tải phiếu đáp án!");
        }

        ExamSubmissionResultDto result = examService.getMyExamResult(registrationId, currentUser);
        List<ExamSubmissionResultDto.QuestionReviewDetailDto> reviewList = result.getReviewDetails();
        if (reviewList == null || reviewList.isEmpty()) {
            throw new RuntimeException("Kỳ thi này hiện chưa cho phép tải phiếu đáp án chi tiết!");
        }

        FontSet fonts = createFontSet();
        int correctCount = 0;
        int unansweredCount = 0;
        for (ExamSubmissionResultDto.QuestionReviewDetailDto item : reviewList) {
            if (Boolean.TRUE.equals(item.getIsCorrect())) {
                correctCount++;
            } else if (item.getStudentAnswer() == null || item.getStudentAnswer().trim().isEmpty()) {
                unansweredCount++;
            }
        }
        int wrongCount = reviewList.size() - correctCount - unansweredCount;
        int accuracyPercent = Math.round((correctCount * 100.0f) / reviewList.size());

        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        Document document = new Document(PageSize.A4, 32, 32, 32, 32);
        try {
            PdfWriter.getInstance(document, baos);
            document.open();

            // 1. Title Banner
            PdfPTable banner = new PdfPTable(1);
            banner.setWidthPercentage(100);
            banner.setSpacingAfter(12f);

            PdfPCell bannerCell = new PdfPCell();
            bannerCell.setBackgroundColor(COLOR_NAVY);
            bannerCell.setBorderColor(COLOR_NAVY);
            bannerCell.setPadding(14f);

            Paragraph titleP = new Paragraph("IELTS TEST REPORT & ANSWER SHEET", fonts.bannerTitle);
            titleP.setSpacingAfter(4f);
            bannerCell.addElement(titleP);

            String subtitleText = safeText(result.getEventTitle(), "Kỳ thi thử IELTS")
                    + (isNonBlank(result.getShiftName()) ? "  •  " + result.getShiftName().trim() : "");
            Paragraph subP = new Paragraph(subtitleText, fonts.bannerSub);
            bannerCell.addElement(subP);

            banner.addCell(bannerCell);
            document.add(banner);

            // 2. Candidate Info Box
            PdfPTable infoGrid = new PdfPTable(new float[]{1f, 1f});
            infoGrid.setWidthPercentage(100);
            infoGrid.setSpacingAfter(10f);

            infoGrid.addCell(buildInfoCell(
                    "THÔNG TIN THÍ SINH",
                    new String[][]{
                            {"Họ và tên:", safeText(result.getStudentName(), "Thí sinh")},
                            {"Mã đăng ký:", "#" + result.getRegistrationId()},
                    },
                    fonts
            ));
            infoGrid.addCell(buildInfoCell(
                    "CHI TIẾT BÀI THI",
                    new String[][]{
                            {"Kỹ năng thi:", safeText(result.getSkillType(), "READING & LISTENING")},
                            {"Thời gian nộp:", result.getSubmittedAt() != null ? result.getSubmittedAt().format(DATE_TIME_FMT) : "N/A"},
                    },
                    fonts
            ));
            document.add(infoGrid);

            // 3. Score Summary Cards
            List<PdfPCell> scoreCards = new ArrayList<>();
            if (result.getOverallScore() != null) {
                scoreCards.add(buildScoreCard(
                        "OVERALL BAND",
                        String.format(Locale.US, "%.1f", result.getOverallScore()),
                        "Quy đổi chuẩn Quốc tế",
                        COLOR_NAVY, Color.WHITE, new Color(251, 191, 36), fonts
                ));
            }
            if (result.getScoreReading() != null) {
                int rCount = result.getReadingCorrectCount() != null ? result.getReadingCorrectCount() : 0;
                scoreCards.add(buildScoreCard(
                        "READING BAND",
                        String.format(Locale.US, "%.1f", result.getScoreReading()),
                        "Đúng " + rCount + " / 40 câu",
                        COLOR_BLUE_LIGHT, COLOR_BLUE_DARK, COLOR_BLUE_DARK, fonts
                ));
            }
            if (result.getScoreListening() != null) {
                int lCount = result.getListeningCorrectCount() != null ? result.getListeningCorrectCount() : 0;
                scoreCards.add(buildScoreCard(
                        "LISTENING BAND",
                        String.format(Locale.US, "%.1f", result.getScoreListening()),
                        "Đúng " + lCount + " / 40 câu",
                        COLOR_GREEN_BG, COLOR_GREEN_TEXT, COLOR_GREEN_TEXT, fonts
                ));
            }

            if (!scoreCards.isEmpty()) {
                PdfPTable scoreTable = new PdfPTable(scoreCards.size());
                scoreTable.setWidthPercentage(100);
                scoreTable.setSpacingAfter(10f);
                for (PdfPCell c : scoreCards) {
                    scoreTable.addCell(c);
                }
                document.add(scoreTable);
            }

            // 4. Stats Bar
            PdfPTable statsTable = new PdfPTable(1);
            statsTable.setWidthPercentage(100);
            statsTable.setSpacingAfter(10f);
            PdfPCell statsCell = new PdfPCell();
            statsCell.setBackgroundColor(COLOR_SLATE_100);
            statsCell.setBorderColor(COLOR_SLATE_200);
            statsCell.setPadding(8f);
            Paragraph statsP = new Paragraph();
            statsP.add(new Chunk("Thống kê:  ", fonts.bold9));
            statsP.add(new Chunk("Đúng: " + correctCount + "   |   ", fonts.greenBold9));
            statsP.add(new Chunk("Sai: " + wrongCount + "   |   ", fonts.redBold9));
            statsP.add(new Chunk("Chưa làm: " + unansweredCount + "   |   ", fonts.slateBold9));
            statsP.add(new Chunk("Độ chính xác: " + accuracyPercent + "%", fonts.bold9));
            statsCell.addElement(statsP);
            statsTable.addCell(statsCell);
            document.add(statsTable);

            // 5. Feedback Box
            if (isNonBlank(result.getFeedback())) {
                PdfPTable fbTable = new PdfPTable(1);
                fbTable.setWidthPercentage(100);
                fbTable.setSpacingAfter(12f);
                PdfPCell fbCell = new PdfPCell();
                fbCell.setBackgroundColor(COLOR_AMBER_BG);
                fbCell.setBorderColor(COLOR_AMBER_BORDER);
                fbCell.setPadding(9f);
                Paragraph fbHeader = new Paragraph("Nhận xét từ Giảng viên / Hệ thống:", fonts.amberBold9);
                fbHeader.setSpacingAfter(3f);
                Paragraph fbBody = new Paragraph(result.getFeedback().trim(), fonts.italic9);
                fbCell.addElement(fbHeader);
                fbCell.addElement(fbBody);
                fbTable.addCell(fbCell);
                document.add(fbTable);
            }

            // 6. Comparison Table Header
            Paragraph sectionTitle = new Paragraph("BẢNG ĐỐI CHIẾU CHI TIẾT TỪNG CÂU HỎI", fonts.sectionHeader);
            sectionTitle.setSpacingAfter(6f);
            document.add(sectionTitle);

            PdfPTable table = new PdfPTable(new float[]{8f, 16f, 30f, 30f, 16f});
            table.setWidthPercentage(100);
            table.setHeaderRows(1);
            table.setSpacingAfter(14f);

            String[] headers = {"STT", "Kỹ năng", "Câu trả lời của bạn", "Đáp án chuẩn", "Kết quả"};
            for (int i = 0; i < headers.length; i++) {
                PdfPCell th = new PdfPCell(new Phrase(headers[i], fonts.tableHeader));
                th.setBackgroundColor(COLOR_NAVY);
                th.setBorderColor(COLOR_SLATE_700);
                th.setPaddingTop(6f);
                th.setPaddingBottom(6f);
                th.setPaddingLeft(6f);
                th.setPaddingRight(6f);
                th.setHorizontalAlignment(i == 0 || i == 4 ? Element.ALIGN_CENTER : Element.ALIGN_LEFT);
                th.setVerticalAlignment(Element.ALIGN_MIDDLE);
                table.addCell(th);
            }

            for (ExamSubmissionResultDto.QuestionReviewDetailDto item : reviewList) {
                boolean isCorrect = Boolean.TRUE.equals(item.getIsCorrect());
                boolean hasAnswer = isNonBlank(item.getStudentAnswer());

                Color rowBg = isCorrect ? COLOR_GREEN_BG : (hasAnswer ? COLOR_RED_BG : COLOR_SLATE_50);
                String statusText = isCorrect ? "ĐÚNG" : (hasAnswer ? "SAI" : "CHƯA LÀM");
                Font statusFont = isCorrect ? fonts.greenBold9 : (hasAnswer ? fonts.redBold9 : fonts.slateBold9);
                Font studentAnsFont = isCorrect ? fonts.monoGreen9 : (hasAnswer ? fonts.monoRed9 : fonts.italicSlate9);
                String studentAnsDisplay = hasAnswer ? item.getStudentAnswer().trim() : "(Để trống)";
                String correctAnsDisplay = isNonBlank(item.getCorrectAnswer()) ? item.getCorrectAnswer().trim() : "-";

                addTableCell(table, String.valueOf(item.getQuestionNumber()), fonts.bold9, rowBg, Element.ALIGN_CENTER);
                addTableCell(table, safeText(item.getSkill(), "READING"), fonts.slateBold9, rowBg, Element.ALIGN_LEFT);
                addTableCell(table, studentAnsDisplay, studentAnsFont, rowBg, Element.ALIGN_LEFT);
                addTableCell(table, correctAnsDisplay, fonts.monoGreen9, rowBg, Element.ALIGN_LEFT);
                addTableCell(table, statusText, statusFont, rowBg, Element.ALIGN_CENTER);
            }

            document.add(table);

            // 7. Footer Note
            Paragraph footer = new Paragraph(
                    "Phiếu đối chiếu đáp án được xuất tự động từ Hệ thống LMS IELTS  •  Mã tra cứu: REG-"
                            + result.getRegistrationId() + "  •  Ngày xuất: "
                            + LocalDate.now(TestEventExamService.VN_ZONE).format(DATE_FMT),
                    fonts.footer
            );
            footer.setAlignment(Element.ALIGN_CENTER);
            document.add(footer);

            document.close();
            return baos.toByteArray();
        } catch (DocumentException e) {
            throw new RuntimeException("Lỗi khi khởi tạo file PDF phiếu đáp án: " + e.getMessage(), e);
        } finally {
            if (document.isOpen()) {
                document.close();
            }
        }
    }

    /**
     * Xuất file PDF Đề Thi (streaming từ pdfUrl qua PdfProxyService hoặc sinh PDF A4 từ passageText & questions).
     * TUYỆT ĐỐI KHÔNG bao gồm đáp án đúng.
     */
    public ResponseEntity<Resource> exportExamPaperPdf(Long registrationId, User currentUser) {
        TestEventRegistration reg = registrationRepository.findById(registrationId)
                .orElseThrow(() -> new RuntimeException("Không tìm thấy thông tin đăng ký ID " + registrationId));

        boolean isAdmin = isAdminUser(currentUser);
        if (!isAdmin && (currentUser == null || reg.getUser() == null || !Objects.equals(reg.getUser().getId(), currentUser.getId()))) {
            throw new RuntimeException("Bạn không có quyền tải đề thi của thí sinh này!");
        }

        boolean isSubmitted = reg.getExamSubmittedAt() != null
                || "SUBMITTED".equalsIgnoreCase(reg.getStatus())
                || "ATTENDED".equalsIgnoreCase(reg.getStatus());
        if (!isAdmin && !isSubmitted) {
            throw new RuntimeException("Bạn cần hoàn thành và nộp bài thi trước khi tải đề thi!");
        }

        TestEventShift shift = reg.getShift();
        TestEvent event = shift != null ? shift.getTestEvent() : null;
        if (event == null) {
            throw new RuntimeException("Không tìm thấy thông tin kỳ thi!");
        }

        boolean inGraceWindow = !isAdmin && examService.isWithinAutoFinalizeGraceWindow(
                reg, event, LocalDateTime.now(TestEventExamService.VN_ZONE));
        if (inGraceWindow || (!isAdmin && !Boolean.TRUE.equals(event.getAllowReview()))) {
            throw new RuntimeException("Kỳ thi này hiện chưa mở cho phép tải đề thi!");
        }

        String slug = toAsciiSlug(event.getTitle(), "IELTS_Event_" + event.getId());
        String filename = "De_Thi_" + slug + ".pdf";

        String rawPdfUrl = event.getPdfUrl() != null ? event.getPdfUrl().trim() : "";
        if (rawPdfUrl.startsWith("http://") || rawPdfUrl.startsWith("https://")) {
            return pdfProxyService.proxyPdfStream(rawPdfUrl, true, filename);
        }

        byte[] generatedBytes = buildExamPaperPdfBytes(event, shift, reg);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        headers.setContentDisposition(ContentDisposition.attachment().filename(filename).build());
        headers.setContentLength(generatedBytes.length);
        headers.setCacheControl(CacheControl.noStore());

        return ResponseEntity.ok()
                .headers(headers)
                .body(new ByteArrayResource(generatedBytes));
    }

    /**
     * Xuất file Audio (MP3/WAV/M4A/OGG) của đề thi Listening bằng streaming proxy kèm đầy đủ kiểm tra quyền.
     */
    public ResponseEntity<Resource> exportExamAudio(Long registrationId, User currentUser) {
        TestEventRegistration reg = registrationRepository.findById(registrationId)
                .orElseThrow(() -> new RuntimeException("Không tìm thấy thông tin đăng ký ID " + registrationId));

        boolean isAdmin = isAdminUser(currentUser);
        if (!isAdmin && (currentUser == null || reg.getUser() == null || !Objects.equals(reg.getUser().getId(), currentUser.getId()))) {
            throw new RuntimeException("Bạn không có quyền tải audio của thí sinh này!");
        }

        boolean isSubmitted = reg.getExamSubmittedAt() != null
                || "SUBMITTED".equalsIgnoreCase(reg.getStatus())
                || "ATTENDED".equalsIgnoreCase(reg.getStatus());
        if (!isAdmin && !isSubmitted) {
            throw new RuntimeException("Bạn cần hoàn thành và nộp bài thi trước khi tải audio!");
        }

        TestEventShift shift = reg.getShift();
        TestEvent event = shift != null ? shift.getTestEvent() : null;
        if (event == null) {
            throw new RuntimeException("Không tìm thấy thông tin kỳ thi!");
        }

        boolean inGraceWindow = !isAdmin && examService.isWithinAutoFinalizeGraceWindow(
                reg, event, LocalDateTime.now(TestEventExamService.VN_ZONE));
        if (inGraceWindow || (!isAdmin && !Boolean.TRUE.equals(event.getAllowReview()))) {
            throw new RuntimeException("Kỳ thi này hiện chưa mở cho phép tải file âm thanh (Audio)!");
        }

        String rawAudioUrl = event.getAudioUrl() != null ? event.getAudioUrl().trim() : "";
        String lowerAudioUrl = rawAudioUrl.toLowerCase(Locale.ROOT);
        if (rawAudioUrl.isEmpty() || (!lowerAudioUrl.startsWith("http://") && !lowerAudioUrl.startsWith("https://"))) {
            throw new RuntimeException("Kỳ thi này hiện chưa có file âm thanh (Audio) để tải về!");
        }

        String filename = "Audio_" + toAsciiSlug(event.getTitle(), "IELTS_Event_" + event.getId());
        return audioProxyService.proxyAudioStream(rawAudioUrl, null, true, filename);
    }

    private byte[] buildExamPaperPdfBytes(TestEvent event, TestEventShift shift, TestEventRegistration reg) {
        FontSet fonts = createFontSet();
        List<TestEventQuestion> questions = questionRepository.findByTestEventIdOrderBySkillAscQuestionNumberAsc(event.getId());
        List<ParsedPassage> passages = parsePassages(event.getPassageText());

        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        Document document = new Document(PageSize.A4, 34, 34, 34, 34);
        try {
            PdfWriter.getInstance(document, baos);
            document.open();

            // 1. Exam Header Banner
            PdfPTable banner = new PdfPTable(1);
            banner.setWidthPercentage(100);
            banner.setSpacingAfter(12f);

            PdfPCell bannerCell = new PdfPCell();
            bannerCell.setBackgroundColor(COLOR_BLUE_DARK);
            bannerCell.setBorderColor(COLOR_BLUE_DARK);
            bannerCell.setPadding(14f);

            Paragraph titleP = new Paragraph(safeText(event.getTitle(), "IELTS EXAM PAPER"), fonts.bannerTitle);
            titleP.setSpacingAfter(4f);
            bannerCell.addElement(titleP);

            String meta = "Kỹ năng: " + safeText(event.getSkillType(), "READING")
                    + "  •  Thời lượng: " + (event.getDurationMinutes() != null ? event.getDurationMinutes() : 60) + " phút"
                    + (shift != null && isNonBlank(shift.getShiftName()) ? "  •  Ca: " + shift.getShiftName().trim() : "");
            bannerCell.addElement(new Paragraph(meta, fonts.bannerSub));
            banner.addCell(bannerCell);
            document.add(banner);

            // Candidate strip
            PdfPTable metaStrip = new PdfPTable(1);
            metaStrip.setWidthPercentage(100);
            metaStrip.setSpacingAfter(12f);
            PdfPCell metaCell = new PdfPCell();
            metaCell.setBackgroundColor(COLOR_SLATE_100);
            metaCell.setBorderColor(COLOR_SLATE_200);
            metaCell.setPadding(8f);
            metaCell.addElement(new Paragraph(
                    "Thí sinh: " + safeText(reg.getFullName(), "Thí sinh")
                            + "   •   Mã đăng ký: #" + reg.getId()
                            + "   •   Tài liệu đề thi (không bao gồm đáp án)",
                    fonts.regular9
            ));
            metaStrip.addCell(metaCell);
            document.add(metaStrip);

            // 2. Passages / Reading or Listening content
            boolean hasAnyPassageContent = passages.stream()
                    .anyMatch(p -> isNonBlank(p.content) || isNonBlank(p.instruction));
            if (hasAnyPassageContent) {
                Paragraph pHeader = new Paragraph("NỘI DUNG BÀI ĐỌC / ĐỀ THI", fonts.sectionHeader);
                pHeader.setSpacingAfter(6f);
                document.add(pHeader);

                for (ParsedPassage passage : passages) {
                    if (!isNonBlank(passage.content) && !isNonBlank(passage.instruction)) {
                        continue;
                    }
                    PdfPTable pCard = new PdfPTable(1);
                    pCard.setWidthPercentage(100);
                    pCard.setSpacingAfter(10f);

                    PdfPCell pHeadCell = new PdfPCell(new Phrase(
                            safeText(passage.title, "Passage " + passage.id), fonts.bold10));
                    pHeadCell.setBackgroundColor(COLOR_BLUE_LIGHT);
                    pHeadCell.setBorderColor(COLOR_BLUE_BORDER);
                    pHeadCell.setPadding(7f);
                    pCard.addCell(pHeadCell);
                    document.add(pCard);

                    if (isNonBlank(passage.instruction)) {
                        Paragraph instP = new Paragraph(passage.instruction.trim(), fonts.italic9);
                        instP.setSpacingAfter(6f);
                        document.add(instP);
                    }
                    if (isNonBlank(passage.content)) {
                        String[] paragraphs = passage.content.replace("\r\n", "\n").split("\n");
                        for (String line : paragraphs) {
                            if (line.trim().isEmpty()) {
                                Paragraph spacer = new Paragraph(" ", fonts.regular9);
                                spacer.setLeading(6f);
                                document.add(spacer);
                            } else {
                                Paragraph bodyP = new Paragraph(line.trim(), fonts.regular10);
                                bodyP.setLeading(14.5f);
                                bodyP.setSpacingAfter(4f);
                                document.add(bodyP);
                            }
                        }
                    }
                    Paragraph gap = new Paragraph(" ", fonts.regular9);
                    gap.setLeading(6f);
                    document.add(gap);
                }
            }

            // 3. Questions Section (NEVER includes correctAnswer)
            Paragraph qHeader = new Paragraph("PHIẾU CÂU HỎI", fonts.sectionHeader);
            qHeader.setSpacingAfter(8f);
            document.add(qHeader);

            if (questions.isEmpty()) {
                document.add(new Paragraph("Đề thi này chưa có danh sách câu hỏi chi tiết.", fonts.italic9));
            } else {
                renderQuestionsWithoutAnswers(document, questions, fonts);
            }

            Paragraph footer = new Paragraph(
                    "Đề thi xuất từ Hệ thống LMS IELTS  •  REG-" + reg.getId()
                            + "  •  " + LocalDate.now(TestEventExamService.VN_ZONE).format(DATE_FMT),
                    fonts.footer
            );
            footer.setAlignment(Element.ALIGN_CENTER);
            footer.setSpacingBefore(12f);
            document.add(footer);

            document.close();
            return baos.toByteArray();
        } catch (DocumentException e) {
            throw new RuntimeException("Lỗi khi khởi tạo file PDF đề thi: " + e.getMessage(), e);
        } finally {
            if (document.isOpen()) {
                document.close();
            }
        }
    }

    private void renderQuestionsWithoutAnswers(Document document, List<TestEventQuestion> questions, FontSet fonts)
            throws DocumentException {
        Map<String, List<TestEventQuestion>> bySkill = new LinkedHashMap<>();
        for (TestEventQuestion q : questions) {
            String skill = safeText(q.getSkill(), "READING").toUpperCase(Locale.ROOT);
            bySkill.computeIfAbsent(skill, k -> new ArrayList<>()).add(q);
        }

        boolean multiSkill = bySkill.size() > 1;
        for (Map.Entry<String, List<TestEventQuestion>> entry : bySkill.entrySet()) {
            String skill = entry.getKey();
            List<TestEventQuestion> skillQuestions = entry.getValue();

            if (multiSkill) {
                Paragraph skillHeader = new Paragraph(
                        "LISTENING".equals(skill) ? "PHẦN THI LISTENING" : "PHẦN THI READING",
                        fonts.skillHeader
                );
                skillHeader.setSpacingBefore(6f);
                skillHeader.setSpacingAfter(6f);
                document.add(skillHeader);
            }

            Set<String> renderedGroups = new HashSet<>();
            Set<Integer> renderedParts = new HashSet<>();

            for (TestEventQuestion q : skillQuestions) {
                int qNum = q.getQuestionNumber() != null ? q.getQuestionNumber() : 0;
                if ("LISTENING".equals(skill)) {
                    int partNum = qNum <= 10 ? 1 : qNum <= 20 ? 2 : qNum <= 30 ? 3 : 4;
                    if (renderedParts.add(partNum)) {
                        String rangeLabel = switch (partNum) {
                            case 1 -> "PART 1  •  Câu 1–10";
                            case 2 -> "PART 2  •  Câu 11–20";
                            case 3 -> "PART 3  •  Câu 21–30";
                            default -> "PART 4  •  Câu 31–40";
                        };
                        PdfPTable partBar = new PdfPTable(1);
                        partBar.setWidthPercentage(100);
                        partBar.setSpacingBefore(6f);
                        partBar.setSpacingAfter(6f);
                        PdfPCell partCell = new PdfPCell(new Phrase(rangeLabel, fonts.purpleBold9));
                        partCell.setBackgroundColor(COLOR_PURPLE_BG);
                        partCell.setBorderColor(COLOR_PURPLE_BG);
                        partCell.setPadding(6f);
                        partBar.addCell(partCell);
                        document.add(partBar);
                    }
                }

                ParsedQuestion parsedQ = parseQuestion(q.getQuestionText());

                if (isNonBlank(parsedQ.groupId)) {
                    List<TestEventQuestion> groupQs = new ArrayList<>();
                    for (TestEventQuestion candidate : skillQuestions) {
                        ParsedQuestion candidateParsed = parseQuestion(candidate.getQuestionText());
                        if (parsedQ.groupId.equals(candidateParsed.groupId)) {
                            groupQs.add(candidate);
                        }
                    }
                    if (groupQs.size() >= 2) {
                        if (!renderedGroups.add(parsedQ.groupId)) {
                            continue;
                        }
                        Integer firstNumObj = groupQs.get(0).getQuestionNumber();
                        Integer lastNumObj = groupQs.get(groupQs.size() - 1).getQuestionNumber();
                        int firstNum = firstNumObj != null ? firstNumObj : qNum;
                        int lastNum = lastNumObj != null ? lastNumObj : firstNum;
                        String prompt = isNonBlank(parsedQ.prompt)
                                ? formatPromptBlanks(parsedQ.prompt)
                                : "Câu " + firstNum + "–" + lastNum + ": Chọn " + groupQs.size() + " đáp án đúng";

                        Paragraph qTitle = new Paragraph();
                        qTitle.setSpacingBefore(4f);
                        qTitle.setSpacingAfter(3f);
                        qTitle.add(new Chunk("Câu " + firstNum + "–" + lastNum + " (Chọn " + groupQs.size() + " đáp án): ", fonts.bold10));
                        qTitle.add(new Chunk(prompt, fonts.regular10));
                        document.add(qTitle);

                        renderOptionsBlock(document, parsedQ, fonts);
                        continue;
                    }
                }

                String promptText = isNonBlank(parsedQ.prompt)
                        ? formatPromptBlanks(parsedQ.prompt)
                        : ("Câu " + qNum + ": ....................");

                Paragraph qLine = new Paragraph();
                qLine.setSpacingBefore(3f);
                qLine.setSpacingAfter(3f);
                qLine.setLeading(14f);
                qLine.add(new Chunk("Câu " + qNum + ". ", fonts.bold10));
                qLine.add(new Chunk(promptText, fonts.regular10));
                document.add(qLine);

                if ("MULTIPLE_CHOICE".equals(parsedQ.type) || "MULTI_SELECT".equals(parsedQ.type)) {
                    renderOptionsBlock(document, parsedQ, fonts);
                } else if ("TFNG".equals(parsedQ.type)) {
                    Paragraph hint = new Paragraph("    Lựa chọn: [  ] TRUE    [  ] FALSE    [  ] NOT GIVEN", fonts.slateRegular9);
                    hint.setSpacingAfter(4f);
                    document.add(hint);
                } else if ("YNNG".equals(parsedQ.type)) {
                    Paragraph hint = new Paragraph("    Lựa chọn: [  ] YES    [  ] NO    [  ] NOT GIVEN", fonts.slateRegular9);
                    hint.setSpacingAfter(4f);
                    document.add(hint);
                }
            }
        }
    }

    private void renderOptionsBlock(Document document, ParsedQuestion parsedQ, FontSet fonts) throws DocumentException {
        List<String> letters = (parsedQ.optionLetters != null && !parsedQ.optionLetters.isEmpty())
                ? parsedQ.optionLetters
                : Arrays.asList("A", "B", "C", "D", "E", "F", "G");

        for (String letter : letters) {
            String optText = parsedQ.options != null ? parsedQ.options.get(letter) : null;
            if (optText == null && Arrays.asList("E", "F", "G").contains(letter)) {
                continue;
            }
            if (optText != null && optText.trim().isEmpty() && !Arrays.asList("A", "B", "C", "D").contains(letter)) {
                continue;
            }
            String line = "    " + letter + ". " + (isNonBlank(optText) ? optText.trim() : "");
            Paragraph optP = new Paragraph(line, fonts.regular9);
            optP.setLeading(13f);
            optP.setSpacingAfter(2f);
            document.add(optP);
        }
    }

    private List<ParsedPassage> parsePassages(String rawText) {
        List<ParsedPassage> result = new ArrayList<>();
        if (!isNonBlank(rawText)) {
            return result;
        }
        String trimmed = rawText.trim();
        if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
            try {
                JsonNode root = objectMapper.readTree(trimmed);
                JsonNode arr = root.get("passages");
                if (arr != null && arr.isArray()) {
                    int idx = 1;
                    for (JsonNode node : arr) {
                        int id = node.has("id") && node.get("id").isInt() ? node.get("id").asInt() : idx;
                        String title = node.hasNonNull("title") ? node.get("title").asText() : ("Passage " + id);
                        String instruction = node.hasNonNull("instruction") ? node.get("instruction").asText() : "";
                        String content = node.hasNonNull("content") ? node.get("content").asText() : "";
                        result.add(new ParsedPassage(id, title, instruction, content));
                        idx++;
                    }
                    return result;
                }
            } catch (Exception ignored) {
                // Fall back to plain legacy text
            }
        }
        result.add(new ParsedPassage(1, "Passage 1", "", rawText));
        return result;
    }

    private ParsedQuestion parseQuestion(String rawText) {
        if (!isNonBlank(rawText)) {
            return new ParsedQuestion("", "FILL_IN_BLANK", new LinkedHashMap<>(), null, null);
        }
        String trimmed = rawText.trim();
        if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
            try {
                JsonNode node = objectMapper.readTree(trimmed);
                if (node.has("prompt") || node.has("type")) {
                    String prompt = node.hasNonNull("prompt") ? node.get("prompt").asText() : "";
                    String type = normalizeQuestionType(node.hasNonNull("type") ? node.get("type").asText() : "");
                    Map<String, String> options = new LinkedHashMap<>();
                    JsonNode optsNode = node.get("options");
                    if (optsNode != null && optsNode.isObject()) {
                        optsNode.fields().forEachRemaining(e -> options.put(e.getKey(), e.getValue().asText("")));
                    }
                    List<String> optionLetters = null;
                    JsonNode lettersNode = node.get("optionLetters");
                    if (lettersNode != null && lettersNode.isArray()) {
                        optionLetters = new ArrayList<>();
                        for (JsonNode ln : lettersNode) {
                            String val = ln.asText("").trim();
                            if (!val.isEmpty()) {
                                optionLetters.add(val);
                            }
                        }
                    }
                    String groupId = node.hasNonNull("groupId") ? node.get("groupId").asText() : null;
                    return new ParsedQuestion(prompt, type, options, optionLetters, groupId);
                }
            } catch (Exception ignored) {
                // Fall back to plain legacy text
            }
        }
        return new ParsedQuestion(rawText, "FILL_IN_BLANK", new LinkedHashMap<>(), null, null);
    }

    private String normalizeQuestionType(String rawType) {
        if (rawType == null) return "FILL_IN_BLANK";
        String upper = rawType.trim().toUpperCase(Locale.ROOT).replaceAll("[\\s/-]+", "_");
        if ("TFNG".equals(upper) || "TRUE_FALSE_NOT_GIVEN".equals(upper)) return "TFNG";
        if ("YNNG".equals(upper) || "YES_NO_NOT_GIVEN".equals(upper)) return "YNNG";
        if ("MULTIPLE_CHOICE".equals(upper) || "MC".equals(upper)) return "MULTIPLE_CHOICE";
        if ("MULTI_SELECT".equals(upper) || "MULTIPLE_SELECT".equals(upper)) return "MULTI_SELECT";
        return "FILL_IN_BLANK";
    }

    private String formatPromptBlanks(String prompt) {
        if (prompt == null) return "";
        Matcher m = BLANK_PLACEHOLDER_PATTERN.matcher(prompt);
        return m.replaceAll("[$1] ....................");
    }

    private PdfPCell buildInfoCell(String headerTitle, String[][] rows, FontSet fonts) {
        PdfPCell cell = new PdfPCell();
        cell.setBackgroundColor(COLOR_SLATE_50);
        cell.setBorderColor(COLOR_SLATE_200);
        cell.setPadding(10f);

        Paragraph h = new Paragraph(headerTitle, fonts.slateBold8);
        h.setSpacingAfter(5f);
        cell.addElement(h);

        for (String[] row : rows) {
            Paragraph p = new Paragraph();
            p.setSpacingAfter(2f);
            p.add(new Chunk(row[0] + " ", fonts.slateRegular9));
            p.add(new Chunk(row[1], fonts.bold9));
            cell.addElement(p);
        }
        return cell;
    }

    private PdfPCell buildScoreCard(
            String label,
            String scoreValue,
            String subLabel,
            Color bg,
            Color textColor,
            Color labelColor,
            FontSet fonts
    ) {
        PdfPCell cell = new PdfPCell();
        cell.setBackgroundColor(bg);
        cell.setBorderColor(COLOR_SLATE_200);
        cell.setPadding(10f);
        cell.setHorizontalAlignment(Element.ALIGN_CENTER);

        Font labelF = new Font(fonts.bfBold, 8.5f, Font.BOLD, labelColor);
        Font scoreF = new Font(fonts.bfBold, 20f, Font.BOLD, textColor);
        Font subF = new Font(fonts.bfRegular, 8.5f, Font.NORMAL, textColor);

        Paragraph p1 = new Paragraph(label, labelF);
        p1.setAlignment(Element.ALIGN_CENTER);
        Paragraph p2 = new Paragraph(scoreValue, scoreF);
        p2.setAlignment(Element.ALIGN_CENTER);
        p2.setSpacingBefore(2f);
        p2.setSpacingAfter(2f);
        Paragraph p3 = new Paragraph(subLabel, subF);
        p3.setAlignment(Element.ALIGN_CENTER);

        cell.addElement(p1);
        cell.addElement(p2);
        cell.addElement(p3);
        return cell;
    }

    private void addTableCell(PdfPTable table, String text, Font font, Color bg, int align) {
        PdfPCell cell = new PdfPCell(new Phrase(text, font));
        cell.setBackgroundColor(bg);
        cell.setBorderColor(COLOR_SLATE_200);
        cell.setPaddingTop(5f);
        cell.setPaddingBottom(5f);
        cell.setPaddingLeft(6f);
        cell.setPaddingRight(6f);
        cell.setHorizontalAlignment(align);
        cell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        table.addCell(cell);
    }

    private boolean isAdminUser(User user) {
        return user != null && ("ROLE_ADMIN".equalsIgnoreCase(user.getRole()) || "ADMIN".equalsIgnoreCase(user.getRole()));
    }

    private boolean isNonBlank(String value) {
        return value != null && !value.trim().isEmpty();
    }

    private String safeText(String value, String fallback) {
        return isNonBlank(value) ? value.trim() : fallback;
    }

    private String toAsciiSlug(String raw, String fallback) {
        if (!isNonBlank(raw)) {
            return fallback;
        }
        String replaced = raw.trim().replace('đ', 'd').replace('Đ', 'D');
        String normalized = Normalizer.normalize(replaced, Normalizer.Form.NFD);
        String noMarks = normalized.replaceAll("\\p{M}+", "");
        String slug = noMarks.replaceAll("[^a-zA-Z0-9]+", "_").replaceAll("^_+|_+$", "");
        return slug.isEmpty() ? fallback : slug;
    }

    private FontSet createFontSet() {
        BaseFont bfRegular = loadClasspathFont(FONT_REGULAR_PATH);
        BaseFont bfBold = loadClasspathFont(FONT_BOLD_PATH);
        BaseFont bfItalic = loadClasspathFont(FONT_ITALIC_PATH);
        BaseFont bfMono = loadClasspathFont(FONT_MONO_PATH);
        return new FontSet(bfRegular, bfBold, bfItalic, bfMono);
    }

    private static final class FontSet {
        final BaseFont bfRegular;
        final BaseFont bfBold;
        final Font bannerTitle;
        final Font bannerSub;
        final Font sectionHeader;
        final Font skillHeader;
        final Font tableHeader;
        final Font regular9;
        final Font regular10;
        final Font bold9;
        final Font bold10;
        final Font italic9;
        final Font italicSlate9;
        final Font slateRegular9;
        final Font slateBold8;
        final Font slateBold9;
        final Font greenBold9;
        final Font redBold9;
        final Font amberBold9;
        final Font purpleBold9;
        final Font monoGreen9;
        final Font monoRed9;
        final Font footer;

        FontSet(BaseFont bfRegular, BaseFont bfBold, BaseFont bfItalic, BaseFont bfMono) {
            this.bfRegular = bfRegular;
            this.bfBold = bfBold;
            this.bannerTitle = new Font(bfBold, 15f, Font.BOLD, Color.WHITE);
            this.bannerSub = new Font(bfRegular, 9.5f, Font.NORMAL, new Color(203, 213, 225));
            this.sectionHeader = new Font(bfBold, 11f, Font.BOLD, COLOR_NAVY);
            this.skillHeader = new Font(bfBold, 11.5f, Font.BOLD, COLOR_BLUE_DARK);
            this.tableHeader = new Font(bfBold, 8.5f, Font.BOLD, Color.WHITE);
            this.regular9 = new Font(bfRegular, 9f, Font.NORMAL, COLOR_NAVY);
            this.regular10 = new Font(bfRegular, 9.5f, Font.NORMAL, COLOR_NAVY);
            this.bold9 = new Font(bfBold, 9f, Font.BOLD, COLOR_NAVY);
            this.bold10 = new Font(bfBold, 9.5f, Font.BOLD, COLOR_NAVY);
            this.italic9 = new Font(bfItalic, 9f, Font.ITALIC, COLOR_SLATE_700);
            this.italicSlate9 = new Font(bfItalic, 9f, Font.ITALIC, COLOR_SLATE_500);
            this.slateRegular9 = new Font(bfRegular, 9f, Font.NORMAL, COLOR_SLATE_500);
            this.slateBold8 = new Font(bfBold, 8f, Font.BOLD, COLOR_SLATE_500);
            this.slateBold9 = new Font(bfBold, 9f, Font.BOLD, COLOR_SLATE_500);
            this.greenBold9 = new Font(bfBold, 9f, Font.BOLD, COLOR_GREEN_TEXT);
            this.redBold9 = new Font(bfBold, 9f, Font.BOLD, COLOR_RED_TEXT);
            this.amberBold9 = new Font(bfBold, 9f, Font.BOLD, COLOR_AMBER_TEXT);
            this.purpleBold9 = new Font(bfBold, 9f, Font.BOLD, COLOR_PURPLE_TEXT);
            this.monoGreen9 = new Font(bfMono, 9f, Font.BOLD, COLOR_GREEN_TEXT);
            this.monoRed9 = new Font(bfMono, 9f, Font.BOLD, COLOR_RED_TEXT);
            this.footer = new Font(bfRegular, 8f, Font.NORMAL, COLOR_SLATE_500);
        }
    }

    private static final class ParsedPassage {
        final int id;
        final String title;
        final String instruction;
        final String content;

        ParsedPassage(int id, String title, String instruction, String content) {
            this.id = id;
            this.title = title;
            this.instruction = instruction;
            this.content = content;
        }
    }

    private static final class ParsedQuestion {
        final String prompt;
        final String type;
        final Map<String, String> options;
        final List<String> optionLetters;
        final String groupId;

        ParsedQuestion(String prompt, String type, Map<String, String> options, List<String> optionLetters, String groupId) {
            this.prompt = prompt;
            this.type = type;
            this.options = options;
            this.optionLetters = optionLetters;
            this.groupId = groupId;
        }
    }
}
