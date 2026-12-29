package com.gym.mapper;

import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * 运营统计聚合查询（管理员总览/数据洞察、教练工作台、会员出勤趋势）。
 */
public interface StatsMapper {

    /** 日期范围前闭后开。总览查累计排行时不指定范围。 */
    record Period(LocalDateTime start, LocalDateTime end) {}

    Map<String, Object> dashboardStats();

    @Select("""
        SELECT (SELECT COUNT(*) FROM member WHERE status = 'ACTIVE') AS activeMembers,
               COUNT(*) AS pendingPayments, COALESCE(SUM(amount), 0) AS pendingAmount
        FROM payment_order WHERE status = 'PENDING'
        """)
    Map<String, Object> decisionStats();

    Map<String, Object> rangeStats(@Param("startTs") LocalDateTime startTs, @Param("endTs") LocalDateTime endTs,
                                   @Param("startDate") LocalDate startDate, @Param("endDate") LocalDate endDate);

    List<Map<String, Object>> paidIncomeByMonth(@Param("fromTs") LocalDateTime fromTs);

    List<Map<String, Object>> expenseByMonth(@Param("fromDate") LocalDate fromDate);

    List<Map<String, Object>> dailyAttendance(@Param("startTs") LocalDateTime startTs, @Param("endTs") LocalDateTime endTs);

    List<Map<String, Object>> popularClasses(@Param("period") Period period, @Param("limit") int limit);

    List<Map<String, Object>> popularEquipment(@Param("period") Period period, @Param("limit") int limit);

    List<Map<String, Object>> cardSales(@Param("period") Period period);

    List<Map<String, Object>> newMembersByMonth(@Param("fromDate") LocalDate fromDate);

    @Select("SELECT COUNT(*) FROM member WHERE joined_at < #{date}")
    long countMembersBefore(@Param("date") LocalDate date);

    List<Map<String, Object>> weekdayDistribution(@Param("startTs") LocalDateTime startTs, @Param("endTs") LocalDateTime endTs);

    Map<String, Object> coachStats(@Param("coachId") Long coachId,
                                   @Param("monthStart") LocalDateTime monthStart,
                                   @Param("monthEnd") LocalDateTime monthEnd);

    List<Map<String, Object>> coachWeeklySessions(@Param("coachId") Long coachId,
                                                  @Param("startTs") LocalDateTime startTs,
                                                  @Param("endTs") LocalDateTime endTs);

    List<Map<String, Object>> coachStudentActivity(@Param("coachId") Long coachId, @Param("limit") int limit);

    List<Map<String, Object>> memberAttendance(@Param("memberId") Long memberId,
                                               @Param("startTs") LocalDateTime startTs,
                                               @Param("endTs") LocalDateTime endTs);
}
