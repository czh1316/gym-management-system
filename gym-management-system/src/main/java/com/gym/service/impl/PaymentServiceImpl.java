package com.gym.service.impl;

import com.gym.common.BusinessException;
import com.gym.common.PageResult;
import com.gym.common.Params;
import com.gym.common.Rules;
import com.gym.dto.Requests;
import com.gym.mapper.CardMapper;
import com.gym.mapper.MemberMapper;
import com.gym.mapper.PaymentMapper;
import com.gym.pojo.Member;
import com.gym.pojo.MemberCard;
import com.gym.pojo.MembershipPlan;
import com.gym.pojo.PaymentOrder;
import com.gym.service.PaymentService;
import com.gym.vo.PaymentVO;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;

/**
 * 缴费与模拟支付：下单、确认、取消、退款、开卡；会员端模拟支付幂等。
 */
@Service
public class PaymentServiceImpl implements PaymentService {

    private static final DateTimeFormatter TS = DateTimeFormatter.ofPattern("yyyyMMddHHmmss");

    private final PaymentMapper paymentMapper;
    private final CardMapper cardMapper;
    private final MemberMapper memberMapper;

    public PaymentServiceImpl(PaymentMapper paymentMapper, CardMapper cardMapper, MemberMapper memberMapper) {
        this.paymentMapper = paymentMapper;
        this.cardMapper = cardMapper;
        this.memberMapper = memberMapper;
    }

    // ==================== 管理员端 ====================

    @Override
    public PageResult<PaymentVO> listPayments(String keyword, String status, String method, Integer page, Integer pageSize) {
        int p = Params.page(page);
        int ps = Params.pageSize(pageSize, 10);
        Map<String, Object> q = new HashMap<>();
        q.put("keyword", Params.trimToNull(keyword));
        q.put("status", Params.trimToNull(status));
        q.put("method", Params.trimToNull(method));
        q.put("offset", Params.offset(p, ps));
        q.put("pageSize", ps);
        List<PaymentVO> items = paymentMapper.findPayments(q);
        long total = paymentMapper.countPayments(q);
        return new PageResult<>(items, total, p, ps);
    }

    @Override
    public Map<String, Object> paymentStats() {
        return paymentMapper.stats();
    }

    @Override
    @Transactional
    public PaymentVO createPayment(Requests.PaymentCreateRequest request) {
        if (request == null) {
            throw BusinessException.badRequest("请求参数不能为空");
        }
        Long memberId = request.memberId();
        Long planId = request.planId();
        if (memberId == null) {
            throw BusinessException.badRequest("请选择会员");
        }
        if (planId == null) {
            throw BusinessException.badRequest("请选择会员卡套餐");
        }
        Member member = memberMapper.findById(memberId);
        if (member == null) {
            throw BusinessException.notFound("会员不存在");
        }
        MembershipPlan plan = cardMapper.findPlanById(planId);
        if (plan == null) {
            throw BusinessException.notFound("会员卡套餐不存在");
        }
        if (!"ACTIVE".equals(plan.getStatus())) {
            throw BusinessException.badRequest("该卡种已停用，无法办理");
        }
        String method = Params.trimToNull(request.paymentMethod());
        if (method != null && !Rules.PAYMENT_METHODS.contains(method)) {
            throw BusinessException.badRequest("支付方式不正确，可选值：WECHAT、ALIPAY、BANK_CARD、CASH");
        }
        String remark = Params.optionalText(request.remark());
        if (remark != null && remark.length() > 255) {
            throw BusinessException.badRequest("备注不能超过 255 个字符");
        }
        PaymentOrder order = new PaymentOrder();
        order.setOrderNo(generateOrderNo());
        order.setMemberId(memberId);
        order.setPlanId(planId);
        order.setPlanName(plan.getName());
        order.setAmount(Rules.money(plan.getPrice()));
        order.setRemark(remark);
        if (method != null) {
            order.setStatus("PAID");
            order.setPaymentMethod(method);
            order.setTransactionNo(generateTransactionNo("OFF"));
            order.setPaidAt(LocalDateTime.now());
        } else {
            order.setStatus("PENDING");
        }
        paymentMapper.insert(order);
        if (method != null) {
            MembershipPlan freshPlan = cardMapper.findPlanById(planId);
            openCard(order, freshPlan);
        }
        return paymentMapper.findPaymentVO(order.getId());
    }

    @Override
    @Transactional
    public PaymentVO confirmPayment(Long id, String paymentMethod) {
        PaymentOrder order = paymentMapper.findByIdForUpdate(id);
        if (order == null) {
            throw BusinessException.notFound("订单不存在");
        }
        if (!"PENDING".equals(order.getStatus())) {
            throw BusinessException.conflict("仅待支付订单可确认收款，当前状态不可确认");
        }
        String method = Params.requireText(paymentMethod, "支付方式");
        if (!Rules.PAYMENT_METHODS.contains(method)) {
            throw BusinessException.badRequest("支付方式不正确，可选值：WECHAT、ALIPAY、BANK_CARD、CASH");
        }
        paymentMapper.markPaid(id, method, generateTransactionNo("OFF"));
        openCardForOrder(order);
        return paymentMapper.findPaymentVO(id);
    }

    @Override
    @Transactional
    public PaymentVO cancelPayment(Long id) {
        PaymentOrder order = paymentMapper.findByIdForUpdate(id);
        if (order == null) {
            throw BusinessException.notFound("订单不存在");
        }
        if (!"PENDING".equals(order.getStatus())) {
            throw BusinessException.conflict("仅待支付订单可取消，当前状态不可取消");
        }
        paymentMapper.cancelPending(id);
        return paymentMapper.findPaymentVO(id);
    }

    @Override
    @Transactional
    public PaymentVO refundPayment(Long id) {
        PaymentOrder order = paymentMapper.findByIdForUpdate(id);
        if (order == null) {
            throw BusinessException.notFound("订单不存在");
        }
        if (!"PAID".equals(order.getStatus())) {
            throw BusinessException.conflict("仅已支付订单可退款，当前状态不可退款");
        }
        paymentMapper.updateStatus(id, "REFUNDED");
        if (order.getCardId() != null) {
            cardMapper.updateCardStatus(order.getCardId(), "REFUNDED");
        } else {
            cardMapper.updateCardStatusByOrder(order.getOrderNo(), "REFUNDED");
        }
        return paymentMapper.findPaymentVO(id);
    }

    // ==================== 会员端 ====================

    @Override
    public PageResult<PaymentVO> listMemberPayments(Long memberId, String status, Integer page, Integer pageSize) {
        int p = Params.page(page);
        int ps = Params.pageSize(pageSize, 10);
        Map<String, Object> q = new HashMap<>();
        q.put("memberId", memberId);
        q.put("status", Params.trimToNull(status));
        q.put("offset", Params.offset(p, ps));
        q.put("pageSize", ps);
        List<PaymentVO> items = paymentMapper.findPayments(q);
        long total = paymentMapper.countPayments(q);
        return new PageResult<>(items, total, p, ps);
    }

    @Override
    @Transactional
    public PaymentVO createMemberPayment(Long memberId, Long planId) {
        if (planId == null) {
            throw BusinessException.badRequest("请选择会员卡套餐");
        }
        Member member = memberMapper.findById(memberId);
        if (member == null) {
            throw BusinessException.notFound("会员不存在");
        }
        if ("FROZEN".equals(member.getStatus())) {
            throw BusinessException.badRequest("账号已冻结，请联系管理员");
        }
        MembershipPlan plan = cardMapper.findPlanById(planId);
        if (plan == null) {
            throw BusinessException.notFound("会员卡套餐不存在");
        }
        if (!"ACTIVE".equals(plan.getStatus())) {
            throw BusinessException.badRequest("该卡种已停用，暂不可购买");
        }
        PaymentOrder order = new PaymentOrder();
        order.setOrderNo(generateOrderNo());
        order.setMemberId(memberId);
        order.setPlanId(planId);
        order.setPlanName(plan.getName());
        order.setAmount(Rules.money(plan.getPrice()));
        order.setStatus("PENDING");
        order.setRemark("会员线上待支付");
        paymentMapper.insert(order);
        return paymentMapper.findPaymentVO(order.getId());
    }

    @Override
    @Transactional
    public PaymentVO payMemberPayment(Long memberId, Long id, String paymentMethod) {
        PaymentOrder order = paymentMapper.findByIdForUpdate(id);
        if (order == null) {
            throw BusinessException.notFound("订单不存在");
        }
        if (!order.getMemberId().equals(memberId)) {
            throw BusinessException.forbidden("无权操作该订单");
        }
        if ("PAID".equals(order.getStatus())) {
            // 幂等：已支付订单直接返回，不重复开卡
            return paymentMapper.findPaymentVO(id);
        }
        if (!"PENDING".equals(order.getStatus())) {
            throw BusinessException.conflict("该订单当前状态不可支付");
        }
        String method = Params.requireText(paymentMethod, "支付方式");
        if (!Rules.MEMBER_PAY_METHODS.contains(method)) {
            throw BusinessException.badRequest("支付方式仅支持 WECHAT、ALIPAY 或 BANK_CARD");
        }
        Member member = memberMapper.findById(memberId);
        if (member == null) {
            throw BusinessException.notFound("会员不存在");
        }
        if ("FROZEN".equals(member.getStatus())) {
            throw BusinessException.badRequest("账号已冻结，请联系管理员");
        }
        paymentMapper.markPaid(id, method, generateTransactionNo("SIM"));
        openCardForOrder(order);
        return paymentMapper.findPaymentVO(id);
    }

    @Override
    @Transactional
    public PaymentVO cancelMemberPayment(Long memberId, Long id) {
        PaymentOrder order = paymentMapper.findByIdForUpdate(id);
        if (order == null) {
            throw BusinessException.notFound("订单不存在");
        }
        if (!order.getMemberId().equals(memberId)) {
            throw BusinessException.forbidden("无权操作该订单");
        }
        if (!"PENDING".equals(order.getStatus())) {
            throw BusinessException.conflict("仅待支付订单可取消，当前状态不可取消");
        }
        paymentMapper.cancelPending(id);
        return paymentMapper.findPaymentVO(id);
    }

    // ==================== 开卡与单号 ====================

    private void openCardForOrder(PaymentOrder order) {
        MembershipPlan plan = cardMapper.findPlanById(order.getPlanId());
        if (plan == null) {
            throw BusinessException.conflict("订单关联的会员卡套餐已不存在，无法开卡");
        }
        openCard(order, plan);
    }

    /**
     * 开卡规则：card_no = "MC" + orderNo 去掉 "PAY"；start_date=今天；end_date=今天+durationDays；
     * DURATION 次数为 NULL；SESSION 总次数/剩余次数=套餐次数；status=ACTIVE；paid_amount=订单金额。
     */
    private void openCard(PaymentOrder order, MembershipPlan plan) {
        if (order.getCardId() != null) {
            return;
        }
        LocalDate today = LocalDate.now();
        MemberCard card = new MemberCard();
        String orderNo = order.getOrderNo();
        card.setCardNo("MC" + (orderNo.startsWith("PAY") ? orderNo.substring(3) : orderNo));
        card.setMemberId(order.getMemberId());
        card.setPlanId(plan.getId());
        card.setPlanName(plan.getName());
        card.setCardType(plan.getCardType());
        card.setStartDate(today);
        card.setEndDate(today.plusDays(plan.getDurationDays()));
        if ("SESSION".equals(plan.getCardType())) {
            card.setTotalSessions(plan.getTotalSessions());
            card.setRemainingSessions(plan.getTotalSessions());
        } else {
            card.setTotalSessions(null);
            card.setRemainingSessions(null);
        }
        card.setStatus("ACTIVE");
        card.setPaidAmount(Rules.money(order.getAmount()));
        card.setSourceOrderNo(orderNo);
        cardMapper.insertCard(card);
        paymentMapper.updateCardId(order.getId(), card.getId());
        order.setCardId(card.getId());
    }

    private String generateOrderNo() {
        for (int i = 0; i < 20; i++) {
            String no = "PAY" + LocalDateTime.now().format(TS) + String.format("%04d", ThreadLocalRandom.current().nextInt(10000));
            if (paymentMapper.countByOrderNo(no) == 0) {
                return no;
            }
        }
        throw new BusinessException(500, "生成订单号失败，请稍后重试");
    }

    private String generateTransactionNo(String prefix) {
        return prefix + LocalDateTime.now().format(TS) + String.format("%04d", ThreadLocalRandom.current().nextInt(10000));
    }
}
