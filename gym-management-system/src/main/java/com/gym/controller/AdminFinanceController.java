package com.gym.controller;

import com.gym.common.ApiResponse;
import com.gym.common.PageResult;
import com.gym.common.SessionUser;
import com.gym.dto.Requests;
import com.gym.service.AdminFinanceService;
import com.gym.vo.ExpenseVO;
import jakarta.servlet.http.HttpSession;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/admin/finance")
public class AdminFinanceController {

    private final AdminFinanceService service;

    public AdminFinanceController(AdminFinanceService service) {
        this.service = service;
    }

    @GetMapping("/summary")
    public ApiResponse<Map<String, Object>> summary() {
        return ApiResponse.ok(service.summary());
    }

    @GetMapping("/expenses")
    public ApiResponse<PageResult<ExpenseVO>> listExpenses(@RequestParam(required = false) String keyword,
                                                           @RequestParam(required = false) String category,
                                                           @RequestParam(required = false) String month,
                                                           @RequestParam(required = false) Integer page,
                                                           @RequestParam(required = false) Integer pageSize) {
        return ApiResponse.ok(service.listExpenses(keyword, category, month, page, pageSize));
    }

    @PostMapping("/expenses")
    public ApiResponse<ExpenseVO> createExpense(@RequestBody Requests.ExpenseRequest request, HttpSession session) {
        String createdBy = SessionUser.get(session).getName();
        return ApiResponse.ok(service.createExpense(request, createdBy));
    }

    @DeleteMapping("/expenses/{id}")
    public ApiResponse<Void> deleteExpense(@PathVariable Long id) {
        service.deleteExpense(id);
        return ApiResponse.ok();
    }
}
