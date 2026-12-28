package com.gym.mapper;

import com.gym.pojo.CoachSlot;
import com.gym.vo.SlotVO;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

public interface SlotMapper {

    List<SlotVO> findSlots(@Param("coachId") Long coachId, @Param("scope") String scope);

    /** 会员端：该教练未来可约的 AVAILABLE 时段。 */
    List<SlotVO> findAvailableSlots(@Param("coachId") Long coachId);

    SlotVO findSlotVO(@Param("id") Long id);

    @Select("SELECT * FROM coach_slot WHERE id = #{id}")
    CoachSlot findById(@Param("id") Long id);

    @Select("SELECT * FROM coach_slot WHERE id = #{id} FOR UPDATE")
    CoachSlot findByIdForUpdate(@Param("id") Long id);

    int insert(CoachSlot slot);

    @Update("UPDATE coach_slot SET status = #{status}, updated_at = NOW() WHERE id = #{id}")
    int updateStatus(@Param("id") Long id, @Param("status") String status);

    @Delete("DELETE FROM coach_slot WHERE id = #{id}")
    int deleteById(@Param("id") Long id);

    @Delete("DELETE FROM coach_slot WHERE coach_id = #{coachId}")
    int deleteByCoachId(@Param("coachId") Long coachId);
}
