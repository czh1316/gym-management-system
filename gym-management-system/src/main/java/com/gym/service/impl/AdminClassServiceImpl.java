package com.gym.service.impl;

import com.gym.common.BusinessException;
import com.gym.common.PageResult;
import com.gym.common.Params;
import com.gym.common.Rules;
import com.gym.dto.Requests;
import com.gym.mapper.BookingMapper;
import com.gym.mapper.ClassMapper;
import com.gym.mapper.CoachMapper;
import com.gym.mapper.SlotMapper;
import com.gym.mapper.VenueMapper;
import com.gym.pojo.ClassBooking;
import com.gym.pojo.Coach;
import com.gym.pojo.CoachBooking;
import com.gym.pojo.CoachSlot;
import com.gym.pojo.FitnessClass;
import com.gym.pojo.Venue;
import com.gym.service.AdminClassService;
import com.gym.vo.BookingVO;
import com.gym.vo.ClassVO;
import com.gym.vo.ConflictVO;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 管理员：课程管理（含教练/场地冲突校验、取消释放名额）与全部预约管理。
 */
@Service
public class AdminClassServiceImpl implements AdminClassService {

    private static final Set<String> ALL_BOOKING_STATUSES =
            Set.of("CONFIRMED", "CANCELLED", "ATTENDED", "ABSENT", "COMPLETED");

    private final ClassMapper classMapper;
    private final BookingMapper bookingMapper;
    private final CoachMapper coachMapper;
    private final VenueMapper venueMapper;
    private final SlotMapper slotMapper;

    public AdminClassServiceImpl(ClassMapper classMapper, BookingMapper bookingMapper, CoachMapper coachMapper,
                                 VenueMapper venueMapper, SlotMapper slotMapper) {
        this.classMapper = classMapper;
        this.bookingMapper = bookingMapper;
        this.coachMapper = coachMapper;
        this.venueMapper = venueMapper;
        this.slotMapper = slotMapper;
    }

    // ==================== 课程管理 ====================

    @Override
    public PageResult<ClassVO> listClasses(String keyword, String scope, Integer page, Integer pageSize) {
        int p = Params.page(page);
        int ps = Params.pageSize(pageSize, 10);
        String sc = normalizeScope(scope, Rules.CLASS_SCOPES, "课程范围");
        Map<String, Object> q = new HashMap<>();
        q.put("keyword", Params.trimToNull(keyword));
        q.put("scope", sc);
        q.put("offset", Params.offset(p, ps));
        q.put("pageSize", ps);
        List<ClassVO> items = classMapper.findClasses(q);
        long total = classMapper.countClasses(q);
        return new PageResult<>(items, total, p, ps);
    }

    @Override
    @Transactional
    public ClassVO createClass(Requests.ClassRequest request) {
        ClassDraft draft = validateClassRequest(request);
        LocalDateTime now = LocalDateTime.now();
        if (!draft.startTime.isAfter(now)) {
            throw BusinessException.badRequest("开始时间必须晚于当前时间");
        }
        checkClassConflicts(draft, null);
        FitnessClass fitnessClass = new FitnessClass();
        fitnessClass.setName(draft.name);
        fitnessClass.setCategory(draft.category);
        fitnessClass.setCoachId(draft.coachId);
        fitnessClass.setVenueId(draft.venueId);
        fitnessClass.setStartTime(draft.startTime);
        fitnessClass.setEndTime(draft.endTime);
        fitnessClass.setCapacity(draft.capacity);
        fitnessClass.setBookedCount(0);
        fitnessClass.setCalories(draft.calories);
        fitnessClass.setDifficulty(draft.difficulty);
        fitnessClass.setDescription(draft.description);
        fitnessClass.setStatus("OPEN");
        int next = classMapper.maxClassSeq() + 1;
        fitnessClass.setClassNo("CLS" + Rules.padNumber(next, 3));
        classMapper.insert(fitnessClass);
        return classMapper.findClassVO(fitnessClass.getId());
    }

    @Override
    @Transactional
    public ClassVO updateClass(Long id, Requests.ClassRequest request) {
        FitnessClass existing = classMapper.findByIdForUpdate(id);
        if (existing == null) {
            throw BusinessException.notFound("课程不存在");
        }
        if ("CANCELLED".equals(existing.getStatus())) {
            throw BusinessException.badRequest("已取消的课程不可编辑");
        }
        LocalDateTime now = LocalDateTime.now();
        if (existing.getEndTime().isBefore(now)) {
            throw BusinessException.badRequest("已结束的课程不可编辑");
        }
        ClassDraft draft = validateClassRequest(request);
        if (!draft.endTime.isAfter(now)) {
            throw BusinessException.badRequest("结束时间必须晚于当前时间");
        }
        long confirmed = bookingMapper.countConfirmedClassBookings(id);
        if (draft.capacity < confirmed) {
            throw BusinessException.badRequest("容量不能小于当前已确认预约人数（" + confirmed + " 人）");
        }
        checkClassConflicts(draft, id);
        FitnessClass fitnessClass = new FitnessClass();
        fitnessClass.setId(id);
        fitnessClass.setName(draft.name);
        fitnessClass.setCategory(draft.category);
        fitnessClass.setCoachId(draft.coachId);
        fitnessClass.setVenueId(draft.venueId);
        fitnessClass.setStartTime(draft.startTime);
        fitnessClass.setEndTime(draft.endTime);
        fitnessClass.setCapacity(draft.capacity);
        fitnessClass.setCalories(draft.calories);
        fitnessClass.setDifficulty(draft.difficulty);
        fitnessClass.setDescription(draft.description);
        classMapper.update(fitnessClass);
        return classMapper.findClassVO(id);
    }

    @Override
    @Transactional
    public ClassVO cancelClass(Long id) {
        FitnessClass existing = classMapper.findByIdForUpdate(id);
        if (existing == null) {
            throw BusinessException.notFound("课程不存在");
        }
        if ("CANCELLED".equals(existing.getStatus())) {
            throw BusinessException.badRequest("课程已取消，请勿重复操作");
        }
        if (existing.getEndTime().isBefore(LocalDateTime.now())) {
            throw BusinessException.badRequest("已结束的课程不可取消");
        }
        bookingMapper.cancelConfirmedClassBookings(id);
        classMapper.cancelClass(id);
        return classMapper.findClassVO(id);
    }

    @Override
    @Transactional
    public void deleteClass(Long id) {
        FitnessClass existing = classMapper.findById(id);
        if (existing == null) {
            throw BusinessException.notFound("课程不存在");
        }
        if (bookingMapper.countNonCancelledClassBookings(id) > 0) {
            throw BusinessException.conflict("该课程已有预约，请先取消课程");
        }
        bookingMapper.deleteClassBookings(id);
        classMapper.deleteById(id);
    }

    private ClassDraft validateClassRequest(Requests.ClassRequest req) {
        if (req == null) {
            throw BusinessException.badRequest("请求参数不能为空");
        }
        ClassDraft d = new ClassDraft();
        d.name = Params.requireText(req.name(), "课程名称");
        if (d.name.length() > 100) {
            throw BusinessException.badRequest("课程名称不能超过 100 个字符");
        }
        d.category = Rules.requireIn(req.category(), Rules.COURSE_CATEGORIES, "课程分类");
        d.difficulty = Rules.requireIn(req.difficulty(), Rules.DIFFICULTIES, "课程难度");
        if (req.coachId() == null) {
            throw BusinessException.badRequest("请选择授课教练");
        }
        if (req.venueId() == null) {
            throw BusinessException.badRequest("请选择上课场地");
        }
        d.coachId = req.coachId();
        d.venueId = req.venueId();
        d.startTime = Params.requireDateTime(req.startTime(), "开始时间");
        d.endTime = Params.requireDateTime(req.endTime(), "结束时间");
        if (!d.startTime.isBefore(d.endTime)) {
            throw BusinessException.badRequest("下课时间必须晚于上课时间");
        }
        if (req.capacity() == null || req.capacity() <= 0) {
            throw BusinessException.badRequest("课程容量必须大于 0");
        }
        if (req.capacity() > 200) {
            throw BusinessException.badRequest("课程容量不能超过 200");
        }
        d.capacity = req.capacity();
        Integer calories = req.calories();
        if (calories == null) {
            throw BusinessException.badRequest("请填写消耗热量");
        }
        if (calories < 0 || calories > 5000) {
            throw BusinessException.badRequest("消耗热量需在 0-5000 千卡之间");
        }
        d.calories = calories;
        d.description = Params.optionalText(req.description());
        if (d.description != null && d.description.length() > 1000) {
            throw BusinessException.badRequest("课程简介不能超过 1000 个字符");
        }
        return d;
    }

    private void checkClassConflicts(ClassDraft d, Long excludeClassId) {
        Coach coach = coachMapper.findById(d.coachId);
        if (coach == null) {
            throw BusinessException.badRequest("教练不存在");
        }
        if (!"ACTIVE".equals(coach.getStatus())) {
            throw BusinessException.badRequest("该教练已停用，无法排课");
        }
        Venue venue = venueMapper.findById(d.venueId);
        if (venue == null) {
            throw BusinessException.badRequest("场地不存在");
        }
        if (!"ACTIVE".equals(venue.getStatus())) {
            throw BusinessException.badRequest("该场地当前不可用，无法排课");
        }
        List<ConflictVO> coachClasses = bookingMapper.findCoachClassConflicts(d.coachId, d.startTime, d.endTime, excludeClassId);
        if (!coachClasses.isEmpty()) {
            ConflictVO c = coachClasses.get(0);
            throw BusinessException.conflict("该教练在该时段已有课程安排（" + c.getName() + " "
                    + Rules.timeRange(c.getStartTime(), c.getEndTime()) + "），请调整时间");
        }
        List<ConflictVO> coachBookings = bookingMapper.findCoachBookingConflicts(d.coachId, d.startTime, d.endTime);
        if (!coachBookings.isEmpty()) {
            ConflictVO c = coachBookings.get(0);
            throw BusinessException.conflict("该教练在该时段已有私教预约（"
                    + Rules.timeRange(c.getStartTime(), c.getEndTime()) + "），请调整时间");
        }
        List<ConflictVO> venueClasses = bookingMapper.findVenueClassConflicts(d.venueId, d.startTime, d.endTime, excludeClassId);
        if (!venueClasses.isEmpty()) {
            ConflictVO c = venueClasses.get(0);
            throw BusinessException.conflict("该场地在该时段已有课程安排（" + c.getName() + " "
                    + Rules.timeRange(c.getStartTime(), c.getEndTime()) + "），请调整时间");
        }
    }

    private String normalizeScope(String scope, Set<String> allowed, String label) {
        String sc = Params.trimToNull(scope);
        if (sc == null) {
            return "all";
        }
        sc = sc.toLowerCase();
        if (!allowed.contains(sc)) {
            throw BusinessException.badRequest(label + "不正确，可选值：" + String.join("、", allowed));
        }
        return sc;
    }

    // ==================== 预约管理 ====================

    @Override
    public PageResult<BookingVO> listBookings(String type, String keyword, String status, String scope,
                                              Integer page, Integer pageSize) {
        int p = Params.page(page);
        int ps = Params.pageSize(pageSize, 10);
        String tp = Params.trimToNull(type);
        if (tp == null) {
            tp = "ALL";
        } else {
            tp = tp.toUpperCase();
        }
        if (!Rules.BOOKING_TYPES.contains(tp)) {
            throw BusinessException.badRequest("预约类型不正确，可选值：ALL、CLASS、COACH");
        }
        String sc = normalizeScope(scope, Rules.BOOKING_SCOPES, "预约范围");
        String st = Params.trimToNull(status);
        if (st != null && !ALL_BOOKING_STATUSES.contains(st)) {
            throw BusinessException.badRequest("预约状态不正确");
        }
        Map<String, Object> q = new HashMap<>();
        q.put("type", tp);
        q.put("keyword", Params.trimToNull(keyword));
        q.put("status", st);
        q.put("scope", sc);
        q.put("offset", Params.offset(p, ps));
        q.put("pageSize", ps);
        q.put("orderAsc", false);
        List<BookingVO> items = bookingMapper.findBookings(q);
        long total = bookingMapper.countBookings(q);
        return new PageResult<>(items, total, p, ps);
    }

    @Override
    @Transactional
    public void cancelClassBooking(Long bookingId) {
        ClassBooking booking = bookingMapper.findClassBookingById(bookingId);
        if (booking == null) {
            throw BusinessException.notFound("团课预约不存在");
        }
        // 先锁课程行，再锁预约行，保证名额计数与明细一致（与会员端取消顺序一致）
        classMapper.findByIdForUpdate(booking.getClassId());
        ClassBooking locked = bookingMapper.findClassBookingForUpdate(bookingId);
        if (locked == null) {
            throw BusinessException.notFound("团课预约不存在");
        }
        if (!"CONFIRMED".equals(locked.getStatus())) {
            throw BusinessException.conflict("仅已确认且未开始的团课预约可取消，当前状态不可取消");
        }
        FitnessClass clazz = classMapper.findById(locked.getClassId());
        if (clazz == null) {
            throw BusinessException.notFound("课程不存在");
        }
        if (!clazz.getStartTime().isAfter(LocalDateTime.now())) {
            throw BusinessException.conflict("课程已开始，无法取消预约");
        }
        bookingMapper.cancelClassBooking(bookingId);
        int confirmed = (int) bookingMapper.countConfirmedClassBookings(locked.getClassId());
        classMapper.updateBookedCount(locked.getClassId(), confirmed);
    }

    @Override
    @Transactional
    public void cancelCoachBooking(Long bookingId) {
        CoachBooking booking = bookingMapper.findCoachBookingById(bookingId);
        if (booking == null) {
            throw BusinessException.notFound("私教预约不存在");
        }
        CoachSlot slot = slotMapper.findByIdForUpdate(booking.getSlotId());
        CoachBooking locked = bookingMapper.findCoachBookingForUpdate(bookingId);
        if (locked == null) {
            throw BusinessException.notFound("私教预约不存在");
        }
        if (!"CONFIRMED".equals(locked.getStatus())) {
            throw BusinessException.conflict("仅已确认且未开始的私教预约可取消，当前状态不可取消");
        }
        if (!locked.getStartTime().isAfter(LocalDateTime.now())) {
            throw BusinessException.conflict("预约已开始，无法取消");
        }
        bookingMapper.cancelCoachBooking(bookingId);
        if (slot != null) {
            slotMapper.updateStatus(slot.getId(), "AVAILABLE");
        }
    }

    private static class ClassDraft {
        String name;
        String category;
        Long coachId;
        Long venueId;
        LocalDateTime startTime;
        LocalDateTime endTime;
        Integer capacity;
        Integer calories;
        String difficulty;
        String description;
    }
}
