package com.gym.mapper;

import org.apache.ibatis.annotations.Param;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * 运营统计聚合查询（管理员总览/数据洞察、教练工作台、会员出勤趋势）。
 */
public interface StatsMapper {

    Map<String, Object> dashboardStats();

    Map<String, Object> rangeStats(@Param("startTs") LocalDateTime startTs, @Param("endTs") LocalDateTime endTs,
                                   @Param("startDate") LocalDate startDate, @Param("endDate") LocalDate endDate);

    List<Map<String, Object>> paidIncomeByMonth(@Param("fromTs") LocalDateTime fromTs);

    List<Map<String, Object>> expenseByMonth(@Param("fromDate") LocalDate fromDate);

    List<Map<String, Object>> dailyAttendance(@Param("startTs") LocalDateTime startTs, @Param("endTs") LocalDateTime endTs);

    List<Map<String, Object>> popularClasses(@Param("limit") int limit);

    List<Map<String, Object>> popularEquipment(@Param("limit") int limit);

    List<Map<String, Object>> cardSales();

    List<Map<String, Object>> newMembersByMonth(@Param("fromDate") LocalDate fromDate);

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
