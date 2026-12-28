package com.gym.vo;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class ClassVO {

    private Long id;
    private String classNo;
    private String name;
    private String category;
    private Long coachId;
    private String coachName;
    private Long venueId;
    private String venueName;
    private LocalDateTime startTime;
    private LocalDateTime endTime;
    private Integer capacity;
    private Integer bookedCount;
    private Integer availableSeats;
    private Integer calories;
    private String difficulty;
    private String description;
    private String status;
    private LocalDateTime createdAt;
}
