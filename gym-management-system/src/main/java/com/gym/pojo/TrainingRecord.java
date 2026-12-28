package com.gym.pojo;

import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
public class TrainingRecord {

    private Long id;
    private Long memberId;
    private Long coachId;
    private LocalDate recordDate;
    private String trainingContent;
    private Integer durationMinutes;
    private String intensity;
    private String notes;
    private LocalDateTime createdAt;
}
