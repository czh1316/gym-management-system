package com.gym.service.impl;

import com.gym.common.BusinessException;
import com.gym.common.PageResult;
import com.gym.common.Params;
import com.gym.common.Rules;
import com.gym.dto.Requests;
import com.gym.mapper.FinanceMapper;
import com.gym.pojo.ExpenseRecord;
import com.gym.service.AdminFinanceService;
import com.gym.vo.ExpenseVO;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * 管理员：收支管理（月度汇总、支出记录）。
 */
@Service
public class AdminFinanceServiceImpl implements AdminFinanceService {

    private static final Pattern MONTH_PATTERN = Pattern.compile("^\\d{4}-(0[1-9]|1[0-2])$");

    private final FinanceMapper financeMapper;
    private final StatsAssembler statsAssembler;

    public AdminFinanceServiceImpl(FinanceMapper financeMapper, StatsAssembler statsAssembler) {
        this.financeMapper = financeMapper;
        this.statsAssembler = statsAssembler;
    }

    @Override
    public Map<String, Object> summary() {
        String month = YearMonth.now().toString();
        Map<String, Object> raw = financeMapper.monthSummary();
        BigDecimal income = Rules.money(Rules.toDecimal(raw.get("income")));
        BigDecimal expense = Rules.money(Rules.toDecimal(raw.get("expense")));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("month", month);
        result.put("income", income);
        result.put("expense", expense);
        result.put("profit", income.subtract(expense));
        result.put("incomeCount", Rules.toLong(raw.get("incomeCount")));
        result.put("expenseCount", Rules.toLong(raw.get("expenseCount")));
        result.put("revenueTrend", statsAssembler.revenueTrend());
        List<Map<String, Object>> categories = financeMapper.expenseByCategory(month);
        for (Map<String, Object> row : categories) {
            row.put("amount", Rules.money(Rules.toDecimal(row.get("amount"))));
        }
        result.put("categoryBreakdown", categories);
        return result;
    }

    @Override
    public PageResult<ExpenseVO> listExpenses(String keyword, String category, String month, Integer page, Integer pageSize) {
        int p = Params.page(page);
        int ps = Params.pageSize(pageSize, 10);
        String cat = Params.trimToNull(category);
        if (cat != null && !Rules.EXPENSE_CATEGORIES.contains(cat)) {
            throw BusinessException.badRequest("支出分类不正确，可选值：" + String.join("、", Rules.EXPENSE_CATEGORIES));
        }
        String m = Params.trimToNull(month);
        if (m != null && !MONTH_PATTERN.matcher(m).matches()) {
            throw BusinessException.badRequest("月份格式不正确，请使用 YYYY-MM");
        }
        Map<String, Object> q = new HashMap<>();
        q.put("keyword", Params.trimToNull(keyword));
        q.put("category", cat);
        q.put("month", m);
        q.put("offset", Params.offset(p, ps));
        q.put("pageSize", ps);
        List<ExpenseVO> items = financeMapper.findExpenses(q);
        long total = financeMapper.countExpenses(q);
        return new PageResult<>(items, total, p, ps);
    }

    @Override
    @Transactional
    public ExpenseVO createExpense(Requests.ExpenseRequest request, String createdBy) {
        if (request == null) {
            throw BusinessException.badRequest("请求参数不能为空");
        }
        String category = Rules.requireIn(request.category(), Rules.EXPENSE_CATEGORIES, "支出分类");
        BigDecimal amount = request.amount();
        if (amount == null) {
            throw BusinessException.badRequest("请填写支出金额");
        }
        if (amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw BusinessException.badRequest("支出金额必须大于 0");
        }
        if (amount.compareTo(new BigDecimal("99999999.99")) > 0) {
            throw BusinessException.badRequest("支出金额超出合理范围");
        }
        LocalDate expenseDate = Params.requireDate(request.expenseDate(), "支出日期");
        if (expenseDate.isAfter(LocalDate.now())) {
            throw BusinessException.badRequest("支出日期不得晚于今天");
        }
        String description = Params.requireText(request.description(), "支出说明");
        if (description.length() > 255) {
            throw BusinessException.badRequest("支出说明不能超过 255 个字符");
        }
        ExpenseRecord record = new ExpenseRecord();
        record.setCategory(category);
        record.setAmount(Rules.money(amount));
        record.setExpenseDate(expenseDate);
        record.setDescription(description);
        record.setCreatedBy(createdBy == null ? "管理员" : createdBy);
        financeMapper.insert(record);
        return financeMapper.findExpenseVO(record.getId());
    }

    @Override
    @Transactional
    public void deleteExpense(Long id) {
        ExpenseRecord existing = financeMapper.findById(id);
        if (existing == null) {
            throw BusinessException.notFound("支出记录不存在");
        }
        financeMapper.deleteById(id);
    }
}
