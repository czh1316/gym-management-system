package com.gym.service.impl;

import com.gym.common.BusinessException;
import com.gym.common.Rules;
import com.gym.mapper.BookingMapper;
import com.gym.mapper.CardMapper;
import com.gym.mapper.ClassMapper;
import com.gym.mapper.PaymentMapper;
import com.gym.mapper.StatsMapper;
import com.gym.service.AdminDashboardService;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 管理员：运营总览与数据洞察。
 */
@Service
public class AdminDashboardServiceImpl implements AdminDashboardService {

    private final StatsMapper statsMapper;
    private final StatsAssembler assembler;
    private final CardMapper cardMapper;
    private final BookingMapper bookingMapper;
    private final ClassMapper classMapper;
    private final PaymentMapper paymentMapper;

    public AdminDashboardServiceImpl(StatsMapper statsMapper, StatsAssembler assembler, CardMapper cardMapper,
                                     BookingMapper bookingMapper, ClassMapper classMapper, PaymentMapper paymentMapper) {
        this.statsMapper = statsMapper;
        this.assembler = assembler;
        this.cardMapper = cardMapper;
        this.bookingMapper = bookingMapper;
        this.classMapper = classMapper;
        this.paymentMapper = paymentMapper;
    }

    @Override
    public Map<String, Object> dashboard() {
        // 查询前校准过期/用完的会员卡
        cardMapper.refreshExpiredCards();
        cardMapper.refreshExhaustedCards();

        Map<String, Object> raw = statsMapper.dashboardStats();
        long totalMembers = Rules.toLong(raw.get("totalMembers"));
        long activeMembers = Rules.toLong(raw.get("activeMembers"));
        long newMembersThisMonth = Rules.toLong(raw.get("newMembersThisMonth"));
        long totalCoaches = Rules.toLong(raw.get("totalCoaches"));
        long activeCoaches = Rules.toLong(raw.get("activeCoaches"));
        long todayCheckins = Rules.toLong(raw.get("todayCheckins"));
        BigDecimal monthRevenue = Rules.money(Rules.toDecimal(raw.get("monthRevenue")));
        BigDecimal lastMonthRevenue = Rules.money(Rules.toDecimal(raw.get("lastMonthRevenue")));
        BigDecimal monthExpense = Rules.money(Rules.toDecimal(raw.get("monthExpense")));
        BigDecimal monthProfit = monthRevenue.subtract(monthExpense);
        long monthBookings = Rules.toLong(raw.get("monthBookings"));
        long pendingPayments = Rules.toLong(raw.get("pendingPayments"));
        BigDecimal pendingPaymentAmount = Rules.money(Rules.toDecimal(raw.get("pendingPaymentAmount")));
        long activeCards = Rules.toLong(raw.get("activeCards"));
        long equipmentTotal = Rules.toLong(raw.get("equipmentTotal"));
        long equipmentNormal = Rules.toLong(raw.get("equipmentNormal"));

        double revenueGrowth;
        if (lastMonthRevenue.compareTo(BigDecimal.ZERO) == 0) {
            revenueGrowth = monthRevenue.compareTo(BigDecimal.ZERO) > 0 ? 100.0 : 0.0;
        } else {
            revenueGrowth = monthRevenue.subtract(lastMonthRevenue)
                    .multiply(new BigDecimal("100"))
                    .divide(lastMonthRevenue, 1, RoundingMode.HALF_UP).doubleValue();
        }

        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("totalMembers", totalMembers);
        stats.put("activeMembers", activeMembers);
        stats.put("newMembersThisMonth", newMembersThisMonth);
        stats.put("totalCoaches", totalCoaches);
        stats.put("activeCoaches", activeCoaches);
        stats.put("todayCheckins", todayCheckins);
        stats.put("monthRevenue", monthRevenue);
        stats.put("lastMonthRevenue", lastMonthRevenue);
        stats.put("revenueGrowth", revenueGrowth);
        stats.put("monthExpense", monthExpense);
        stats.put("monthProfit", monthProfit);
        stats.put("monthBookings", monthBookings);
        stats.put("pendingPayments", pendingPayments);
        stats.put("pendingPaymentAmount", pendingPaymentAmount);
        stats.put("activeCards", activeCards);
        stats.put("equipmentTotal", equipmentTotal);
        stats.put("equipmentNormal", equipmentNormal);

        LocalDate today = LocalDate.now();
        List<Map<String, Object>> attendanceTrend = assembler.attendanceTrend(today.minusDays(6), today, activeMembers);

        Map<String, Object> recentQuery = new HashMap<>();
        recentQuery.put("orderCreated", true);
        recentQuery.put("limit", 6);
        recentQuery.put("offset", 0);
        List<com.gym.vo.BookingVO> recentBookings = bookingMapper.findBookings(recentQuery);

        Map<String, Object> classQuery = new HashMap<>();
        classQuery.put("scope", "upcoming");
        classQuery.put("offset", 0);
        classQuery.put("pageSize", 4);
        classQuery.put("orderAsc", true);
        classQuery.put("limit", 4);
        List<com.gym.vo.ClassVO> upcomingClasses = classMapper.findClasses(classQuery);

        Map<String, Object> pendingQuery = new HashMap<>();
        pendingQuery.put("status", "PENDING");
        pendingQuery.put("offset", 0);
        pendingQuery.put("pageSize", 3);
        List<com.gym.vo.PaymentVO> pendingPaymentList = paymentMapper.findPayments(pendingQuery);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("stats", stats);
        result.put("revenueTrend", assembler.revenueTrend());
        result.put("attendanceTrend", attendanceTrend);
        result.put("popularClasses", assembler.popularClasses(5));
        result.put("popularEquipment", assembler.popularEquipment(5));
        result.put("cardSales", assembler.cardSales());
        result.put("recentBookings", recentBookings);
        result.put("upcomingClasses", upcomingClasses);
        result.put("pendingPaymentList", pendingPaymentList);
        return result;
    }

    @Override
    public Map<String, Object> analytics(Integer days) {
        int d = days == null ? 30 : days;
        if (d != 7 && d != 30 && d != 90) {
            throw BusinessException.badRequest("days 仅支持 7、30 或 90");
        }
        LocalDate today = LocalDate.now();
        LocalDate startDate = today.minusDays(d - 1);
        LocalDateTime startTs = startDate.atStartOfDay();
        LocalDateTime endTs = today.plusDays(1).atStartOfDay();

        Map<String, Object> all = statsMapper.dashboardStats();
        long totalMembers = Rules.toLong(all.get("totalMembers"));
        long activeMembers = Rules.toLong(all.get("activeMembers"));
        Map<String, Object> raw = statsMapper.rangeStats(startTs, endTs, startDate, today);

        long newMembers = Rules.toLong(raw.get("newMembers"));
        long totalCheckins = Rules.toLong(raw.get("totalCheckins"));
        long uniqueAttendees = Rules.toLong(raw.get("uniqueAttendees"));
        double avgDuration = Rules.round1(Rules.toDecimal(raw.get("avgDuration"))).doubleValue();
        long classBookings = Rules.toLong(raw.get("classBookings"));
        long coachBookings = Rules.toLong(raw.get("coachBookings"));
        long totalBookings = classBookings + coachBookings;
        BigDecimal income = Rules.money(Rules.toDecimal(raw.get("income")));
        BigDecimal expense = Rules.money(Rules.toDecimal(raw.get("expense")));
        BigDecimal profit = income.subtract(expense);
        double attendanceRate = activeMembers > 0 ? Rules.round1(uniqueAttendees * 100.0 / activeMembers) : 0.0;

        Map<String, Object> overview = new LinkedHashMap<>();
        overview.put("totalMembers", totalMembers);
        overview.put("activeMembers", activeMembers);
        overview.put("newMembers", newMembers);
        overview.put("attendanceRate", attendanceRate);
        overview.put("uniqueAttendees", uniqueAttendees);
        overview.put("totalCheckins", totalCheckins);
        overview.put("avgDuration", avgDuration);
        overview.put("totalBookings", totalBookings);
        overview.put("classBookings", classBookings);
        overview.put("coachBookings", coachBookings);
        overview.put("income", income);
        overview.put("expense", expense);
        overview.put("profit", profit);

        Map<String, Object> range = new LinkedHashMap<>();
        range.put("days", d);
        range.put("startDate", startDate.toString());
        range.put("endDate", today.toString());

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("range", range);
        result.put("overview", overview);
        result.put("attendanceTrend", assembler.attendanceTrend(startDate, today, activeMembers));
        result.put("revenueTrend", assembler.revenueTrend());
        result.put("popularClasses", assembler.popularClasses(6));
        result.put("popularEquipment", assembler.popularEquipment(6));
        result.put("memberGrowth", assembler.memberGrowth());
        result.put("cardSales", assembler.cardSales());
        result.put("weekdayDistribution", assembler.weekdayDistribution(startDate, today));
        return result;
    }
}
