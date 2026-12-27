package com.gym.service;

import com.gym.common.PageResult;
import com.gym.dto.Requests;
import com.gym.vo.ExpenseVO;

import java.util.Map;

public interface AdminFinanceService {

    Map<String, Object> summary();

    PageResult<ExpenseVO> listExpenses(String keyword, String category, String month, Integer page, Integer pageSize);

    ExpenseVO createExpense(Requests.ExpenseRequest request, String createdBy);

    void deleteExpense(Long id);
}
