package com.gym.service;

import com.gym.common.PageResult;
import com.gym.dto.Requests;
import com.gym.vo.PaymentVO;

import java.util.Map;

/**
 * 缴费订单与模拟支付：管理员端 + 会员端。
 */
public interface PaymentService {

    PageResult<PaymentVO> listPayments(String keyword, String status, String method, Integer page, Integer pageSize);

    Map<String, Object> paymentStats();

    PaymentVO createPayment(Requests.PaymentCreateRequest request);

    PaymentVO confirmPayment(Long id, String paymentMethod);

    PaymentVO cancelPayment(Long id);

    PaymentVO refundPayment(Long id);

    PageResult<PaymentVO> listMemberPayments(Long memberId, String status, Integer page, Integer pageSize);

    PaymentVO createMemberPayment(Long memberId, Long planId);

    PaymentVO payMemberPayment(Long memberId, Long id, String paymentMethod);

    PaymentVO cancelMemberPayment(Long memberId, Long id);
}
