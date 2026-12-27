package com.gym.controller;

import com.gym.common.ApiResponse;
import com.gym.common.PageResult;
import com.gym.dto.Requests;
import com.gym.service.PaymentService;
import com.gym.vo.PaymentVO;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/admin/payments")
public class AdminPaymentController {

    private final PaymentService service;

    public AdminPaymentController(PaymentService service) {
        this.service = service;
    }

    @GetMapping
    public ApiResponse<PageResult<PaymentVO>> list(@RequestParam(required = false) String keyword,
                                                   @RequestParam(required = false) String status,
                                                   @RequestParam(required = false) String method,
                                                   @RequestParam(required = false) Integer page,
                                                   @RequestParam(required = false) Integer pageSize) {
        return ApiResponse.ok(service.listPayments(keyword, status, method, page, pageSize));
    }

    @GetMapping("/stats")
    public ApiResponse<Map<String, Object>> stats() {
        return ApiResponse.ok(service.paymentStats());
    }

    @PostMapping
    public ApiResponse<PaymentVO> create(@RequestBody Requests.PaymentCreateRequest request) {
        return ApiResponse.ok(service.createPayment(request));
    }

    @PostMapping("/{id}/confirm")
    public ApiResponse<PaymentVO> confirm(@PathVariable Long id, @RequestBody Requests.ConfirmPaymentRequest request) {
        return ApiResponse.ok(service.confirmPayment(id, request == null ? null : request.paymentMethod()));
    }

    @PostMapping("/{id}/cancel")
    public ApiResponse<PaymentVO> cancel(@PathVariable Long id) {
        return ApiResponse.ok(service.cancelPayment(id));
    }

    @PostMapping("/{id}/refund")
    public ApiResponse<PaymentVO> refund(@PathVariable Long id) {
        return ApiResponse.ok(service.refundPayment(id));
    }
}
