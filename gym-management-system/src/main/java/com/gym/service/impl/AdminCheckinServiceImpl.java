package com.gym.service.impl;

import com.gym.common.BusinessException;
import com.gym.common.PageResult;
import com.gym.common.Params;
import com.gym.common.Rules;
import com.gym.mapper.CheckinMapper;
import com.gym.service.AdminCheckinService;
import com.gym.vo.CheckinVO;
import com.gym.vo.EquipmentBrief;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 管理员：打卡记录查询与汇总。
 */
@Service
public class AdminCheckinServiceImpl implements AdminCheckinService {

    private final CheckinMapper checkinMapper;

    public AdminCheckinServiceImpl(CheckinMapper checkinMapper) {
        this.checkinMapper = checkinMapper;
    }

    @Override
    public PageResult<CheckinVO> listCheckins(String keyword, Long venueId, String type, String startDate, String endDate,
                                              Integer page, Integer pageSize) {
        int p = Params.page(page);
        int ps = Params.pageSize(pageSize, 10);
        LocalDate start = Params.date(startDate, "开始日期");
        LocalDate end = Params.date(endDate, "结束日期");
        if (start != null && end != null && start.isAfter(end)) {
            throw BusinessException.badRequest("开始日期不能晚于结束日期");
        }
        String tp = Params.trimToNull(type);
        if (tp != null && !Rules.CHECKIN_TYPES.contains(tp)) {
            throw BusinessException.badRequest("打卡类型不正确，可选值：GYM、CLASS、COACH");
        }
        Map<String, Object> q = new HashMap<>();
        q.put("keyword", Params.trimToNull(keyword));
        q.put("venueId", venueId);
        q.put("type", tp);
        q.put("startDate", start == null ? null : start.toString());
        q.put("endDate", end == null ? null : end.toString());
        q.put("offset", Params.offset(p, ps));
        q.put("pageSize", ps);
        List<CheckinVO> items = checkinMapper.findCheckins(q);
        attachEquipment(items);
        long total = checkinMapper.countCheckins(q);
        return new PageResult<>(items, total, p, ps);
    }

    @Override
    public Map<String, Object> summary() {
        Map<String, Object> raw = checkinMapper.summary();
        Map<String, Object> result = new java.util.LinkedHashMap<>();
        result.put("todayCount", Rules.toLong(raw.get("todayCount")));
        result.put("weekCount", Rules.toLong(raw.get("weekCount")));
        result.put("monthCount", Rules.toLong(raw.get("monthCount")));
        result.put("avgDuration", Rules.round1(Rules.toDecimal(raw.get("avgDuration"))).doubleValue());
        result.put("uniqueMembers", Rules.toLong(raw.get("uniqueMembers")));
        return result;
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
