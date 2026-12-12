package com.ielts.lms.booking.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
@Slf4j
public class ExamAutoFinalizeScheduler {

    private final TestEventExamService examService;

    @Scheduled(fixedDelay = 60000, initialDelay = 30000)
    public void finalizeExpiredExams() {
        int count = examService.autoFinalizeAllExpiredExams();
        if (count > 0) {
            log.info("Auto-finalized {} expired unsubmitted exam registration(s)", count);
        }
    }
}
