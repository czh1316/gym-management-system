package com.gym.service.impl;

import com.gym.common.BusinessException;
import com.gym.common.PageResult;
import com.gym.common.Params;
import com.gym.common.Rules;
import com.gym.dto.Requests;
import com.gym.mapper.BookingMapper;
import com.gym.mapper.CardMapper;
import com.gym.mapper.CheckinMapper;
import com.gym.mapper.ClassMapper;
import com.gym.mapper.CoachMapper;
import com.gym.mapper.EquipmentMapper;
import com.gym.mapper.MemberMapper;
import com.gym.mapper.SlotMapper;
import com.gym.mapper.StatsMapper;
import com.gym.mapper.TrainingRecordMapper;
import com.gym.mapper.VenueMapper;
import com.gym.pojo.Checkin;
import com.gym.pojo.ClassBooking;
import com.gym.pojo.Coach;
import com.gym.pojo.CoachBooking;
import com.gym.pojo.CoachSlot;
import com.gym.pojo.Equipment;
import com.gym.pojo.FitnessClass;
import com.gym.pojo.Member;
import com.gym.pojo.Venue;
import com.gym.service.MemberService;
import com.gym.vo.BookingVO;
import com.gym.vo.CheckinVO;
import com.gym.vo.ConflictVO;
import com.gym.vo.EquipmentBrief;
import com.gym.vo.MemberCardVO;
import com.gym.vo.MemberClassVO;
import com.gym.vo.MemberCoachVO;
import com.gym.vo.MemberEquipmentVO;
import com.gym.vo.MemberVO;
import com.gym.vo.MemberVenueVO;
import com.gym.vo.PlanVO;
import com.gym.vo.SlotVO;
import com.gym.vo.TrainingRecordVO;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;

/**
 * 会员端：首页、资料、打卡、课程/私教预约、会员卡。
 */
@Service
public class MemberServiceImpl implements MemberService {

    private static final DateTimeFormatter TS = DateTimeFormatter.ofPattern("yyyyMMddHHmmss");
    private static final String[] WEEK_NAMES = {"周一", "周二", "周三", "周四", "周五", "周六", "周日"};
    private static final Map<String, Integer> CALORIE_FACTOR = Map.of("LOW", 5, "MEDIUM", 7, "HIGH", 9);

    private final MemberMapper memberMapper;
    private final CardMapper cardMapper;
    private final CheckinMapper checkinMapper;
    private final VenueMapper venueMapper;
    private final EquipmentMapper equipmentMapper;
    private final BookingMapper bookingMapper;
    private final ClassMapper classMapper;
    private final CoachMapper coachMapper;
    private final SlotMapper slotMapper;
    private final TrainingRecordMapper trainingRecordMapper;
    private final StatsMapper statsMapper;
    private final StatsAssembler statsAssembler;

    public MemberServiceImpl(MemberMapper memberMapper, CardMapper cardMapper, CheckinMapper checkinMapper,
                             VenueMapper venueMapper, EquipmentMapper equipmentMapper, BookingMapper bookingMapper,
                             ClassMapper classMapper, CoachMapper coachMapper, SlotMapper slotMapper,
                             TrainingRecordMapper trainingRecordMapper, StatsMapper statsMapper,
                             StatsAssembler statsAssembler) {
        this.memberMapper = memberMapper;
        this.cardMapper = cardMapper;
        this.checkinMapper = checkinMapper;
        this.venueMapper = venueMapper;
        this.equipmentMapper = equipmentMapper;
        this.bookingMapper = bookingMapper;
        this.classMapper = classMapper;
        this.coachMapper = coachMapper;
        this.slotMapper = slotMapper;
        this.trainingRecordMapper = trainingRecordMapper;
        this.statsMapper = statsMapper;
        this.statsAssembler = statsAssembler;
    }

    // ==================== 首页 / 资料 ====================

    @Override
    public Map<String, Object> dashboard(Long memberId) {
        cardMapper.refreshExpiredCards();
        cardMapper.refreshExhaustedCards();
        MemberVO member = memberMapper.findMemberVO(memberId);
        if (member == null) {
            throw BusinessException.notFound("会员不存在");
        }
        List<MemberCardVO> cards = cardMapper.findCardsByMember(memberId);
        MemberCardVO activeCard = cardMapper.findActiveCard(memberId);

        Map<String, Object> rawStats = checkinMapper.memberStats(memberId);
        long totalCheckins = Rules.toLong(rawStats.get("totalCheckins"));
        long monthCheckins = Rules.toLong(rawStats.get("monthCheckins"));
        long trainingMinutes = Rules.toLong(rawStats.get("trainingMinutes"));
        long streakDays = computeStreak(checkinMapper.findCheckinDates(memberId));

        Map<String, Object> countQuery = new HashMap<>();
        countQuery.put("memberId", memberId);
        countQuery.put("type", "ALL");
        countQuery.put("scope", "upcoming");
        long upcomingCount = bookingMapper.countBookings(countQuery);

        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("upcomingBookings", upcomingCount);
        stats.put("totalCheckins", totalCheckins);
        stats.put("monthCheckins", monthCheckins);
        stats.put("streakDays", streakDays);
        stats.put("trainingMinutes", trainingMinutes);

        Map<String, Object> upcomingQuery = new HashMap<>();
        upcomingQuery.put("memberId", memberId);
        upcomingQuery.put("scope", "upcoming");
        upcomingQuery.put("orderAsc", true);
        upcomingQuery.put("limit", 4);
        List<BookingVO> upcomingBookings = bookingMapper.findBookings(upcomingQuery);
        BookingVO nextBooking = upcomingBookings.isEmpty() ? null : upcomingBookings.get(0);

        Map<String, Object> classQuery = new HashMap<>();
        classQuery.put("memberId", memberId);
        classQuery.put("offset", 0);
        classQuery.put("pageSize", 100);
        List<MemberClassVO> allFuture = classMapper.findMemberClasses(classQuery);
        List<MemberClassVO> recommended = new ArrayList<>();
        for (MemberClassVO c : allFuture) {
            if (recommended.size() >= 4) {
                break;
            }
            boolean booked = Boolean.TRUE.equals(c.getBooked());
            boolean conflict = Boolean.TRUE.equals(c.getConflict());
            boolean hasSeat = c.getAvailableSeats() != null && c.getAvailableSeats() > 0;
            if (!booked && !conflict && hasSeat) {
                recommended.add(c);
            }
        }

        Map<String, Object> recordQuery = new HashMap<>();
        recordQuery.put("memberId", memberId);
        recordQuery.put("offset", 0);
        recordQuery.put("pageSize", 3);
        List<TrainingRecordVO> recentRecords = trainingRecordMapper.findRecords(recordQuery);

        LocalDate today = LocalDate.now();
        Map<String, long[]> attendanceByDate = new HashMap<>();
        for (Map<String, Object> row : statsMapper.memberAttendance(memberId,
                today.minusDays(6).atStartOfDay(), today.plusDays(1).atStartOfDay())) {
            attendanceByDate.put(String.valueOf(row.get("date")),
                    new long[]{Rules.toLong(row.get("checkins")), Rules.toLong(row.get("minutes"))});
        }
        List<Map<String, Object>> attendance = new ArrayList<>();
        for (int i = 6; i >= 0; i--) {
            LocalDate date = today.minusDays(i);
            long[] pair = attendanceByDate.getOrDefault(date.toString(), new long[]{0L, 0L});
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("date", date.toString());
            row.put("label", WEEK_NAMES[date.getDayOfWeek().getValue() - 1]);
            row.put("minutes", pair[1]);
            row.put("checkins", pair[0]);
            attendance.add(row);
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("member", member);
        result.put("activeCard", activeCard);
        result.put("cards", cards);
        result.put("stats", stats);
        result.put("nextBooking", nextBooking);
        result.put("upcomingBookings", upcomingBookings);
        result.put("recommendedClasses", recommended);
        result.put("recentRecords", recentRecords);
        result.put("attendance", attendance);
        return result;
    }

    private long computeStreak(List<LocalDate> dates) {
        if (dates == null || dates.isEmpty()) {
            return 0L;
        }
        Set<LocalDate> set = new HashSet<>(dates);
        LocalDate cursor = LocalDate.now();
        if (!set.contains(cursor)) {
            cursor = cursor.minusDays(1);
            if (!set.contains(cursor)) {
                return 0L;
            }
        }
        long streak = 0L;
        while (set.contains(cursor)) {
            streak++;
            cursor = cursor.minusDays(1);
        }
        return streak;
    }

    @Override
    public MemberVO profile(Long memberId) {
        MemberVO vo = memberMapper.findMemberVO(memberId);
        if (vo == null) {
            throw BusinessException.notFound("会员不存在");
        }
        return vo;
    }

    @Override
    @Transactional
    public MemberVO updateProfile(Long memberId, Requests.ProfileRequest req) {
        Member existing = memberMapper.findById(memberId);
        if (existing == null) {
            throw BusinessException.notFound("会员不存在");
        }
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
        Member phoneOwner = memberMapper.findByPhone(phone);
        if (phoneOwner != null && !phoneOwner.getId().equals(memberId)) {
            throw BusinessException.conflict("手机号已被使用");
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
        Member member = new Member();
        member.setId(memberId);
        member.setName(name);
        member.setGender(gender);
        member.setAge(age);
        member.setHeightCm(height);
        member.setWeightKg(weight);
        member.setPhone(phone);
        member.setEmail(email);
        member.setEmergencyContact(emergencyContact);
        member.setNotes(notes);
        memberMapper.updateProfile(member);
        return memberMapper.findMemberVO(memberId);
    }

    @Override
    public List<MemberVenueVO> venues() {
        return venueMapper.findActiveVenues();
    }

    @Override
    public List<MemberEquipmentVO> equipment(Long venueId) {
        return equipmentMapper.findNormalEquipment(venueId);
    }

    // ==================== 打卡 ====================

    @Override
    public PageResult<CheckinVO> listCheckins(Long memberId, Integer page, Integer pageSize) {
        int p = Params.page(page);
        int ps = Params.pageSize(pageSize, 10);
        Map<String, Object> q = new HashMap<>();
        q.put("memberId", memberId);
        q.put("offset", Params.offset(p, ps));
        q.put("pageSize", ps);
        List<CheckinVO> items = checkinMapper.findCheckins(q);
        attachEquipment(items);
        long total = checkinMapper.countCheckins(q);
        return new PageResult<>(items, total, p, ps);
    }

    @Override
    @Transactional
    public CheckinVO createCheckin(Long memberId, Requests.CheckinRequest req) {
        if (req == null) {
            throw BusinessException.badRequest("请求参数不能为空");
        }
        requireActiveMemberForUpdate(memberId);
        if (req.venueId() == null) {
            throw BusinessException.badRequest("请选择打卡场地");
        }
        Venue venue = venueMapper.findById(req.venueId());
        if (venue == null) {
            throw BusinessException.badRequest("场地不存在");
        }
        if (!"ACTIVE".equals(venue.getStatus())) {
            throw BusinessException.badRequest("该场地当前不可用，暂无法打卡");
        }
        Integer duration = req.durationMinutes();
        if (duration == null) {
            throw BusinessException.badRequest("请填写打卡时长");
        }
        if (duration < 15 || duration > 240) {
            throw BusinessException.badRequest("打卡时长需在 15-240 分钟之间");
        }
        String intensity = Params.requireText(req.intensity(), "运动强度");
        if (!Rules.INTENSITIES.contains(intensity)) {
            throw BusinessException.badRequest("运动强度不正确，可选值：LOW、MEDIUM、HIGH");
        }
        String note = Params.optionalText(req.note());
        if (note != null && note.length() > 500) {
            throw BusinessException.badRequest("备注不能超过 500 个字符");
        }
        Set<Long> equipmentIdSet = new LinkedHashSet<>();
        if (req.equipmentIds() != null) {
            for (Long equipmentId : req.equipmentIds()) {
                if (equipmentId == null) {
                    throw BusinessException.badRequest("器械参数不正确");
                }
                equipmentIdSet.add(equipmentId);
            }
        }
        if (equipmentIdSet.size() > 5) {
            throw BusinessException.badRequest("最多选择 5 件器械");
        }
        if (!equipmentIdSet.isEmpty()) {
            List<Equipment> equipmentList = equipmentMapper.findByIds(new ArrayList<>(equipmentIdSet));
            if (equipmentList.size() != equipmentIdSet.size()) {
                throw BusinessException.badRequest("所选器械不存在，请刷新后重试");
            }
            for (Equipment equipment : equipmentList) {
                if (!"NORMAL".equals(equipment.getStatus())) {
                    throw BusinessException.badRequest("所选器械包含维修中或已报废的器械，请重新选择");
                }
            }
        }
        int calories = (int) Math.round(duration * CALORIE_FACTOR.get(intensity));
        Checkin checkin = new Checkin();
        checkin.setMemberId(memberId);
        checkin.setVenueId(req.venueId());
        checkin.setDurationMinutes(duration);
        checkin.setIntensity(intensity);
        checkin.setCalories(calories);
        checkin.setCheckinType("GYM");
        checkin.setNote(note);
        checkinMapper.insert(checkin);
        for (Long equipmentId : equipmentIdSet) {
            checkinMapper.insertCheckinEquipment(checkin.getId(), equipmentId);
        }
        return checkinDetail(checkin.getId());
    }

    private CheckinVO checkinDetail(Long checkinId) {
        CheckinVO vo = checkinMapper.findCheckinVO(checkinId);
        if (vo == null) {
            throw BusinessException.notFound("打卡记录不存在");
        }
        vo.setEquipment(checkinMapper.findEquipmentByCheckinId(checkinId));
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

    // ==================== 会员卡 ====================

    @Override
    public List<PlanVO> cardPlans() {
        return cardMapper.findActivePlans();
    }

    @Override
    public List<MemberCardVO> cards(Long memberId) {
        cardMapper.refreshExpiredCards();
        cardMapper.refreshExhaustedCards();
        return cardMapper.findCardsByMember(memberId);
    }

    // ==================== 团课 ====================

    @Override
    public PageResult<MemberClassVO> listClasses(Long memberId, String keyword, String category,
                                                 Integer page, Integer pageSize) {
        int p = Params.page(page);
        int ps = Params.pageSize(pageSize, 12);
        Map<String, Object> q = new HashMap<>();
        q.put("memberId", memberId);
        q.put("keyword", Params.trimToNull(keyword));
        q.put("category", Params.trimToNull(category));
        q.put("offset", Params.offset(p, ps));
        q.put("pageSize", ps);
        List<MemberClassVO> items = classMapper.findMemberClasses(q);
        long total = classMapper.countMemberClasses(q);
        return new PageResult<>(items, total, p, ps);
    }

    @Override
    @Transactional
    public BookingVO bookClass(Long memberId, Long classId) {
        requireActiveMemberForUpdate(memberId);
        FitnessClass fitnessClass = classMapper.findByIdForUpdate(classId);
        if (fitnessClass == null) {
            throw BusinessException.notFound("课程不存在");
        }
        if ("CANCELLED".equals(fitnessClass.getStatus())) {
            throw BusinessException.conflict("课程已取消，无法预约");
        }
        LocalDateTime now = LocalDateTime.now();
        if (!fitnessClass.getStartTime().isAfter(now)) {
            throw BusinessException.conflict("课程已开始或已结束，无法预约");
        }
        ClassBooking existing = bookingMapper.findActiveClassBooking(memberId, classId);
        if (existing != null) {
            throw BusinessException.conflict("你已预约该课程，请勿重复预约");
        }
        long confirmed = bookingMapper.countConfirmedClassBookings(classId);
        if (confirmed >= fitnessClass.getCapacity()) {
            throw BusinessException.conflict("课程名额已满，请选择其他课程");
        }
        List<ConflictVO> conflicts = bookingMapper.findMemberConflicts(memberId,
                fitnessClass.getStartTime(), fitnessClass.getEndTime(), null);
        if (!conflicts.isEmpty()) {
            throw BusinessException.conflict(memberConflictMessage(conflicts.get(0)));
        }
        ClassBooking booking = new ClassBooking();
        booking.setBookingNo(generateBookingNo("CB"));
        booking.setClassId(classId);
        booking.setMemberId(memberId);
        booking.setStatus("CONFIRMED");
        bookingMapper.insertClassBooking(booking);
        classMapper.updateBookedCount(classId, (int) confirmed + 1);
        return bookingMapper.findClassBookingVO(booking.getId());
    }

    @Override
    public PageResult<BookingVO> listClassBookings(Long memberId, String scope, Integer page, Integer pageSize) {
        int p = Params.page(page);
        int ps = Params.pageSize(pageSize, 10);
        String sc = normalizeScope(scope);
        Map<String, Object> q = new HashMap<>();
        q.put("memberId", memberId);
        q.put("type", "CLASS");
        q.put("scope", sc);
        q.put("offset", Params.offset(p, ps));
        q.put("pageSize", ps);
        q.put("orderAsc", "upcoming".equals(sc));
        List<BookingVO> items = bookingMapper.findBookings(q);
        long total = bookingMapper.countBookings(q);
        return new PageResult<>(items, total, p, ps);
    }

    @Override
    @Transactional
    public void cancelClassBooking(Long memberId, Long bookingId) {
        ClassBooking booking = bookingMapper.findClassBookingById(bookingId);
        if (booking == null) {
            throw BusinessException.notFound("团课预约不存在");
        }
        if (!booking.getMemberId().equals(memberId)) {
            throw BusinessException.forbidden("无权取消他人的预约");
        }
        // 先锁课程行，再锁预约行（与管理员取消保持同一加锁顺序，避免死锁）
        classMapper.findByIdForUpdate(booking.getClassId());
        ClassBooking locked = bookingMapper.findClassBookingForUpdate(bookingId);
        if (locked == null) {
            throw BusinessException.notFound("团课预约不存在");
        }
        if (!"CONFIRMED".equals(locked.getStatus())) {
            if ("CANCELLED".equals(locked.getStatus())) {
                throw BusinessException.conflict("该预约已取消，请勿重复操作");
            }
            throw BusinessException.conflict("仅已确认且未开始的预约可取消");
        }
        FitnessClass fitnessClass = classMapper.findById(locked.getClassId());
        if (fitnessClass == null) {
            throw BusinessException.notFound("课程不存在");
        }
        if (!fitnessClass.getStartTime().isAfter(LocalDateTime.now())) {
            throw BusinessException.conflict("课程已开始，无法取消预约");
        }
        bookingMapper.cancelClassBooking(bookingId);
        long confirmed = bookingMapper.countConfirmedClassBookings(locked.getClassId());
        classMapper.updateBookedCount(locked.getClassId(), (int) confirmed);
    }

    // ==================== 私教 ====================

    @Override
    public List<MemberCoachVO> coaches(String keyword, String specialty) {
        List<MemberCoachVO> list = coachMapper.findMemberCoaches(Params.trimToNull(keyword), Params.trimToNull(specialty));
        for (MemberCoachVO vo : list) {
            vo.setStudentCount(coachMapper.countStudents(vo.getId()));
        }
        return list;
    }

    @Override
    public List<SlotVO> coachSlots(Long coachId) {
        Coach coach = coachMapper.findById(coachId);
        if (coach == null) {
            throw BusinessException.notFound("教练不存在");
        }
        if (!"ACTIVE".equals(coach.getStatus())) {
            throw BusinessException.badRequest("该教练已停用，暂不可预约");
        }
        return slotMapper.findAvailableSlots(coachId);
    }

    @Override
    @Transactional
    public BookingVO bookCoach(Long memberId, Requests.CoachBookingRequest req) {
        if (req == null || req.slotId() == null) {
            throw BusinessException.badRequest("请选择可约时段");
        }
        requireActiveMemberForUpdate(memberId);
        CoachSlot slot = slotMapper.findByIdForUpdate(req.slotId());
        if (slot == null) {
            throw BusinessException.notFound("可约时段不存在");
        }
        if (!"AVAILABLE".equals(slot.getStatus())) {
            throw BusinessException.conflict("该时段已被预约，请选择其他时段");
        }
        LocalDateTime now = LocalDateTime.now();
        if (!slot.getStartTime().isAfter(now)) {
            throw BusinessException.conflict("该时段已过期，无法预约");
        }
        Coach coach = coachMapper.findById(slot.getCoachId());
        if (coach == null) {
            throw BusinessException.notFound("教练不存在");
        }
        if (!"ACTIVE".equals(coach.getStatus())) {
            throw BusinessException.conflict("该教练已停用，暂不可预约");
        }
        List<ConflictVO> conflicts = bookingMapper.findMemberConflicts(memberId,
                slot.getStartTime(), slot.getEndTime(), null);
        if (!conflicts.isEmpty()) {
            throw BusinessException.conflict(memberConflictMessage(conflicts.get(0)));
        }
        List<ConflictVO> coachClasses = bookingMapper.findCoachClassConflicts(slot.getCoachId(),
                slot.getStartTime(), slot.getEndTime(), null);
        if (!coachClasses.isEmpty()) {
            throw BusinessException.conflict("教练在该时段已有课程安排，请选择其他时段");
        }
        List<ConflictVO> coachBookings = bookingMapper.findCoachBookingConflicts(slot.getCoachId(),
                slot.getStartTime(), slot.getEndTime());
        if (!coachBookings.isEmpty()) {
            throw BusinessException.conflict("教练在该时段已有其他私教预约，请选择其他时段");
        }
        String focus = Params.optionalText(req.focus());
        if (focus != null && focus.length() > 200) {
            throw BusinessException.badRequest("训练目标不能超过 200 个字符");
        }
        String note = Params.optionalText(req.note());
        if (note != null && note.length() > 500) {
            throw BusinessException.badRequest("备注不能超过 500 个字符");
        }
        CoachBooking booking = new CoachBooking();
        booking.setBookingNo(generateBookingNo("PB"));
        booking.setMemberId(memberId);
        booking.setCoachId(slot.getCoachId());
        booking.setSlotId(slot.getId());
        booking.setStartTime(slot.getStartTime());
        booking.setEndTime(slot.getEndTime());
        booking.setFocus(focus);
        booking.setNote(note);
        booking.setStatus("CONFIRMED");
        bookingMapper.insertCoachBooking(booking);
        slotMapper.updateStatus(slot.getId(), "BOOKED");
        return bookingMapper.findCoachBookingVO(booking.getId());
    }

    @Override
    public PageResult<BookingVO> listCoachBookings(Long memberId, String scope, Integer page, Integer pageSize) {
        int p = Params.page(page);
        int ps = Params.pageSize(pageSize, 10);
        String sc = normalizeScope(scope);
        Map<String, Object> q = new HashMap<>();
        q.put("memberId", memberId);
        q.put("type", "COACH");
        q.put("scope", sc);
        q.put("offset", Params.offset(p, ps));
        q.put("pageSize", ps);
        q.put("orderAsc", "upcoming".equals(sc));
        List<BookingVO> items = bookingMapper.findBookings(q);
        long total = bookingMapper.countBookings(q);
        return new PageResult<>(items, total, p, ps);
    }

    @Override
    @Transactional
    public void cancelCoachBooking(Long memberId, Long bookingId) {
        CoachBooking booking = bookingMapper.findCoachBookingById(bookingId);
        if (booking == null) {
            throw BusinessException.notFound("私教预约不存在");
        }
        if (!booking.getMemberId().equals(memberId)) {
            throw BusinessException.forbidden("无权取消他人的预约");
        }
        CoachSlot slot = slotMapper.findByIdForUpdate(booking.getSlotId());
        CoachBooking locked = bookingMapper.findCoachBookingForUpdate(bookingId);
        if (locked == null) {
            throw BusinessException.notFound("私教预约不存在");
        }
        if (!"CONFIRMED".equals(locked.getStatus())) {
            if ("CANCELLED".equals(locked.getStatus())) {
                throw BusinessException.conflict("该预约已取消，请勿重复操作");
            }
            throw BusinessException.conflict("仅已确认且未开始的预约可取消");
        }
        if (!locked.getStartTime().isAfter(LocalDateTime.now())) {
            throw BusinessException.conflict("预约已开始，无法取消");
        }
        bookingMapper.cancelCoachBooking(bookingId);
        if (slot != null) {
            slotMapper.updateStatus(slot.getId(), "AVAILABLE");
        }
    }

    // ==================== 公共校验 ====================

    /**
     * 预约/打卡资格：会员 ACTIVE 且至少有一张有效会员卡；锁定会员行以串行化同一会员的并发预约。
     */
    private Member requireActiveMemberForUpdate(Long memberId) {
        Member member = memberMapper.findByIdForUpdate(memberId);
        if (member == null) {
            throw BusinessException.notFound("会员不存在");
        }
        if (!"ACTIVE".equals(member.getStatus())) {
            throw BusinessException.badRequest("账号已冻结，请联系管理员");
        }
        cardMapper.refreshExpiredCards();
        cardMapper.refreshExhaustedCards();
        if (cardMapper.countValidActiveCards(memberId) == 0) {
            throw BusinessException.badRequest("请先开通或续费会员卡");
        }
        return member;
    }

    private String normalizeScope(String scope) {
        String sc = Params.trimToNull(scope);
        if (sc == null) {
            return "all";
        }
        sc = sc.toLowerCase();
        if (!Rules.BOOKING_SCOPES.contains(sc)) {
            throw BusinessException.badRequest("预约范围不正确，可选值：upcoming、history、all");
        }
        return sc;
    }

    private String memberConflictMessage(ConflictVO conflict) {
        return "该时段你已有其他预约（" + conflict.getName() + " "
                + Rules.timeRange(conflict.getStartTime(), conflict.getEndTime()) + "），请调整时间";
    }

    private String generateBookingNo(String prefix) {
        return prefix + LocalDateTime.now().format(TS) + String.format("%06d", ThreadLocalRandom.current().nextInt(1000000));
    }
}
