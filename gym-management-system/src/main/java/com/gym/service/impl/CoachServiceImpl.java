package com.gym.service.impl;

import com.gym.common.BusinessException;
import com.gym.common.PageResult;
import com.gym.common.Params;
import com.gym.common.Rules;
import com.gym.dto.Requests;
import com.gym.mapper.BookingMapper;
import com.gym.mapper.CheckinMapper;
import com.gym.mapper.CoachMapper;
import com.gym.mapper.MemberMapper;
import com.gym.mapper.SlotMapper;
import com.gym.mapper.StatsMapper;
import com.gym.mapper.TrainingRecordMapper;
import com.gym.pojo.Coach;
import com.gym.pojo.CoachSlot;
import com.gym.pojo.Member;
import com.gym.pojo.TrainingRecord;
import com.gym.service.CoachService;
import com.gym.vo.BookingVO;
import com.gym.vo.CheckinVO;
import com.gym.vo.EquipmentBrief;
import com.gym.vo.MemberVO;
import com.gym.vo.SlotVO;
import com.gym.vo.StudentVO;
import com.gym.vo.TrainingRecordVO;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 教练端：工作台、预约排期、学员、训练记录、可约时段。
 */
@Service
public class CoachServiceImpl implements CoachService {

    private final CoachMapper coachMapper;
    private final BookingMapper bookingMapper;
    private final MemberMapper memberMapper;
    private final CheckinMapper checkinMapper;
    private final TrainingRecordMapper trainingRecordMapper;
    private final SlotMapper slotMapper;
    private final StatsMapper statsMapper;

    public CoachServiceImpl(CoachMapper coachMapper, BookingMapper bookingMapper, MemberMapper memberMapper,
                            CheckinMapper checkinMapper, TrainingRecordMapper trainingRecordMapper,
                            SlotMapper slotMapper, StatsMapper statsMapper) {
        this.coachMapper = coachMapper;
        this.bookingMapper = bookingMapper;
        this.memberMapper = memberMapper;
        this.checkinMapper = checkinMapper;
        this.trainingRecordMapper = trainingRecordMapper;
        this.slotMapper = slotMapper;
        this.statsMapper = statsMapper;
    }

    // ==================== 工作台 ====================

    @Override
    public Map<String, Object> dashboard(Long coachId) {
        LocalDate today = LocalDate.now();
        YearMonth ym = YearMonth.now();
        LocalDateTime monthStart = ym.atDay(1).atStartOfDay();
        LocalDateTime monthEnd = ym.plusMonths(1).atDay(1).atStartOfDay();

        Map<String, Object> raw = statsMapper.coachStats(coachId, monthStart, monthEnd);
        long totalStudents = coachMapper.countStudents(coachId);
        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("todaySessions", Rules.toLong(raw.get("todaySessions")));
        stats.put("upcomingSessions", Rules.toLong(raw.get("upcomingSessions")));
        stats.put("totalStudents", totalStudents);
        stats.put("monthSessions", Rules.toLong(raw.get("monthSessions")));
        stats.put("monthCompleted", Rules.toLong(raw.get("monthCompleted")));
        stats.put("monthStudentCheckins", Rules.toLong(raw.get("monthStudentCheckins")));

        Map<String, Object> todayQuery = new HashMap<>();
        todayQuery.put("coachId", coachId);
        todayQuery.put("date", today.toString());
        todayQuery.put("excludeCancelled", true);
        todayQuery.put("orderAsc", true);
        List<BookingVO> todaySessions = bookingMapper.findBookings(todayQuery);

        Map<String, Object> upcomingQuery = new HashMap<>();
        upcomingQuery.put("coachId", coachId);
        upcomingQuery.put("scope", "upcoming");
        upcomingQuery.put("orderAsc", true);
        upcomingQuery.put("limit", 5);
        List<BookingVO> upcomingSessions = bookingMapper.findBookings(upcomingQuery);

        Map<String, Long> weeklyCounts = new HashMap<>();
        for (Map<String, Object> row : statsMapper.coachWeeklySessions(coachId,
                today.atStartOfDay(), today.plusDays(7).atStartOfDay())) {
            weeklyCounts.put(String.valueOf(row.get("date")), Rules.toLong(row.get("count")));
        }
        List<Map<String, Object>> weeklySessions = new ArrayList<>();
        for (int i = 0; i < 7; i++) {
            LocalDate date = today.plusDays(i);
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("date", date.toString());
            row.put("label", Rules.mmdd(date));
            row.put("count", weeklyCounts.getOrDefault(date.toString(), 0L));
            weeklySessions.add(row);
        }

        List<Map<String, Object>> studentActivity = statsMapper.coachStudentActivity(coachId, 5);
        for (Map<String, Object> row : studentActivity) {
            row.put("memberId", Rules.toLong(row.get("memberId")));
            row.put("checkins", Rules.toLong(row.get("checkins")));
            row.put("sessions", Rules.toLong(row.get("sessions")));
        }

        Map<String, Object> recordQuery = new HashMap<>();
        recordQuery.put("coachId", coachId);
        recordQuery.put("offset", 0);
        recordQuery.put("pageSize", 4);
        List<TrainingRecordVO> recentRecords = trainingRecordMapper.findRecords(recordQuery);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("stats", stats);
        result.put("todaySessions", todaySessions);
        result.put("upcomingSessions", upcomingSessions);
        result.put("weeklySessions", weeklySessions);
        result.put("studentActivity", studentActivity);
        result.put("recentRecords", recentRecords);
        return result;
    }

    // ==================== 预约排期 ====================

    @Override
    public PageResult<BookingVO> listBookings(Long coachId, String type, String scope, Integer page, Integer pageSize) {
        int p = Params.page(page);
        int ps = Params.pageSize(pageSize, 10);
        String tp = Params.trimToNull(type);
        tp = tp == null ? "ALL" : tp.toUpperCase();
        if (!Rules.BOOKING_TYPES.contains(tp)) {
            throw BusinessException.badRequest("预约类型不正确，可选值：ALL、CLASS、COACH");
        }
        String sc = Params.trimToNull(scope);
        sc = sc == null ? "all" : sc.toLowerCase();
        if (!Rules.BOOKING_SCOPES.contains(sc)) {
            throw BusinessException.badRequest("预约范围不正确，可选值：upcoming、history、all");
        }
        Map<String, Object> q = new HashMap<>();
        q.put("coachId", coachId);
        q.put("type", tp);
        q.put("scope", sc);
        q.put("offset", Params.offset(p, ps));
        q.put("pageSize", ps);
        q.put("orderAsc", "upcoming".equals(sc));
        List<BookingVO> items = bookingMapper.findBookings(q);
        long total = bookingMapper.countBookings(q);
        return new PageResult<>(items, total, p, ps);
    }

    // ==================== 学员 ====================

    @Override
    public PageResult<StudentVO> listStudents(Long coachId, String keyword, Integer page, Integer pageSize) {
        int p = Params.page(page);
        int ps = Params.pageSize(pageSize, 10);
        List<StudentVO> all = coachMapper.findStudents(coachId, Params.trimToNull(keyword));
        int total = all.size();
        int from = Math.min(Params.offset(p, ps), total);
        int to = Math.min(from + ps, total);
        return new PageResult<>(new ArrayList<>(all.subList(from, to)), total, p, ps);
    }

    @Override
    public Map<String, Object> studentDetail(Long coachId, Long memberId) {
        MemberVO member = memberMapper.findMemberVO(memberId);
        if (member == null) {
            throw BusinessException.notFound("会员不存在");
        }
        if (coachMapper.countStudentRelation(coachId, memberId) == 0) {
            throw BusinessException.forbidden("该会员不是你的学员，无权查看");
        }
        Map<String, Object> rawStats = checkinMapper.memberStats(memberId);
        long totalCheckins = Rules.toLong(rawStats.get("totalCheckins"));
        long trainingMinutes = Rules.toLong(rawStats.get("trainingMinutes"));
        double avgDuration = totalCheckins > 0 ? Rules.round1(trainingMinutes * 1.0 / totalCheckins) : 0.0;

        Map<String, Object> bq = new HashMap<>();
        bq.put("memberId", memberId);
        bq.put("coachId", coachId);
        bq.put("orderAsc", false);
        List<BookingVO> bookings = bookingMapper.findBookings(bq);
        long coachSessions = 0L;
        long classSessions = 0L;
        for (BookingVO booking : bookings) {
            if ("CANCELLED".equals(booking.getStatus())) {
                continue;
            }
            if ("COACH".equals(booking.getType())) {
                coachSessions++;
            } else if ("CLASS".equals(booking.getType())) {
                classSessions++;
            }
        }
        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("totalCheckins", totalCheckins);
        stats.put("avgDuration", avgDuration);
        stats.put("coachSessions", coachSessions);
        stats.put("classSessions", classSessions);
        stats.put("totalSessions", coachSessions + classSessions);

        Map<String, Object> cq = new HashMap<>();
        cq.put("memberId", memberId);
        cq.put("offset", 0);
        cq.put("pageSize", 20);
        List<CheckinVO> checkins = checkinMapper.findCheckins(cq);
        attachEquipment(checkins);

        Map<String, Object> rq = new HashMap<>();
        rq.put("coachId", coachId);
        rq.put("memberId", memberId);
        rq.put("offset", 0);
        rq.put("pageSize", 1000);
        List<TrainingRecordVO> trainingRecords = trainingRecordMapper.findRecords(rq);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("member", member);
        result.put("stats", stats);
        result.put("bookings", bookings);
        result.put("checkins", checkins);
        result.put("trainingRecords", trainingRecords);
        return result;
    }

    // ==================== 训练记录 ====================

    @Override
    public PageResult<TrainingRecordVO> listTrainingRecords(Long coachId, Long memberId, Integer page, Integer pageSize) {
        int p = Params.page(page);
        int ps = Params.pageSize(pageSize, 10);
        Map<String, Object> q = new HashMap<>();
        q.put("coachId", coachId);
        q.put("memberId", memberId);
        q.put("offset", Params.offset(p, ps));
        q.put("pageSize", ps);
        List<TrainingRecordVO> items = trainingRecordMapper.findRecords(q);
        long total = trainingRecordMapper.countRecords(q);
        return new PageResult<>(items, total, p, ps);
    }

    @Override
    @Transactional
    public TrainingRecordVO createTrainingRecord(Long coachId, Requests.TrainingRecordRequest req) {
        if (req == null) {
            throw BusinessException.badRequest("请求参数不能为空");
        }
        if (req.memberId() == null) {
            throw BusinessException.badRequest("请选择学员");
        }
        Member member = memberMapper.findById(req.memberId());
        if (member == null) {
            throw BusinessException.notFound("会员不存在");
        }
        if (coachMapper.countStudentRelation(coachId, req.memberId()) == 0) {
            throw BusinessException.forbidden("该会员不是你的学员，无法添加训练记录");
        }
        LocalDate recordDate = Params.requireDate(req.recordDate(), "训练日期");
        if (recordDate.isAfter(LocalDate.now())) {
            throw BusinessException.badRequest("训练日期不得晚于今天");
        }
        String content = Params.requireText(req.trainingContent(), "训练内容");
        if (content.length() > 500) {
            throw BusinessException.badRequest("训练内容不能超过 500 个字符");
        }
        Integer duration = req.durationMinutes();
        if (duration == null) {
            throw BusinessException.badRequest("请填写训练时长");
        }
        if (duration < 15 || duration > 240) {
            throw BusinessException.badRequest("训练时长需在 15-240 分钟之间");
        }
        String intensity = Params.requireText(req.intensity(), "训练强度");
        if (!Rules.INTENSITIES.contains(intensity)) {
            throw BusinessException.badRequest("训练强度不正确，可选值：LOW、MEDIUM、HIGH");
        }
        String notes = Params.optionalText(req.notes());
        if (notes != null && notes.length() > 500) {
            throw BusinessException.badRequest("备注不能超过 500 个字符");
        }
        TrainingRecord record = new TrainingRecord();
        record.setMemberId(req.memberId());
        record.setCoachId(coachId);
        record.setRecordDate(recordDate);
        record.setTrainingContent(content);
        record.setDurationMinutes(duration);
        record.setIntensity(intensity);
        record.setNotes(notes);
        trainingRecordMapper.insert(record);
        return trainingRecordMapper.findRecordVO(record.getId());
    }

    @Override
    @Transactional
    public void deleteTrainingRecord(Long coachId, Long id) {
        TrainingRecord record = trainingRecordMapper.findById(id);
        if (record == null) {
            throw BusinessException.notFound("训练记录不存在");
        }
        if (!coachId.equals(record.getCoachId())) {
            throw BusinessException.forbidden("无权删除他人创建的训练记录");
        }
        trainingRecordMapper.deleteById(id);
    }

    // ==================== 可约时段 ====================

    @Override
    public List<SlotVO> listSlots(Long coachId, String scope) {
        String sc = Params.trimToNull(scope);
        sc = sc == null ? "upcoming" : sc.toLowerCase();
        if (!Set.of("upcoming", "all").contains(sc)) {
            throw BusinessException.badRequest("可约时段范围不正确，可选值：upcoming、all");
        }
        return slotMapper.findSlots(coachId, sc);
    }

    @Override
    @Transactional
    public SlotVO createSlot(Long coachId, Requests.SlotRequest req) {
        Coach coach = coachMapper.findById(coachId);
        if (coach == null) {
            throw BusinessException.notFound("教练不存在");
        }
        if (!"ACTIVE".equals(coach.getStatus())) {
            throw BusinessException.forbidden("账号已停用，无法新增可约时段");
        }
        if (req == null) {
            throw BusinessException.badRequest("请求参数不能为空");
        }
        LocalDateTime start = Params.requireDateTime(req.startTime(), "开始时间");
        LocalDateTime end = Params.requireDateTime(req.endTime(), "结束时间");
        if (!start.isBefore(end)) {
            throw BusinessException.badRequest("结束时间必须晚于开始时间");
        }
        if (!start.isAfter(LocalDateTime.now())) {
            throw BusinessException.badRequest("可约时段的开始时间必须晚于当前时间");
        }
        long minutes = Duration.between(start, end).toMinutes();
        if (minutes < 30 || minutes > 240) {
            throw BusinessException.badRequest("可约时段时长需在 30-240 分钟之间");
        }
        String note = Params.optionalText(req.note());
        if (note != null && note.length() > 255) {
            throw BusinessException.badRequest("备注不能超过 255 个字符");
        }
        if (!bookingMapper.findCoachSlotConflicts(coachId, start, end).isEmpty()) {
            throw BusinessException.conflict("该时段与你的其他可约时段重叠，请调整时间");
        }
        if (!bookingMapper.findCoachClassConflicts(coachId, start, end, null).isEmpty()) {
            throw BusinessException.conflict("该时段与你的课程安排冲突，请调整时间");
        }
        if (!bookingMapper.findCoachBookingConflicts(coachId, start, end).isEmpty()) {
            throw BusinessException.conflict("该时段已有私教预约，无法新增可约时段");
        }
        CoachSlot slot = new CoachSlot();
        slot.setCoachId(coachId);
        slot.setStartTime(start);
        slot.setEndTime(end);
        slot.setStatus("AVAILABLE");
        slot.setNote(note);
        slotMapper.insert(slot);
        return slotMapper.findSlotVO(slot.getId());
    }

    @Override
    @Transactional
    public void deleteSlot(Long coachId, Long id) {
        CoachSlot slot = slotMapper.findByIdForUpdate(id);
        if (slot == null) {
            throw BusinessException.notFound("可约时段不存在");
        }
        if (!coachId.equals(slot.getCoachId())) {
            throw BusinessException.forbidden("无权删除他人的可约时段");
        }
        if ("BOOKED".equals(slot.getStatus())) {
            throw BusinessException.conflict("该时段已被预约，无法删除");
        }
        if (!slot.getStartTime().isAfter(LocalDateTime.now())) {
            throw BusinessException.conflict("该时段已开始，无法删除");
        }
        slotMapper.deleteById(id);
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
