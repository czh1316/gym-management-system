package com.gym.vo;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
public class ExpenseVO {

    private Long id;
    private String category;
    private BigDecimal amount;
    private LocalDate expenseDate;
    private String description;
    private String createdBy;
    private LocalDateTime createdAt;
}
