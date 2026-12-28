package com.gym.pojo;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
public class MemberCard {

    private Long id;
    private String cardNo;
    private Long memberId;
    private Long planId;
    private String planName;
    private String cardType;
    private LocalDate startDate;
    private LocalDate endDate;
    private Integer totalSessions;
    private Integer remainingSessions;
    private String status;
    private BigDecimal paidAmount;
    private String sourceOrderNo;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
