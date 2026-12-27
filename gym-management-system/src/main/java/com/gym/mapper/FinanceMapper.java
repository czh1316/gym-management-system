package com.gym.mapper;

import com.gym.pojo.ExpenseRecord;
import com.gym.vo.ExpenseVO;
import org.apache.ibatis.annotations.Param;

import java.util.List;
import java.util.Map;

public interface FinanceMapper {

    List<ExpenseVO> findExpenses(Map<String, Object> q);

    long countExpenses(Map<String, Object> q);

    ExpenseVO findExpenseVO(@Param("id") Long id);

    ExpenseRecord findById(@Param("id") Long id);

    int insert(ExpenseRecord record);

    int deleteById(@Param("id") Long id);

    Map<String, Object> monthSummary();

    List<Map<String, Object>> expenseByCategory(@Param("month") String month);
}
