package com.gym.service.impl;

import com.gym.common.BusinessException;
import com.gym.common.Params;
import com.gym.common.PasswordUtil;
import com.gym.common.Rules;
import com.gym.dto.Requests;
import com.gym.mapper.AuthMapper;
import com.gym.mapper.MemberMapper;
import com.gym.pojo.Admin;
import com.gym.pojo.Coach;
import com.gym.pojo.Member;
import com.gym.service.AuthService;
import com.gym.vo.LoginUser;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.Map;

/**
 * 登录认证与会员自助注册：PBKDF2 存密码，停用/冻结账号禁止登录。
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
    private final MemberMapper memberMapper;

    public AuthServiceImpl(AuthMapper authMapper, MemberMapper memberMapper) {
        this.authMapper = authMapper;
        this.memberMapper = memberMapper;
    }

    /**
     * 会员自助注册：用户自定义登录账号、姓名、手机号与密码，生成会员号后自动登录。
     * 管理员、教练账号仍由后台创建，不开放自助注册。
     */
    @Override
    @Transactional
    public LoginUser register(Requests.RegisterRequest request) {
        if (request == null) {
            throw BusinessException.badRequest("请填写注册信息");
        }
        String username = Params.requireText(request.username(), "账号");
        if (!Rules.MEMBER_USERNAME_PATTERN.matcher(username).matches()) {
            throw BusinessException.badRequest("账号需为 3-20 位字母、数字、下划线或中文，且以字母或中文开头");
        }
        if (username.matches("(?i)^m\\d+$")) {
            throw BusinessException.badRequest("账号不能使用会员号格式，请更换");
        }
        String name = Params.requireText(request.name(), "姓名");
        if (name.length() > 50) {
            throw BusinessException.badRequest("姓名不能超过 50 个字符");
        }
        String gender = Rules.optionalIn(request.gender(), Rules.GENDERS, "性别", "男");
        String phone = Params.requireText(request.phone(), "手机号");
        if (!Rules.MOBILE_PHONE_PATTERN.matcher(phone).matches()) {
            throw BusinessException.badRequest("请输入正确的 11 位手机号");
        }
        String password = request.password() == null ? "" : request.password();
        if (password.isBlank()) {
            throw BusinessException.badRequest("请输入密码");
        }
        if (password.length() < 6 || password.length() > 50) {
            throw BusinessException.badRequest("密码长度需为 6-50 位");
        }
        if (authMapper.countMemberByUsername(username) > 0 || authMapper.countMemberByMemberNo(username) > 0) {
            throw BusinessException.conflict("账号已被注册，请更换");
        }
        if (authMapper.countMemberByPhone(phone) > 0) {
            throw BusinessException.conflict("手机号已被注册");
        }

        Member member = new Member();
        member.setUsername(username);
        member.setName(name);
        member.setGender(gender);
        member.setPhone(phone);
        member.setStatus("ACTIVE");
        member.setJoinedAt(LocalDate.now());
        member.setPasswordHash(PasswordUtil.hash(password));
        member.setMemberNo("M" + Rules.padNumber(memberMapper.maxMemberSeq() + 1, 4));
        try {
            memberMapper.insert(member);
        } catch (DuplicateKeyException ex) {
            throw BusinessException.conflict("账号或手机号已被注册，请更换后重试");
        }
        return memberUser(member);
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
                user = memberUser(member);
            }
            default -> throw BusinessException.badRequest("登录角色不正确");
        }
        return user;
    }

    private LoginUser memberUser(Member member) {
        LoginUser user = new LoginUser();
        user.setId(member.getId());
        user.setRole("MEMBER");
        user.setName(member.getName());
        user.setAccount(Params.trimToNull(member.getUsername()) == null ? member.getMemberNo() : member.getUsername());
        user.setTitle("会员");
        user.setMemberNo(member.getMemberNo());
        return user;
    }
}
