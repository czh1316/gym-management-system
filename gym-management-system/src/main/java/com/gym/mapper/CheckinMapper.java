package com.gym.mapper;

import com.gym.pojo.Checkin;
import com.gym.vo.CheckinVO;
import com.gym.vo.EquipmentBrief;
import org.apache.ibatis.annotations.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

public interface CheckinMapper {

    List<CheckinVO> findCheckins(Map<String, Object> q);

    long countCheckins(Map<String, Object> q);

    CheckinVO findCheckinVO(@Param("id") Long id);

    int insert(Checkin checkin);

    int insertCheckinEquipment(@Param("checkinId") Long checkinId, @Param("equipmentId") Long equipmentId);

    List<EquipmentBrief> findEquipmentByCheckinId(@Param("checkinId") Long checkinId);

    Map<String, Object> summary();

    List<LocalDate> findCheckinDates(@Param("memberId") Long memberId);

    Map<String, Object> memberStats(@Param("memberId") Long memberId);
}
