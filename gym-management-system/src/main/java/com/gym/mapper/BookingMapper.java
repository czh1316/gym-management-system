package com.gym.mapper;

import com.gym.pojo.ClassBooking;
import com.gym.pojo.CoachBooking;
import com.gym.vo.BookingVO;
import com.gym.vo.ConflictVO;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * 团课预约 + 私教预约：统一 BookingVO 查询、冲突检测、预约写操作。
 */
public interface BookingMapper {

    List<BookingVO> findBookings(Map<String, Object> q);

    long countBookings(Map<String, Object> q);

    BookingVO findClassBookingVO(@Param("id") Long id);

    BookingVO findCoachBookingVO(@Param("id") Long id);

    /** 会员已有 CONFIRMED 团课/私教预约中与 [start, end) 重叠的记录；excludeClassId 用于排除当前课程。 */
    List<ConflictVO> findMemberConflicts(@Param("memberId") Long memberId,
                                         @Param("start") LocalDateTime start,
                                         @Param("end") LocalDateTime end,
                                         @Param("excludeClassId") Long excludeClassId);

    /** 教练未取消课程冲突（排除 excludeClassId）。 */
    List<ConflictVO> findCoachClassConflicts(@Param("coachId") Long coachId,
                                             @Param("start") LocalDateTime start,
                                             @Param("end") LocalDateTime end,
                                             @Param("excludeClassId") Long excludeClassId);

    /** 教练已确认私教预约冲突。 */
    List<ConflictVO> findCoachBookingConflicts(@Param("coachId") Long coachId,
                                               @Param("start") LocalDateTime start,
                                               @Param("end") LocalDateTime end);

    /** 场地未取消课程冲突（排除 excludeClassId）。 */
    List<ConflictVO> findVenueClassConflicts(@Param("venueId") Long venueId,
                                             @Param("start") LocalDateTime start,
                                             @Param("end") LocalDateTime end,
                                             @Param("excludeClassId") Long excludeClassId);

    /** 教练可约时段重叠（任何状态）。 */
    List<ConflictVO> findCoachSlotConflicts(@Param("coachId") Long coachId,
                                            @Param("start") LocalDateTime start,
                                            @Param("end") LocalDateTime end);

    @Select("SELECT * FROM class_booking WHERE id = #{id}")
    ClassBooking findClassBookingById(@Param("id") Long id);

    @Select("SELECT * FROM class_booking WHERE id = #{id} FOR UPDATE")
    ClassBooking findClassBookingForUpdate(@Param("id") Long id);

    ClassBooking findActiveClassBooking(@Param("memberId") Long memberId, @Param("classId") Long classId);

    int insertClassBooking(ClassBooking booking);

    @Update("UPDATE class_booking SET status = 'CANCELLED', cancelled_at = NOW() WHERE id = #{id} AND status = 'CONFIRMED'")
    int cancelClassBooking(@Param("id") Long id);

    int cancelConfirmedClassBookings(@Param("classId") Long classId);

    @Delete("DELETE FROM class_booking WHERE class_id = #{classId}")
    int deleteClassBookings(@Param("classId") Long classId);

    @Select("SELECT COUNT(*) FROM class_booking WHERE class_id = #{classId} AND status <> 'CANCELLED'")
    long countNonCancelledClassBookings(@Param("classId") Long classId);

    @Select("SELECT COUNT(*) FROM class_booking WHERE class_id = #{classId} AND status = 'CONFIRMED'")
    long countConfirmedClassBookings(@Param("classId") Long classId);

    @Select("SELECT * FROM coach_booking WHERE id = #{id}")
    CoachBooking findCoachBookingById(@Param("id") Long id);

    @Select("SELECT * FROM coach_booking WHERE id = #{id} FOR UPDATE")
    CoachBooking findCoachBookingForUpdate(@Param("id") Long id);

    int insertCoachBooking(CoachBooking booking);

    @Update("UPDATE coach_booking SET status = 'CANCELLED', updated_at = NOW() WHERE id = #{id} AND status = 'CONFIRMED'")
    int cancelCoachBooking(@Param("id") Long id);
}
