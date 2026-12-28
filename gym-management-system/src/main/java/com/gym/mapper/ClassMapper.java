package com.gym.mapper;

import com.gym.pojo.FitnessClass;
import com.gym.vo.ClassVO;
import com.gym.vo.MemberClassVO;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;
import java.util.Map;

public interface ClassMapper {

    List<ClassVO> findClasses(Map<String, Object> q);

    long countClasses(Map<String, Object> q);

    ClassVO findClassVO(@Param("id") Long id);

    @Select("SELECT * FROM fitness_class WHERE id = #{id}")
    FitnessClass findById(@Param("id") Long id);

    @Select("SELECT * FROM fitness_class WHERE id = #{id} FOR UPDATE")
    FitnessClass findByIdForUpdate(@Param("id") Long id);

    List<MemberClassVO> findMemberClasses(Map<String, Object> q);

    long countMemberClasses(Map<String, Object> q);

    int insert(FitnessClass fitnessClass);

    int update(FitnessClass fitnessClass);

    @Update("UPDATE fitness_class SET status = 'CANCELLED', booked_count = 0, updated_at = NOW() WHERE id = #{id}")
    int cancelClass(@Param("id") Long id);

    @Update("UPDATE fitness_class SET booked_count = #{bookedCount}, updated_at = NOW() WHERE id = #{id}")
    int updateBookedCount(@Param("id") Long id, @Param("bookedCount") int bookedCount);

    @Delete("DELETE FROM fitness_class WHERE id = #{id}")
    int deleteById(@Param("id") Long id);

    @Select("SELECT COUNT(*) FROM fitness_class WHERE venue_id = #{venueId} AND status <> 'CANCELLED' AND start_time > NOW()")
    long countFutureNonCancelledByVenue(@Param("venueId") Long venueId);

    int maxClassSeq();
}
