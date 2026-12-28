package com.gym.vo;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
public class PaymentVO {

    private Long id;
    private String orderNo;
    private Long memberId;
    private String memberName;
    private String memberNo;
    private Long planId;
    private String planName;
    private Long cardId;
    private String cardNo;
    private BigDecimal amount;
    private String paymentMethod;
    private String status;
    private String transactionNo;
    private String remark;
    private LocalDateTime paidAt;
    private LocalDateTime createdAt;
}
