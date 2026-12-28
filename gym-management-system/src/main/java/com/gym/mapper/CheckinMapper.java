package com.gym.mapper;

import com.gym.pojo.Checkin;
import com.gym.vo.CheckinVO;
import com.gym.vo.EquipmentBrief;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

public interface CheckinMapper {

    List<CheckinVO> findCheckins(Map<String, Object> q);

    long countCheckins(Map<String, Object> q);

    CheckinVO findCheckinVO(@Param("id") Long id);

    int insert(Checkin checkin);

    @Insert("INSERT INTO checkin_equipment (checkin_id, equipment_id) VALUES (#{checkinId}, #{equipmentId})")
    int insertCheckinEquipment(@Param("checkinId") Long checkinId, @Param("equipmentId") Long equipmentId);

    List<EquipmentBrief> findEquipmentByCheckinId(@Param("checkinId") Long checkinId);

    Map<String, Object> summary();

    @Select("SELECT DISTINCT DATE(checkin_time) AS d FROM checkin WHERE member_id = #{memberId} ORDER BY d DESC")
    List<LocalDate> findCheckinDates(@Param("memberId") Long memberId);

    Map<String, Object> memberStats(@Param("memberId") Long memberId);
}
