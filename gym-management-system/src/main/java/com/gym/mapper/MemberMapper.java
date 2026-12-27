package com.gym.mapper;

import com.gym.pojo.Member;
import com.gym.vo.MemberVO;
import org.apache.ibatis.annotations.Param;

import java.util.List;
import java.util.Map;

public interface MemberMapper {

    List<MemberVO> findMembers(Map<String, Object> q);

    long countMembers(Map<String, Object> q);

    List<Map<String, Object>> findOptions(@Param("keyword") String keyword);

    MemberVO findMemberVO(@Param("id") Long id);

    Member findById(@Param("id") Long id);

    Member findByIdForUpdate(@Param("id") Long id);

    Member findByPhone(@Param("phone") String phone);

    int insert(Member member);

    int update(Member member);

    int updateStatus(@Param("id") Long id, @Param("status") String status);

    int updatePassword(@Param("id") Long id, @Param("passwordHash") String passwordHash);

    int updateProfile(Member member);

    int deleteById(@Param("id") Long id);

    /** 缴费/会员卡/团课预约/私教预约/打卡/训练记录 的总引用数。 */
    long countRelations(@Param("id") Long id);

    int maxMemberSeq();
}
