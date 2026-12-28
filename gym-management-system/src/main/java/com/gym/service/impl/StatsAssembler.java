package com.gym.service.impl;

import com.gym.common.Rules;
import com.gym.mapper.StatsMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 统计拼装器：把按月/按日聚合 SQL 的结果补齐为连续月份/日期序列，供总览、洞察、财务共用。
 */
@Component
@RequiredArgsConstructor
public class StatsAssembler {

    private final StatsMapper statsMapper;

    /** 最近 6 个月（含当月，升序）收支趋势。 */
    public List<Map<String, Object>> revenueTrend() {
        YearMonth current = YearMonth.now();
        YearMonth start = current.minusMonths(5);
        LocalDateTime fromTs = start.atDay(1).atStartOfDay();
        Map<String, BigDecimal> incomeByMonth = new HashMap<>();
        for (Map<String, Object> row : statsMapper.paidIncomeByMonth(fromTs)) {
            incomeByMonth.put(String.valueOf(row.get("month")), Rules.toDecimal(row.get("income")));
        }
        Map<String, BigDecimal> expenseByMonth = new HashMap<>();
        for (Map<String, Object> row : statsMapper.expenseByMonth(start.atDay(1))) {
            expenseByMonth.put(String.valueOf(row.get("month")), Rules.toDecimal(row.get("expense")));
        }
        List<Map<String, Object>> result = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            YearMonth ym = start.plusMonths(i);
            String key = ym.toString();
            BigDecimal income = Rules.money(incomeByMonth.getOrDefault(key, BigDecimal.ZERO));
            BigDecimal expense = Rules.money(expenseByMonth.getOrDefault(key, BigDecimal.ZERO));
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("month", key);
            row.put("label", ym.getMonthValue() + "月");
            row.put("income", income);
            row.put("expense", expense);
            row.put("profit", income.subtract(expense));
            result.add(row);
        }
        return result;
    }

    /** 连续日期出勤趋势 [start, end]，含无数据日期。 */
    public List<Map<String, Object>> attendanceTrend(LocalDate start, LocalDate end, long activeMembers) {
        LocalDateTime startTs = start.atStartOfDay();
        LocalDateTime endTs = end.plusDays(1).atStartOfDay();
        Map<String, long[]> byDate = new HashMap<>();
        for (Map<String, Object> row : statsMapper.dailyAttendance(startTs, endTs)) {
            byDate.put(String.valueOf(row.get("date")),
                    new long[]{Rules.toLong(row.get("checkins")), Rules.toLong(row.get("uniqueMembers"))});
        }
        List<Map<String, Object>> result = new ArrayList<>();
        for (LocalDate date = start; !date.isAfter(end); date = date.plusDays(1)) {
            String key = date.toString();
            long[] pair = byDate.getOrDefault(key, new long[]{0L, 0L});
            long checkins = pair[0];
            long uniqueMembers = pair[1];
            double rate = activeMembers > 0 ? Rules.round1(uniqueMembers * 100.0 / activeMembers) : 0.0;
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("date", key);
            row.put("label", Rules.mmdd(date));
            row.put("checkins", checkins);
            row.put("uniqueMembers", uniqueMembers);
            row.put("attendanceRate", rate);
            result.add(row);
        }
        return result;
    }

    public Map<String, Object> rankings(StatsMapper.Period period, int limit) {
        return Map.of(
                "popularClasses", popularClasses(period, limit),
                "popularEquipment", popularEquipment(period, limit),
                "cardSales", cardSales(period));
    }

    private List<Map<String, Object>> popularClasses(StatsMapper.Period period, int limit) {
        List<Map<String, Object>> rows = statsMapper.popularClasses(period, limit);
        for (Map<String, Object> row : rows) {
            row.put("id", Rules.toLong(row.get("id")));
            row.put("bookings", Rules.toLong(row.get("bookings")));
            row.put("capacity", Rules.toLong(row.get("capacity")));
            row.put("fillRate", Rules.round1(Rules.toDecimal(row.get("fillRate"))).doubleValue());
        }
        return rows;
    }

    private List<Map<String, Object>> popularEquipment(StatsMapper.Period period, int limit) {
        List<Map<String, Object>> rows = statsMapper.popularEquipment(period, limit);
        for (Map<String, Object> row : rows) {
            row.put("id", Rules.toLong(row.get("id")));
            row.put("usageCount", Rules.toLong(row.get("usageCount")));
            row.put("usageHours", Rules.round1(Rules.toDecimal(row.get("usageHours"))).doubleValue());
        }
        return rows;
    }

    private List<Map<String, Object>> cardSales(StatsMapper.Period period) {
        List<Map<String, Object>> rows = statsMapper.cardSales(period);
        for (Map<String, Object> row : rows) {
            row.put("value", Rules.toLong(row.get("value")));
            row.put("amount", Rules.money(Rules.toDecimal(row.get("amount"))));
        }
        return rows;
    }

    /** 最近 6 个月会员增长（totalMembers 为月末累计）。 */
    public List<Map<String, Object>> memberGrowth() {
        YearMonth current = YearMonth.now();
        YearMonth start = current.minusMonths(5);
        LocalDate from = start.atDay(1);
        Map<String, Long> newByMonth = new HashMap<>();
        for (Map<String, Object> row : statsMapper.newMembersByMonth(from)) {
            newByMonth.put(String.valueOf(row.get("month")), Rules.toLong(row.get("count")));
        }
        long cumulative = statsMapper.countMembersBefore(from);
        List<Map<String, Object>> result = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            YearMonth ym = start.plusMonths(i);
            String key = ym.toString();
            long newMembers = newByMonth.getOrDefault(key, 0L);
            cumulative += newMembers;
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("month", key);
            row.put("label", ym.getMonthValue() + "月");
            row.put("newMembers", newMembers);
            row.put("totalMembers", cumulative);
            result.add(row);
        }
        return result;
    }

    /** 星期分布（打卡次数），周一~周日固定 7 项。 */
    public List<Map<String, Object>> weekdayDistribution(LocalDate start, LocalDate end) {
        LocalDateTime startTs = start.atStartOfDay();
        LocalDateTime endTs = end.plusDays(1).atStartOfDay();
        Map<Integer, Long> byWeekday = new HashMap<>();
        for (Map<String, Object> row : statsMapper.weekdayDistribution(startTs, endTs)) {
            byWeekday.put((int) Rules.toLong(row.get("weekday")), Rules.toLong(row.get("count")));
        }
        String[] names = {"周一", "周二", "周三", "周四", "周五", "周六", "周日"};
        List<Map<String, Object>> result = new ArrayList<>();
        for (int i = 0; i < 7; i++) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("weekday", names[i]);
            row.put("count", byWeekday.getOrDefault(i, 0L));
            result.add(row);
        }
        return result;
    }
}
