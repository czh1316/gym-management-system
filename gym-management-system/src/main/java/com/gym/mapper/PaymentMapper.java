package com.gym.mapper;

import com.gym.pojo.PaymentOrder;
import com.gym.vo.PaymentVO;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;
import java.util.Map;

public interface PaymentMapper {

    List<PaymentVO> findPayments(Map<String, Object> q);

    long countPayments(Map<String, Object> q);

    PaymentVO findPaymentVO(@Param("id") Long id);

    @Select("SELECT * FROM payment_order WHERE id = #{id}")
    PaymentOrder findById(@Param("id") Long id);

    @Select("SELECT * FROM payment_order WHERE id = #{id} FOR UPDATE")
    PaymentOrder findByIdForUpdate(@Param("id") Long id);

    int insert(PaymentOrder order);

    int markPaid(@Param("id") Long id, @Param("paymentMethod") String paymentMethod,
                 @Param("transactionNo") String transactionNo);

    @Update("UPDATE payment_order SET card_id = #{cardId}, updated_at = NOW() WHERE id = #{id}")
    int updateCardId(@Param("id") Long id, @Param("cardId") Long cardId);

    @Update("UPDATE payment_order SET status = #{status}, updated_at = NOW() WHERE id = #{id}")
    int updateStatus(@Param("id") Long id, @Param("status") String status);

    @Update("UPDATE payment_order SET status = 'CANCELLED', updated_at = NOW() WHERE id = #{id} AND status = 'PENDING'")
    int cancelPending(@Param("id") Long id);

    @Select("SELECT COUNT(*) FROM payment_order WHERE order_no = #{orderNo}")
    int countByOrderNo(@Param("orderNo") String orderNo);

    Map<String, Object> stats();
}
