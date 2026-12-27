package com.gym.mapper;

import com.gym.pojo.Admin;
import com.gym.pojo.Coach;
import com.gym.pojo.Member;
import org.apache.ibatis.annotations.Param;

public interface AuthMapper {

    Admin findAdminByUsername(@Param("username") String username);

    Coach findCoachByUsername(@Param("username") String username);

    /** 会员账号可用自定义 username、member_no 或手机号。 */
    Member findMemberByAccount(@Param("account") String account);

    int countMemberByUsername(@Param("username") String username);

    int countMemberByMemberNo(@Param("memberNo") String memberNo);

    int countMemberByPhone(@Param("phone") String phone);
}
