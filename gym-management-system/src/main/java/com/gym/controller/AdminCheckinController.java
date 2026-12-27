package com.gym.controller;

import com.gym.common.ApiResponse;
import com.gym.common.PageResult;
import com.gym.service.AdminCheckinService;
import com.gym.vo.CheckinVO;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/admin/checkins")
public class AdminCheckinController {

    private final AdminCheckinService service;

    public AdminCheckinController(AdminCheckinService service) {
        this.service = service;
    }

    @GetMapping
    public ApiResponse<PageResult<CheckinVO>> list(@RequestParam(required = false) String keyword,
                                                   @RequestParam(required = false) Long venueId,
                                                   @RequestParam(required = false) String type,
                                                   @RequestParam(required = false) String startDate,
                                                   @RequestParam(required = false) String endDate,
                                                   @RequestParam(required = false) Integer page,
                                                   @RequestParam(required = false) Integer pageSize) {
        return ApiResponse.ok(service.listCheckins(keyword, venueId, type, startDate, endDate, page, pageSize));
    }

    @GetMapping("/summary")
    public ApiResponse<Map<String, Object>> summary() {
        return ApiResponse.ok(service.summary());
    }
}
