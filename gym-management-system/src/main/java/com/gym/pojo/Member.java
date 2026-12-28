package com.gym.pojo;

import lombok.Data;
import lombok.ToString;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
public class Member {

    private Long id;
    private String memberNo;
    private String username;
    @ToString.Exclude
    private String passwordHash;
    private String name;
    private String gender;
    private Integer age;
    private BigDecimal heightCm;
    private BigDecimal weightKg;
    private String phone;
    private String email;
    private String status;
    private LocalDate joinedAt;
    private String emergencyContact;
    private String notes;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
