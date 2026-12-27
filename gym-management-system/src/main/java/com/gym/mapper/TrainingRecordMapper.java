package com.gym.mapper;

import com.gym.pojo.TrainingRecord;
import com.gym.vo.TrainingRecordVO;
import org.apache.ibatis.annotations.Param;

import java.util.List;
import java.util.Map;

public interface TrainingRecordMapper {

    List<TrainingRecordVO> findRecords(Map<String, Object> q);

    long countRecords(Map<String, Object> q);

    TrainingRecordVO findRecordVO(@Param("id") Long id);

    TrainingRecord findById(@Param("id") Long id);

    int insert(TrainingRecord record);

    int deleteById(@Param("id") Long id);
}
