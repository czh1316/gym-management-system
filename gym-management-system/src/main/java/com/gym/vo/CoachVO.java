package com.gym.vo;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
public class CoachVO {

    private Long id;
    private String coachNo;
    private String username;
    private String name;
    private String gender;
    private String phone;
    private String email;
    private String specialty;
    private String title;
    private Integer yearsExperience;
    private BigDecimal hourlyRate;
    private String bio;
    private String status;
    private LocalDate hireDate;
    private Long studentCount;
    private Long upcomingSessions;
    private LocalDateTime createdAt;
}
