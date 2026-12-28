package com.gym.pojo;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class FitnessClass {

    private Long id;
    private String classNo;
    private String name;
    private String category;
    private Long coachId;
    private Long venueId;
    private LocalDateTime startTime;
    private LocalDateTime endTime;
    private Integer capacity;
    private Integer bookedCount;
    private Integer calories;
    private String difficulty;
    private String description;
    private String status;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
