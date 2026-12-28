package com.gym.pojo;

import lombok.Data;
import lombok.ToString;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
public class Coach {

    private Long id;
    private String coachNo;
    private String username;
    @ToString.Exclude
    private String passwordHash;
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
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
