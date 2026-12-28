package com.gym.vo;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
public class MemberVO {

    private Long id;
    private String memberNo;
    private String username;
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
    private String activeCardName;
    private LocalDate cardExpireDate;
    private Integer remainingSessions;
    private Long totalCheckins;
    private LocalDateTime createdAt;
}
