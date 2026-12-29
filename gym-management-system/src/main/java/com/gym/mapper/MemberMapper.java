package com.gym.mapper;

import com.gym.pojo.Member;
import com.gym.vo.MemberVO;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;
import java.util.Map;

public interface MemberMapper {

    List<MemberVO> findMembers(Map<String, Object> q);

    long countMembers(Map<String, Object> q);

    List<Map<String, Object>> findOptions(@Param("keyword") String keyword);

    MemberVO findMemberVO(@Param("id") Long id);

    @Select("SELECT * FROM member WHERE id = #{id}")
    Member findById(@Param("id") Long id);

    @Select("SELECT * FROM member WHERE id = #{id} FOR UPDATE")
    Member findByIdForUpdate(@Param("id") Long id);

    @Select("SELECT * FROM member WHERE phone = #{phone} LIMIT 1")
    Member findByPhone(@Param("phone") String phone);

    int insert(Member member);

    int update(Member member);

    @Update("UPDATE member SET status = #{status}, updated_at = NOW() WHERE id = #{id}")
    int updateStatus(@Param("id") Long id, @Param("status") String status);

    @Update("UPDATE member SET password_hash = #{passwordHash}, updated_at = NOW() WHERE id = #{id}")
    int updatePassword(@Param("id") Long id, @Param("passwordHash") String passwordHash);

    int updateProfile(Member member);

    @Delete("DELETE FROM member WHERE id = #{id}")
    int deleteById(@Param("id") Long id);

    /** 缴费/会员卡/团课预约/私教预约/打卡/训练记录/反馈 的总引用数。 */
    long countRelations(@Param("id") Long id);

    int maxMemberSeq();
}
