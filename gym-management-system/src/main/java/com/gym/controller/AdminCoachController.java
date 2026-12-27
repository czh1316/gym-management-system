package com.gym.controller;

import com.gym.common.ApiResponse;
import com.gym.common.PageResult;
import com.gym.dto.Requests;
import com.gym.service.AdminMemberService;
import com.gym.vo.CoachVO;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/admin/coaches")
public class AdminCoachController {

    private final AdminMemberService service;

    public AdminCoachController(AdminMemberService service) {
        this.service = service;
    }

    @GetMapping
    public ApiResponse<PageResult<CoachVO>> list(@RequestParam(required = false) String keyword,
                                                 @RequestParam(required = false) String status,
                                                 @RequestParam(required = false) Integer page,
                                                 @RequestParam(required = false) Integer pageSize) {
        return ApiResponse.ok(service.listCoaches(keyword, status, page, pageSize));
    }

    @GetMapping("/options")
    public ApiResponse<List<Map<String, Object>>> options() {
        return ApiResponse.ok(service.coachOptions());
    }

    @PostMapping
    public ApiResponse<CoachVO> create(@RequestBody Requests.CoachRequest request) {
        return ApiResponse.ok(service.createCoach(request));
    }

    @PutMapping("/{id}")
    public ApiResponse<CoachVO> update(@PathVariable Long id, @RequestBody Requests.CoachRequest request) {
        return ApiResponse.ok(service.updateCoach(id, request));
    }

    @PatchMapping("/{id}/status")
    public ApiResponse<CoachVO> updateStatus(@PathVariable Long id, @RequestBody Requests.StatusRequest request) {
        return ApiResponse.ok(service.updateCoachStatus(id, request == null ? null : request.status()));
    }

    @PostMapping("/{id}/reset-password")
    public ApiResponse<Map<String, Object>> resetPassword(@PathVariable Long id) {
        return ApiResponse.ok(service.resetCoachPassword(id));
    }

    @DeleteMapping("/{id}")
    public ApiResponse<Void> delete(@PathVariable Long id) {
        service.deleteCoach(id);
        return ApiResponse.ok();
    }
}
