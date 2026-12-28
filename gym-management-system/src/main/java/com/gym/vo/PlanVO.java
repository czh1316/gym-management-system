package com.gym.vo;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

@Data
public class PlanVO {

    private Long id;
    private String name;
    private String cardType;
    private BigDecimal price;
    private Integer durationDays;
    private Integer totalSessions;
    private String description;
    private List<String> benefits;
    private String color;
    private String tag;
    private Boolean recommended;
    private String status;
    private Integer sortOrder;
    private Long issuedCount;
    private LocalDateTime createdAt;
}
