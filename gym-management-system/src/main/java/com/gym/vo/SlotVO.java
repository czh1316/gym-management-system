package com.gym.vo;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class SlotVO {

    private Long id;
    private Long coachId;
    private LocalDateTime startTime;
    private LocalDateTime endTime;
    private String status;
    private String note;
    private String memberName;
    private Long bookingId;
}
