package com.gym.mapper;

import com.gym.pojo.PaymentOrder;
import com.gym.vo.PaymentVO;
import org.apache.ibatis.annotations.Param;

import java.util.List;
import java.util.Map;

public interface PaymentMapper {

    List<PaymentVO> findPayments(Map<String, Object> q);

    long countPayments(Map<String, Object> q);

    PaymentVO findPaymentVO(@Param("id") Long id);

    PaymentOrder findById(@Param("id") Long id);

    PaymentOrder findByIdForUpdate(@Param("id") Long id);

    int insert(PaymentOrder order);

    int markPaid(@Param("id") Long id, @Param("paymentMethod") String paymentMethod,
                 @Param("transactionNo") String transactionNo);

    int updateCardId(@Param("id") Long id, @Param("cardId") Long cardId);

    int updateStatus(@Param("id") Long id, @Param("status") String status);

    int cancelPending(@Param("id") Long id);

    int countByOrderNo(@Param("orderNo") String orderNo);

    Map<String, Object> stats();
}
