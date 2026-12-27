package com.gym.mapper;

import com.gym.pojo.Coach;
import com.gym.vo.CoachVO;
import com.gym.vo.MemberCoachVO;
import org.apache.ibatis.annotations.Param;

import java.util.List;
import java.util.Map;

public interface CoachMapper {

    List<CoachVO> findCoaches(Map<String, Object> q);

    long countCoaches(Map<String, Object> q);

    CoachVO findCoachVO(@Param("id") Long id);

    Coach findById(@Param("id") Long id);

    Coach findByUsername(@Param("username") String username);

    long countByUsername(@Param("username") String username, @Param("excludeId") Long excludeId);

    long countByPhone(@Param("phone") String phone, @Param("excludeId") Long excludeId);

    List<Map<String, Object>> findOptions();

    /** 与该教练有未取消私教预约或未取消团课预约的去重学员数。 */
    long countStudents(@Param("coachId") Long coachId);

    /** 学员是否与该教练存在未取消预约关系（1/0）。 */
    long countStudentRelation(@Param("coachId") Long coachId, @Param("memberId") Long memberId);

    /** 我的学员列表（含打卡、预约次数、最近训练等统计），由服务层分页。 */
    List<com.gym.vo.StudentVO> findStudents(@Param("coachId") Long coachId, @Param("keyword") String keyword);

    List<MemberCoachVO> findMemberCoaches(@Param("keyword") String keyword, @Param("specialty") String specialty);

    int insert(Coach coach);

    int update(Coach coach);

    int updateStatus(@Param("id") Long id, @Param("status") String status);

    int updatePassword(@Param("id") Long id, @Param("passwordHash") String passwordHash);

    int deleteById(@Param("id") Long id);

    /** 课程/私教预约/训练记录/可约时段 的总引用数。 */
    long countRelations(@Param("id") Long id);

    int maxCoachSeq();

    int maxUsernameSeq();
}
