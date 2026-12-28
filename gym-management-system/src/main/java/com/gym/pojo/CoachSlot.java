package com.gym.pojo;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class CoachSlot {

    private Long id;
    private Long coachId;
    private LocalDateTime startTime;
    private LocalDateTime endTime;
    private String status;
    private String note;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
