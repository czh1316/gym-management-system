package com.gym.pojo;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
public class MembershipPlan {

    private Long id;
    private String name;
    private String cardType;
    private BigDecimal price;
    private Integer durationDays;
    private Integer totalSessions;
    private String description;
    private String benefits;
    private String color;
    private String tag;
    private Boolean recommended;
    private String status;
    private Integer sortOrder;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
