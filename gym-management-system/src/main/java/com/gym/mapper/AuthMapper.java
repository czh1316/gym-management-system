package com.gym.mapper;

import com.gym.pojo.Admin;
import com.gym.pojo.Coach;
import com.gym.pojo.Member;
import org.apache.ibatis.annotations.Param;

public interface AuthMapper {

    Admin findAdminByUsername(@Param("username") String username);

    Coach findCoachByUsername(@Param("username") String username);

    /** 会员账号可用 member_no 或手机号。 */
    Member findMemberByAccount(@Param("account") String account);
}
