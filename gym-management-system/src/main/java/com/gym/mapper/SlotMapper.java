package com.gym.mapper;

import com.gym.pojo.CoachSlot;
import com.gym.vo.SlotVO;
import org.apache.ibatis.annotations.Param;

import java.util.List;

public interface SlotMapper {

    List<SlotVO> findSlots(@Param("coachId") Long coachId, @Param("scope") String scope);

    /** 会员端：该教练未来可约的 AVAILABLE 时段。 */
    List<SlotVO> findAvailableSlots(@Param("coachId") Long coachId);

    SlotVO findSlotVO(@Param("id") Long id);

    CoachSlot findById(@Param("id") Long id);

    CoachSlot findByIdForUpdate(@Param("id") Long id);

    int insert(CoachSlot slot);

    int updateStatus(@Param("id") Long id, @Param("status") String status);

    int deleteById(@Param("id") Long id);

    int deleteByCoachId(@Param("coachId") Long coachId);
}
