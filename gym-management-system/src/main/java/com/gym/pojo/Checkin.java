package com.gym.pojo;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class Checkin {

    private Long id;
    private Long memberId;
    private Long venueId;
    private LocalDateTime checkinTime;
    private Integer durationMinutes;
    private String intensity;
    private Integer calories;
    private String checkinType;
    private String note;
    private LocalDateTime createdAt;
}
