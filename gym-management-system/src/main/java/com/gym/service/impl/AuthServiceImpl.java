package com.gym.service.impl;

import com.gym.common.BusinessException;
import com.gym.common.Params;
import com.gym.common.PasswordUtil;
import com.gym.common.Rules;
import com.gym.dto.Requests;
import com.gym.mapper.AuthMapper;
import com.gym.pojo.Admin;
import com.gym.pojo.Coach;
import com.gym.pojo.Member;
import com.gym.service.AuthService;
import com.gym.vo.LoginUser;
import org.springframework.stereotype.Service;

import java.util.Map;

/**
 * 登录认证：按角色校验账号密码（PBKDF2），停用/冻结账号禁止登录。
 */
@Service
public class AuthServiceImpl implements AuthService {

    /**
     * 兼容原源码的演示账号：管理员 1001/1002/1003，会员 202100788 等；
     * 登录后映射到当前演示数据中的账号，原源码账号仍可直接登录。
     */
    private static final Map<String, String> LEGACY_ADMINS = Map.of(
            "1001", "admin",
            "1002", "admin",
            "1003", "admin"
    );

    private static final Map<String, String> LEGACY_MEMBERS = Map.ofEntries(
            Map.entry("202100788", "M1001"),
            Map.entry("202009867", "M1002"),
            Map.entry("202106725", "M1003"),
            Map.entry("202121345", "M1004"),
            Map.entry("202123664", "M1005"),
            Map.entry("202132539", "M1006"),
            Map.entry("202153468", "M1007"),
            Map.entry("202156754", "M1008"),
            Map.entry("202176587", "M1009"),
            Map.entry("202183406", "M1010"),
            Map.entry("202186416", "M1011"),
            Map.entry("202189776", "M1012")
    );

    private final AuthMapper authMapper;

    public AuthServiceImpl(AuthMapper authMapper) {
        this.authMapper = authMapper;
    }

    @Override
    public LoginUser login(Requests.LoginRequest request) {
        if (request == null) {
            throw BusinessException.badRequest("请填写登录信息");
        }
        String role = Params.requireText(request.role(), "登录角色").toUpperCase();
        if (!Rules.ROLES.contains(role)) {
            throw BusinessException.badRequest("登录角色不正确");
        }
        String account = Params.requireText(request.account(), "账号");
        String password = request.password() == null ? "" : request.password();
        if (password.isEmpty()) {
            throw BusinessException.badRequest("请输入密码");
        }
        LoginUser user = new LoginUser();
        switch (role) {
            case "ADMIN" -> {
                Admin admin = authMapper.findAdminByUsername(LEGACY_ADMINS.getOrDefault(account, account));
                if (admin == null || !PasswordUtil.matches(password, admin.getPasswordHash())) {
                    throw BusinessException.unauthorized("账号或密码错误");
                }
                user.setId(admin.getId());
                user.setRole("ADMIN");
                user.setName(admin.getName());
                user.setAccount(admin.getUsername());
                user.setTitle("俱乐部管理员");
            }
            case "COACH" -> {
                Coach coach = authMapper.findCoachByUsername(account);
                if (coach == null || !PasswordUtil.matches(password, coach.getPasswordHash())) {
                    throw BusinessException.unauthorized("账号或密码错误");
                }
                if (!"ACTIVE".equals(coach.getStatus())) {
                    throw BusinessException.forbidden("账号已停用，请联系管理员");
                }
                user.setId(coach.getId());
                user.setRole("COACH");
                user.setName(coach.getName());
                user.setAccount(coach.getUsername());
                user.setTitle(coach.getTitle());
                user.setCoachNo(coach.getCoachNo());
            }
            case "MEMBER" -> {
                Member member = authMapper.findMemberByAccount(LEGACY_MEMBERS.getOrDefault(account, account));
                if (member == null || !PasswordUtil.matches(password, member.getPasswordHash())) {
                    throw BusinessException.unauthorized("账号或密码错误");
                }
                if ("FROZEN".equals(member.getStatus())) {
                    throw BusinessException.forbidden("账号已冻结，请联系管理员");
                }
                user.setId(member.getId());
                user.setRole("MEMBER");
                user.setName(member.getName());
                user.setAccount(member.getMemberNo());
                user.setTitle("会员");
                user.setMemberNo(member.getMemberNo());
            }
            default -> throw BusinessException.badRequest("登录角色不正确");
        }
        return user;
    }
}
