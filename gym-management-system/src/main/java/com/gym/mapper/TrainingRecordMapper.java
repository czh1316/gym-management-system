package com.gym.mapper;

import com.gym.pojo.TrainingRecord;
import com.gym.vo.TrainingRecordVO;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;
import java.util.Map;

public interface TrainingRecordMapper {

    List<TrainingRecordVO> findRecords(Map<String, Object> q);

    long countRecords(Map<String, Object> q);

    TrainingRecordVO findRecordVO(@Param("id") Long id);

    @Select("SELECT * FROM training_record WHERE id = #{id}")
    TrainingRecord findById(@Param("id") Long id);

    int insert(TrainingRecord record);

    @Delete("DELETE FROM training_record WHERE id = #{id}")
    int deleteById(@Param("id") Long id);
}
