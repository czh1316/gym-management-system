package com.gym.pojo;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class CoachBooking {

    private Long id;
    private String bookingNo;
    private Long memberId;
    private Long coachId;
    private Long slotId;
    private LocalDateTime startTime;
    private LocalDateTime endTime;
    private String focus;
    private String note;
    private String status;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
