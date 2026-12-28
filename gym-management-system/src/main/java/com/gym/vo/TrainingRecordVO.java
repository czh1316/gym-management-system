package com.gym.vo;

import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
public class TrainingRecordVO {

    private Long id;
    private Long memberId;
    private String memberName;
    private String memberNo;
    private Long coachId;
    private String coachName;
    private LocalDate recordDate;
    private String trainingContent;
    private Integer durationMinutes;
    private String intensity;
    private String notes;
    private LocalDateTime createdAt;
}
