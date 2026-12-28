package com.gym.mapper;

import com.gym.pojo.Equipment;
import com.gym.vo.EquipmentVO;
import com.gym.vo.MemberEquipmentVO;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;
import java.util.Map;

public interface EquipmentMapper {

    List<EquipmentVO> findEquipment(Map<String, Object> q);

    long countEquipment(Map<String, Object> q);

    EquipmentVO findEquipmentVO(@Param("id") Long id);

    @Select("SELECT * FROM equipment WHERE id = #{id}")
    Equipment findById(@Param("id") Long id);

    List<Equipment> findByIds(@Param("ids") List<Long> ids);

    List<MemberEquipmentVO> findNormalEquipment(@Param("venueId") Long venueId);

    int insert(Equipment equipment);

    int update(Equipment equipment);

    @Update("UPDATE equipment SET status = #{status}, updated_at = NOW() WHERE id = #{id}")
    int updateStatus(@Param("id") Long id, @Param("status") String status);

    @Delete("DELETE FROM equipment WHERE id = #{id}")
    int deleteById(@Param("id") Long id);

    @Select("SELECT COUNT(*) FROM checkin_equipment WHERE equipment_id = #{id}")
    long countUsage(@Param("id") Long id);

    int maxSeq();
}
