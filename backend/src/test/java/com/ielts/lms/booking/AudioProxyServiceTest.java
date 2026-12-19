package com.ielts.lms.booking;

import com.ielts.lms.booking.service.AudioProxyService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

import static org.junit.jupiter.api.Assertions.*;

public class AudioProxyServiceTest {

    private final AudioProxyService audioProxyService = new AudioProxyService();

    @Test
    @DisplayName("1. Chuẩn hóa URL Audio Google Drive và URL trực tiếp")
    void testResolveAudioUrl() {
        assertNull(audioProxyService.resolveAudioUrl(null));
        assertNull(audioProxyService.resolveAudioUrl("   "));

        assertEquals(
                "https://drive.google.com/uc?export=download&confirm=t&id=1AbCdEfGhIjKlMnOp",
                audioProxyService.resolveAudioUrl("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing")
        );
        assertEquals(
                "https://drive.google.com/uc?export=download&confirm=t&id=9XyZ_123-abc",
                audioProxyService.resolveAudioUrl("https://drive.google.com/open?id=9XyZ_123-abc")
        );
        assertEquals(
                "https://cdn.example.com/audio/listening-part1.mp3",
                audioProxyService.resolveAudioUrl("  https://cdn.example.com/audio/listening-part1.mp3  ")
        );
    }

    @Test
    @DisplayName("2. Kiểm tra SSRF guard chặn localhost, private IP, link-local metadata, non-HTTP và cho phép public IP")
    void testIsSafePublicHttpUrl() {
        assertFalse(audioProxyService.isSafePublicHttpUrl(null));
        assertFalse(audioProxyService.isSafePublicHttpUrl(""));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://127.0.0.1/test"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://localhost:8080/test"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://169.254.169.254/latest"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://metadata.google.internal/computeMetadata/v1/"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://192.168.1.5/audio.mp3"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://10.0.0.1/audio.mp3"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://100.64.0.1/audio.mp3"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://0.0.0.0/audio.mp3"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://[::1]/audio.mp3"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://[fd00:ec2::254]/latest"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://[fc00::1]/a.mp3"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("http://server.local/audio.mp3"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("file:///etc/passwd"));
        assertFalse(audioProxyService.isSafePublicHttpUrl("ftp://8.8.8.8/audio.mp3"));

        // Literal public IP kiểm tra được ngay cả trong môi trường offline không có DNS
        assertTrue(audioProxyService.isSafePublicHttpUrl("https://8.8.8.8/audio.mp3"));
    }

    @Test
    @DisplayName("3. Proxy từ chối 400 Bad Request với URL không an toàn hoặc Range header sai định dạng")
    void testProxyAudioStreamRejectsUnsafeInputs() {
        ResponseEntity<Resource> loopbackResp = audioProxyService.proxyAudioStream("http://127.0.0.1/test.mp3", null);
        assertEquals(HttpStatus.BAD_REQUEST, loopbackResp.getStatusCode());

        ResponseEntity<Resource> metadataResp = audioProxyService.proxyAudioStream("http://169.254.169.254/latest", null);
        assertEquals(HttpStatus.BAD_REQUEST, metadataResp.getStatusCode());

        ResponseEntity<Resource> fileResp = audioProxyService.proxyAudioStream("file:///etc/passwd", null);
        assertEquals(HttpStatus.BAD_REQUEST, fileResp.getStatusCode());

        ResponseEntity<Resource> badRangeResp = audioProxyService.proxyAudioStream("https://8.8.8.8/audio.mp3", "bytes=abc-def");
        assertEquals(HttpStatus.BAD_REQUEST, badRangeResp.getStatusCode());
    }

    @Test
    @DisplayName("4. Proxy overload attachment=true vẫn giữ nguyên bảo vệ SSRF")
    void testProxyAudioStreamAttachmentRejectsSsrfUrls() {
        ResponseEntity<Resource> loopbackResp = audioProxyService.proxyAudioStream(
                "http://127.0.0.1/secret.mp3", null, true, "Audio_Test");
        assertEquals(HttpStatus.BAD_REQUEST, loopbackResp.getStatusCode());

        ResponseEntity<Resource> privateIpResp = audioProxyService.proxyAudioStream(
                "http://192.168.1.10/secret.mp3", null, true, "Audio_Test");
        assertEquals(HttpStatus.BAD_REQUEST, privateIpResp.getStatusCode());

        ResponseEntity<Resource> metadataResp = audioProxyService.proxyAudioStream(
                "http://169.254.169.254/latest/meta-data", null, true, "Audio_Test");
        assertEquals(HttpStatus.BAD_REQUEST, metadataResp.getStatusCode());

        ResponseEntity<Resource> fileResp = audioProxyService.proxyAudioStream(
                "file:///etc/passwd", null, true, "Audio_Test");
        assertEquals(HttpStatus.BAD_REQUEST, fileResp.getStatusCode());
    }

    @Test
    @DisplayName("5. Sanitize tên file audio an toàn trước CRLF, dấu ngoặc, path traversal, tiếng Việt và ánh xạ MIME extension")
    void testSanitizeAndResolveAttachmentFilename() {
        assertEquals("Audio_IELTS", audioProxyService.sanitizeAudioFilename(null));
        assertEquals("Audio_IELTS", audioProxyService.sanitizeAudioFilename("   "));
        assertEquals("Audio_IELTS", audioProxyService.sanitizeAudioFilename("... ___ ..."));

        String crlfAndQuote = "Audio\r\nSet-Cookie: evil=1\"test";
        String sanitizedCrlf = audioProxyService.sanitizeAudioFilename(crlfAndQuote);
        assertFalse(sanitizedCrlf.contains("\r"));
        assertFalse(sanitizedCrlf.contains("\n"));
        assertFalse(sanitizedCrlf.contains("\""));
        assertEquals("Audio_Set-Cookie_evil_1_test", sanitizedCrlf);

        String traversal = "../../etc\\passwd";
        String sanitizedTraversal = audioProxyService.sanitizeAudioFilename(traversal);
        assertFalse(sanitizedTraversal.contains(".."));
        assertFalse(sanitizedTraversal.contains("/"));
        assertFalse(sanitizedTraversal.contains("\\"));
        assertEquals("etc_passwd", sanitizedTraversal);

        assertEquals(
                "De_thi_Listening_Thang_12.mp3",
                audioProxyService.resolveAttachmentFilename("Đề thi Listening Tháng 12", MediaType.parseMediaType("audio/mpeg"))
        );
        assertEquals("Audio_IELTS.mp3", audioProxyService.resolveAttachmentFilename(null, MediaType.parseMediaType("audio/mpeg")));
        assertEquals("Audio_IELTS.mp3", audioProxyService.resolveAttachmentFilename("  ", null));
        assertEquals("Test.wav", audioProxyService.resolveAttachmentFilename("Test", MediaType.parseMediaType("audio/wav")));
        assertEquals("Test.wav", audioProxyService.resolveAttachmentFilename("Test", MediaType.parseMediaType("audio/x-wav")));
        assertEquals("Test.m4a", audioProxyService.resolveAttachmentFilename("Test", MediaType.parseMediaType("audio/mp4")));
        assertEquals("Test.m4a", audioProxyService.resolveAttachmentFilename("Test", MediaType.parseMediaType("audio/x-m4a")));
        assertEquals("Test.ogg", audioProxyService.resolveAttachmentFilename("Test", MediaType.parseMediaType("audio/ogg")));
        assertEquals("Test.aac", audioProxyService.resolveAttachmentFilename("Test", MediaType.parseMediaType("audio/aac")));
        assertEquals("Test.flac", audioProxyService.resolveAttachmentFilename("Test", MediaType.parseMediaType("audio/flac")));
        assertEquals("Existing.m4a", audioProxyService.resolveAttachmentFilename("Existing.m4a", MediaType.parseMediaType("audio/mpeg")));
    }

    @Test
    @DisplayName("6. Header builder thiết lập Cache-Control: no-store và Content-Disposition: attachment cho chế độ tải về")
    void testApplyAudioResponseHeadersAttachmentAndInline() {
        HttpHeaders attachmentHeaders = new HttpHeaders();
        audioProxyService.applyAudioResponseHeaders(
                attachmentHeaders,
                MediaType.parseMediaType("audio/mpeg"),
                true,
                "Đề thi\r\n\"Listening\""
        );
        assertEquals("audio/mpeg", String.valueOf(attachmentHeaders.getContentType()));
        assertEquals("bytes", attachmentHeaders.getFirst("Accept-Ranges"));
        assertEquals("no-store", attachmentHeaders.getCacheControl());
        assertEquals(
                "attachment; filename=\"De_thi_Listening.mp3\"",
                attachmentHeaders.getFirst(HttpHeaders.CONTENT_DISPOSITION)
        );

        HttpHeaders inlineHeaders = new HttpHeaders();
        audioProxyService.applyAudioResponseHeaders(
                inlineHeaders,
                MediaType.parseMediaType("audio/mpeg"),
                false,
                "Ignored"
        );
        assertEquals("max-age=3600, public", inlineHeaders.getCacheControl());
        assertEquals("inline", inlineHeaders.getFirst(HttpHeaders.CONTENT_DISPOSITION));
    }
}
