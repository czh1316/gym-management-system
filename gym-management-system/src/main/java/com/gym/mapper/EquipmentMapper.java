package com.gym.mapper;

import com.gym.pojo.Equipment;
import com.gym.vo.EquipmentVO;
import com.gym.vo.MemberEquipmentVO;
import org.apache.ibatis.annotations.Param;

import java.util.List;
import java.util.Map;

public interface EquipmentMapper {

    List<EquipmentVO> findEquipment(Map<String, Object> q);

    long countEquipment(Map<String, Object> q);

    EquipmentVO findEquipmentVO(@Param("id") Long id);

    Equipment findById(@Param("id") Long id);

    List<Equipment> findByIds(@Param("ids") List<Long> ids);

    List<MemberEquipmentVO> findNormalEquipment(@Param("venueId") Long venueId);

    int insert(Equipment equipment);

    int update(Equipment equipment);

    int updateStatus(@Param("id") Long id, @Param("status") String status);

    int deleteById(@Param("id") Long id);

    long countUsage(@Param("id") Long id);

    int maxSeq();
}
