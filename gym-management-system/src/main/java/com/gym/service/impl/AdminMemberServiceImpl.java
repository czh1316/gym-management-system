package com.gym.service.impl;

import com.gym.common.BusinessException;
import com.gym.common.PageResult;
import com.gym.common.Params;
import com.gym.common.PasswordUtil;
import com.gym.common.Rules;
import com.gym.dto.Requests;
import com.gym.mapper.BookingMapper;
import com.gym.mapper.CardMapper;
import com.gym.mapper.CheckinMapper;
import com.gym.mapper.CoachMapper;
import com.gym.mapper.MemberMapper;
import com.gym.mapper.SlotMapper;
import com.gym.pojo.Coach;
import com.gym.pojo.Member;
import com.gym.service.AdminMemberService;
import com.gym.vo.BookingVO;
import com.gym.vo.CheckinVO;
import com.gym.vo.CoachVO;
import com.gym.vo.EquipmentBrief;
import com.gym.vo.MemberCardVO;
import com.gym.vo.MemberVO;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 管理员：会员管理、教练管理。
 */
@Service
public class AdminMemberServiceImpl implements AdminMemberService {

    private static final String DEFAULT_PASSWORD = "123456";

    private final MemberMapper memberMapper;
    private final CoachMapper coachMapper;
    private final CardMapper cardMapper;
    private final CheckinMapper checkinMapper;
    private final BookingMapper bookingMapper;
    private final SlotMapper slotMapper;

    public AdminMemberServiceImpl(MemberMapper memberMapper, CoachMapper coachMapper, CardMapper cardMapper,
                                  CheckinMapper checkinMapper, BookingMapper bookingMapper, SlotMapper slotMapper) {
        this.memberMapper = memberMapper;
        this.coachMapper = coachMapper;
        this.cardMapper = cardMapper;
        this.checkinMapper = checkinMapper;
        this.bookingMapper = bookingMapper;
        this.slotMapper = slotMapper;
    }

    // ==================== 会员 ====================

    @Override
    public PageResult<MemberVO> listMembers(String keyword, String status, Integer page, Integer pageSize) {
        int p = Params.page(page);
        int ps = Params.pageSize(pageSize, 10);
        Map<String, Object> q = new HashMap<>();
        q.put("keyword", Params.trimToNull(keyword));
        q.put("status", Params.trimToNull(status));
        q.put("offset", Params.offset(p, ps));
        q.put("pageSize", ps);
        List<MemberVO> items = memberMapper.findMembers(q);
        long total = memberMapper.countMembers(q);
        return new PageResult<>(items, total, p, ps);
    }

    @Override
    public List<Map<String, Object>> memberOptions(String keyword) {
        return memberMapper.findOptions(Params.trimToNull(keyword));
    }

    @Override
    public Map<String, Object> memberDetail(Long id) {
        MemberVO member = memberMapper.findMemberVO(id);
        if (member == null) {
            throw BusinessException.notFound("会员不存在");
        }
        cardMapper.refreshExpiredCards();
        cardMapper.refreshExhaustedCards();
        List<MemberCardVO> cards = cardMapper.findCardsByMember(id);

        Map<String, Object> cq = new HashMap<>();
        cq.put("memberId", id);
        cq.put("offset", 0);
        cq.put("pageSize", 8);
        List<CheckinVO> checkins = checkinMapper.findCheckins(cq);
        attachEquipment(checkins);

        Map<String, Object> bq = new HashMap<>();
        bq.put("memberId", id);
        bq.put("offset", 0);
        bq.put("pageSize", 8);
        bq.put("orderAsc", false);
        List<BookingVO> bookings = bookingMapper.findBookings(bq);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("member", member);
        result.put("cards", cards);
        result.put("checkins", checkins);
        result.put("bookings", bookings);
        return result;
    }

    @Override
    @Transactional
    public MemberVO createMember(Requests.MemberRequest request) {
        Member member = buildMember(request, null);
        Member existingPhone = memberMapper.findByPhone(member.getPhone());
        if (existingPhone != null) {
            throw BusinessException.conflict("手机号已被使用");
        }
        int next = memberMapper.maxMemberSeq() + 1;
        member.setMemberNo("M" + Rules.padNumber(next, 4));
        member.setPasswordHash(PasswordUtil.hash(extractInitialPassword(request)));
        memberMapper.insert(member);
        return memberMapper.findMemberVO(member.getId());
    }

    @Override
    @Transactional
    public MemberVO updateMember(Long id, Requests.MemberRequest request) {
        Member existing = memberMapper.findById(id);
        if (existing == null) {
            throw BusinessException.notFound("会员不存在");
        }
        Member member = buildMember(request, existing);
        Member phoneOwner = memberMapper.findByPhone(member.getPhone());
        if (phoneOwner != null && !phoneOwner.getId().equals(id)) {
            throw BusinessException.conflict("手机号已被使用");
        }
        member.setId(id);
        memberMapper.update(member);
        return memberMapper.findMemberVO(id);
    }

    @Override
    @Transactional
    public MemberVO updateMemberStatus(Long id, String status) {
        Member existing = memberMapper.findById(id);
        if (existing == null) {
            throw BusinessException.notFound("会员不存在");
        }
        String target = Rules.requireIn(status, Rules.MEMBER_STATUSES, "会员状态");
        memberMapper.updateStatus(id, target);
        return memberMapper.findMemberVO(id);
    }

    @Override
    @Transactional
    public Map<String, Object> resetMemberPassword(Long id) {
        Member existing = memberMapper.findById(id);
        if (existing == null) {
            throw BusinessException.notFound("会员不存在");
        }
        memberMapper.updatePassword(id, PasswordUtil.hash(DEFAULT_PASSWORD));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("password", DEFAULT_PASSWORD);
        return result;
    }

    @Override
    @Transactional
    public void deleteMember(Long id) {
        Member existing = memberMapper.findById(id);
        if (existing == null) {
            throw BusinessException.notFound("会员不存在");
        }
        if (memberMapper.countRelations(id) > 0) {
            throw BusinessException.conflict("该会员已有业务记录，建议改为冻结");
        }
        memberMapper.deleteById(id);
    }

    private Member buildMember(Requests.MemberRequest req, Member existing) {
        if (req == null) {
            throw BusinessException.badRequest("请求参数不能为空");
        }
        String name = Params.requireText(req.name(), "姓名");
        if (name.length() > 50) {
            throw BusinessException.badRequest("姓名不能超过 50 个字符");
        }
        String gender = Rules.requireIn(req.gender(), Rules.GENDERS, "性别");
        Integer age = req.age();
        if (age == null) {
            throw BusinessException.badRequest("请填写年龄");
        }
        if (age < 1 || age > 120) {
            throw BusinessException.badRequest("年龄需在 1-120 之间");
        }
        BigDecimal height = req.heightCm();
        if (height == null) {
            throw BusinessException.badRequest("请填写身高");
        }
        if (height.compareTo(new BigDecimal("100")) < 0 || height.compareTo(new BigDecimal("250")) > 0) {
            throw BusinessException.badRequest("身高需在 100-250cm 之间");
        }
        BigDecimal weight = req.weightKg();
        if (weight == null) {
            throw BusinessException.badRequest("请填写体重");
        }
        if (weight.compareTo(new BigDecimal("20")) < 0 || weight.compareTo(new BigDecimal("300")) > 0) {
            throw BusinessException.badRequest("体重需在 20-300kg 之间");
        }
        String phone = Params.requireText(req.phone(), "手机号");
        if (phone.length() > 20) {
            throw BusinessException.badRequest("手机号格式不正确");
        }
        String email = Params.optionalText(req.email());
        if (email != null && email.length() > 100) {
            throw BusinessException.badRequest("邮箱长度不能超过 100 个字符");
        }
        String emergencyContact = Params.optionalText(req.emergencyContact());
        if (emergencyContact != null && emergencyContact.length() > 100) {
            throw BusinessException.badRequest("紧急联系人长度不能超过 100 个字符");
        }
        String notes = Params.optionalText(req.notes());
        if (notes != null && notes.length() > 500) {
            throw BusinessException.badRequest("备注长度不能超过 500 个字符");
        }
        String fallbackStatus = existing == null ? "ACTIVE" : existing.getStatus();
        String status = Rules.optionalIn(req.status(), Rules.MEMBER_STATUSES, "会员状态", fallbackStatus);
        LocalDate joinedAt = Params.date(req.joinedAt(), "加入日期");
        if (joinedAt == null) {
            joinedAt = existing == null ? LocalDate.now() : existing.getJoinedAt();
        }
        Member member = new Member();
        member.setName(name);
        member.setGender(gender);
        member.setAge(age);
        member.setHeightCm(height);
        member.setWeightKg(weight);
        member.setPhone(phone);
        member.setEmail(email);
        member.setStatus(status);
        member.setJoinedAt(joinedAt);
        member.setEmergencyContact(emergencyContact);
        member.setNotes(notes);
        if (existing != null) {
            member.setMemberNo(existing.getMemberNo());
            member.setPasswordHash(existing.getPasswordHash());
        }
        return member;
    }

    private String extractInitialPassword(Requests.MemberRequest req) {
        String raw = Params.trimToNull(req.initialPassword());
        if (raw == null) {
            return DEFAULT_PASSWORD;
        }
        if (raw.length() < 6) {
            throw BusinessException.badRequest("初始密码长度不能少于 6 位");
        }
        if (raw.length() > 50) {
            throw BusinessException.badRequest("初始密码长度不能超过 50 位");
        }
        return raw;
    }

    // ==================== 教练 ====================

    @Override
    public PageResult<CoachVO> listCoaches(String keyword, String status, Integer page, Integer pageSize) {
        int p = Params.page(page);
        int ps = Params.pageSize(pageSize, 10);
        Map<String, Object> q = new HashMap<>();
        q.put("keyword", Params.trimToNull(keyword));
        q.put("status", Params.trimToNull(status));
        q.put("offset", Params.offset(p, ps));
        q.put("pageSize", ps);
        List<CoachVO> items = coachMapper.findCoaches(q);
        for (CoachVO vo : items) {
            vo.setStudentCount(coachMapper.countStudents(vo.getId()));
        }
        long total = coachMapper.countCoaches(q);
        return new PageResult<>(items, total, p, ps);
    }

    @Override
    public List<Map<String, Object>> coachOptions() {
        return coachMapper.findOptions();
    }

    @Override
    @Transactional
    public CoachVO createCoach(Requests.CoachRequest request) {
        Coach coach = buildCoach(request, null);
        String username = Params.trimToNull(request.username());
        if (username == null) {
            int next = coachMapper.maxUsernameSeq() + 1;
            username = "coach" + Rules.padNumber(next, 2);
        }
        if (username.length() < 3 || username.length() > 50) {
            throw BusinessException.badRequest("用户名长度需在 3-50 个字符之间");
        }
        if (coachMapper.countByUsername(username, null) > 0) {
            throw BusinessException.conflict("用户名已被使用");
        }
        if (coachMapper.countByPhone(coach.getPhone(), null) > 0) {
            throw BusinessException.conflict("手机号已被使用");
        }
        String rawPassword = Params.trimToNull(request.password());
        if (rawPassword != null && rawPassword.length() < 6) {
            throw BusinessException.badRequest("密码长度不能少于 6 位");
        }
        coach.setUsername(username);
        coach.setPasswordHash(PasswordUtil.hash(rawPassword == null ? DEFAULT_PASSWORD : rawPassword));
        int nextNo = coachMapper.maxCoachSeq() + 1;
        coach.setCoachNo("C" + Rules.padNumber(nextNo, 3));
        coachMapper.insert(coach);
        return getCoachVO(coach.getId());
    }

    @Override
    @Transactional
    public CoachVO updateCoach(Long id, Requests.CoachRequest request) {
        Coach existing = coachMapper.findById(id);
        if (existing == null) {
            throw BusinessException.notFound("教练不存在");
        }
        Coach coach = buildCoach(request, existing);
        if (coachMapper.countByPhone(coach.getPhone(), id) > 0) {
            throw BusinessException.conflict("手机号已被使用");
        }
        coach.setId(id);
        coach.setCoachNo(existing.getCoachNo());
        coach.setUsername(existing.getUsername());
        coach.setPasswordHash(existing.getPasswordHash());
        coachMapper.update(coach);
        return getCoachVO(id);
    }

    @Override
    @Transactional
    public CoachVO updateCoachStatus(Long id, String status) {
        Coach existing = coachMapper.findById(id);
        if (existing == null) {
            throw BusinessException.notFound("教练不存在");
        }
        String target = Rules.requireIn(status, Rules.COACH_STATUSES, "教练状态");
        coachMapper.updateStatus(id, target);
        return getCoachVO(id);
    }

    @Override
    @Transactional
    public Map<String, Object> resetCoachPassword(Long id) {
        Coach existing = coachMapper.findById(id);
        if (existing == null) {
            throw BusinessException.notFound("教练不存在");
        }
        coachMapper.updatePassword(id, PasswordUtil.hash(DEFAULT_PASSWORD));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("password", DEFAULT_PASSWORD);
        return result;
    }

    @Override
    @Transactional
    public void deleteCoach(Long id) {
        Coach existing = coachMapper.findById(id);
        if (existing == null) {
            throw BusinessException.notFound("教练不存在");
        }
        if (coachMapper.countRelations(id) > 0) {
            throw BusinessException.conflict("该教练已有业务记录，建议设为离职");
        }
        // 仅存在可约时段（无课程/预约/训练记录）时允许删除，同时清理其空时段
        slotMapper.deleteByCoachId(id);
        coachMapper.deleteById(id);
    }

    private Coach buildCoach(Requests.CoachRequest req, Coach existing) {
        if (req == null) {
            throw BusinessException.badRequest("请求参数不能为空");
        }
        String name = Params.requireText(req.name(), "姓名");
        if (name.length() > 50) {
            throw BusinessException.badRequest("姓名不能超过 50 个字符");
        }
        String gender = Rules.requireIn(req.gender(), Rules.GENDERS, "性别");
        String phone = Params.requireText(req.phone(), "手机号");
        if (phone.length() > 20) {
            throw BusinessException.badRequest("手机号格式不正确");
        }
        String email = Params.optionalText(req.email());
        if (email != null && email.length() > 100) {
            throw BusinessException.badRequest("邮箱长度不能超过 100 个字符");
        }
        String specialty = Params.requireText(req.specialty(), "擅长领域");
        if (specialty.length() > 100) {
            throw BusinessException.badRequest("擅长领域不能超过 100 个字符");
        }
        String title = Params.requireText(req.title(), "职称");
        if (title.length() > 100) {
            throw BusinessException.badRequest("职称不能超过 100 个字符");
        }
        Integer years = req.yearsExperience();
        if (years == null) {
            years = existing == null ? 0 : existing.getYearsExperience();
        }
        if (years < 0 || years > 60) {
            throw BusinessException.badRequest("从业年限需在 0-60 年之间");
        }
        BigDecimal rate = req.hourlyRate();
        if (rate == null) {
            rate = existing == null ? BigDecimal.ZERO : existing.getHourlyRate();
        }
        if (rate.compareTo(BigDecimal.ZERO) < 0) {
            throw BusinessException.badRequest("课时费不能为负数");
        }
        if (rate.compareTo(new BigDecimal("99999.99")) > 0) {
            throw BusinessException.badRequest("课时费超出合理范围");
        }
        rate = Rules.money(rate);
        String bio = Params.optionalText(req.bio());
        if (bio != null && bio.length() > 1000) {
            throw BusinessException.badRequest("个人简介不能超过 1000 个字符");
        }
        String fallbackStatus = existing == null ? "ACTIVE" : existing.getStatus();
        String status = Rules.optionalIn(req.status(), Rules.COACH_STATUSES, "教练状态", fallbackStatus);
        LocalDate hireDate = Params.date(req.hireDate(), "入职日期");
        if (hireDate == null) {
            hireDate = existing == null ? LocalDate.now() : existing.getHireDate();
        }
        Coach coach = new Coach();
        coach.setName(name);
        coach.setGender(gender);
        coach.setPhone(phone);
        coach.setEmail(email);
        coach.setSpecialty(specialty);
        coach.setTitle(title);
        coach.setYearsExperience(years);
        coach.setHourlyRate(rate);
        coach.setBio(bio);
        coach.setStatus(status);
        coach.setHireDate(hireDate);
        return coach;
    }

    private CoachVO getCoachVO(Long id) {
        CoachVO vo = coachMapper.findCoachVO(id);
        if (vo == null) {
            throw BusinessException.notFound("教练不存在");
        }
        vo.setStudentCount(coachMapper.countStudents(id));
        return vo;
    }

    private void attachEquipment(List<CheckinVO> checkins) {
        if (checkins == null) {
            return;
        }
        for (CheckinVO vo : checkins) {
            List<EquipmentBrief> equipment = checkinMapper.findEquipmentByCheckinId(vo.getId());
            vo.setEquipment(equipment);
        }
    }
}
