package com.gym.vo;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
public class MemberCardVO {

    private Long id;
    private String cardNo;
    private Long memberId;
    private String memberName;
    private String memberNo;
    private Long planId;
    private String planName;
    private String cardType;
    private LocalDate startDate;
    private LocalDate endDate;
    private Integer totalSessions;
    private Integer remainingSessions;
    private Integer usedSessions;
    private String status;
    private BigDecimal paidAmount;
    private String sourceOrderNo;
    private LocalDateTime createdAt;
}
