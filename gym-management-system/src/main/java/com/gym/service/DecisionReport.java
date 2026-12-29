package com.gym.service;

import com.gym.common.BusinessException;
import com.gym.common.Rules;
import com.gym.mapper.CardMapper;
import com.gym.mapper.StatsMapper;
import com.gym.service.impl.StatsAssembler;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** 只向模型提供经过筛选的汇总数字，不读取名单或订单明细。 */
@Service
@RequiredArgsConstructor
public class DecisionReport {
    private final StatsMapper stats;
    private final CardMapper cards;
    private final StatsAssembler assembler;

    public record Period(String start, String end, BigDecimal income, BigDecimal expense, BigDecimal profit,
                         long newMembers, long uniqueAttendees, long checkins, long classBookings, long coachBookings) {}
    public record Snapshot(int days, Period current, Period previous, long activeMembers, long pendingPayments,
                           BigDecimal pendingAmount, long expiringCards, List<Map<String, Object>> weekdayCheckins) {}

    @Transactional(readOnly = true)
    public Snapshot load(Integer days) {
        if (days == null || !List.of(7, 30, 90).contains(days)) {
            throw BusinessException.badRequest("统计周期仅支持 7、30 或 90 天");
        }
        LocalDate today = LocalDate.now();
        LocalDate start = today.minusDays(days - 1);
        var operations = stats.decisionStats();
        return new Snapshot(days, period(start, today), period(start.minusDays(days), start.minusDays(1)),
                Rules.toLong(operations.get("activeMembers")), Rules.toLong(operations.get("pendingPayments")),
                Rules.money(Rules.toDecimal(operations.get("pendingAmount"))), cards.countCards(Map.of("status", "EXPIRING")),
                assembler.weekdayDistribution(start, today));
    }

    private Period period(LocalDate start, LocalDate end) {
        var row = stats.rangeStats(start.atStartOfDay(), end.plusDays(1).atStartOfDay(), start, end);
        var income = Rules.money(Rules.toDecimal(row.get("income")));
        var expense = Rules.money(Rules.toDecimal(row.get("expense")));
        return new Period(start.toString(), end.toString(), income, expense, income.subtract(expense),
                Rules.toLong(row.get("newMembers")), Rules.toLong(row.get("uniqueAttendees")),
                Rules.toLong(row.get("totalCheckins")), Rules.toLong(row.get("classBookings")),
                Rules.toLong(row.get("coachBookings")));
    }
}
