package com.gym.service;

import com.gym.common.PageResult;
import com.gym.vo.CheckinVO;

import java.util.Map;

public interface AdminCheckinService {

    PageResult<CheckinVO> listCheckins(String keyword, Long venueId, String type, String startDate, String endDate,
                                       Integer page, Integer pageSize);

    Map<String, Object> summary();
}
