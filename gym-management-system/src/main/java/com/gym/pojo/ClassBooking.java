package com.gym.pojo;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class ClassBooking {

    private Long id;
    private String bookingNo;
    private Long classId;
    private Long memberId;
    private String status;
    private LocalDateTime bookedAt;
    private LocalDateTime cancelledAt;
    private LocalDateTime createdAt;
}
