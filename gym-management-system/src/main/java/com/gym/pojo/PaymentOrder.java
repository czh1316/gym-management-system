package com.gym.pojo;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
public class PaymentOrder {

    private Long id;
    private String orderNo;
    private Long memberId;
    private Long planId;
    private String planName;
    private BigDecimal amount;
    private String paymentMethod;
    private String status;
    private String transactionNo;
    private Long cardId;
    private String remark;
    private LocalDateTime paidAt;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
