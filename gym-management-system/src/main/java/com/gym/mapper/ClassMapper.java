package com.gym.mapper;

import com.gym.pojo.FitnessClass;
import com.gym.vo.ClassVO;
import com.gym.vo.MemberClassVO;
import org.apache.ibatis.annotations.Param;

import java.util.List;
import java.util.Map;

public interface ClassMapper {

    List<ClassVO> findClasses(Map<String, Object> q);

    long countClasses(Map<String, Object> q);

    ClassVO findClassVO(@Param("id") Long id);

    FitnessClass findById(@Param("id") Long id);

    FitnessClass findByIdForUpdate(@Param("id") Long id);

    List<MemberClassVO> findMemberClasses(Map<String, Object> q);

    long countMemberClasses(Map<String, Object> q);

    int insert(FitnessClass fitnessClass);

    int update(FitnessClass fitnessClass);

    int cancelClass(@Param("id") Long id);

    int updateBookedCount(@Param("id") Long id, @Param("bookedCount") int bookedCount);

    int deleteById(@Param("id") Long id);

    long countFutureNonCancelledByVenue(@Param("venueId") Long venueId);

    int maxClassSeq();
}
