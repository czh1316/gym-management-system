package com.gym.mapper;

import com.gym.pojo.Admin;
import com.gym.pojo.Coach;
import com.gym.pojo.Member;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

public interface AuthMapper {

    @Select("SELECT * FROM admin WHERE username = #{username} LIMIT 1")
    Admin findAdminByUsername(@Param("username") String username);

    @Select("SELECT * FROM coach WHERE username = #{username} LIMIT 1")
    Coach findCoachByUsername(@Param("username") String username);

    /** 会员账号可用自定义 username、member_no 或手机号。 */
    @Select("SELECT * FROM member WHERE username = #{account} OR member_no = #{account} OR phone = #{account} LIMIT 1")
    Member findMemberByAccount(@Param("account") String account);

    @Select("SELECT COUNT(*) FROM member WHERE username = #{username}")
    int countMemberByUsername(@Param("username") String username);

    @Select("SELECT COUNT(*) FROM member WHERE member_no = #{memberNo}")
    int countMemberByMemberNo(@Param("memberNo") String memberNo);

    @Select("SELECT COUNT(*) FROM member WHERE phone = #{phone}")
    int countMemberByPhone(@Param("phone") String phone);
}
