package com.gym.controller;

import com.gym.common.ApiResponse;
import com.gym.common.PageResult;
import com.gym.dto.Requests;
import com.gym.service.AdminMemberService;
import com.gym.vo.MemberVO;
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
@RequestMapping("/api/admin/members")
public class AdminMemberController {

    private final AdminMemberService service;

    public AdminMemberController(AdminMemberService service) {
        this.service = service;
    }

    @GetMapping
    public ApiResponse<PageResult<MemberVO>> list(@RequestParam(required = false) String keyword,
                                                  @RequestParam(required = false) String status,
                                                  @RequestParam(required = false) Integer page,
                                                  @RequestParam(required = false) Integer pageSize) {
        return ApiResponse.ok(service.listMembers(keyword, status, page, pageSize));
    }

    @GetMapping("/options")
    public ApiResponse<List<Map<String, Object>>> options(@RequestParam(required = false) String keyword) {
        return ApiResponse.ok(service.memberOptions(keyword));
    }

    @GetMapping("/{id}")
    public ApiResponse<Map<String, Object>> detail(@PathVariable Long id) {
        return ApiResponse.ok(service.memberDetail(id));
    }

    @PostMapping
    public ApiResponse<MemberVO> create(@RequestBody Requests.MemberRequest request) {
        return ApiResponse.ok(service.createMember(request));
    }

    @PutMapping("/{id}")
    public ApiResponse<MemberVO> update(@PathVariable Long id, @RequestBody Requests.MemberRequest request) {
        return ApiResponse.ok(service.updateMember(id, request));
    }

    @PatchMapping("/{id}/status")
    public ApiResponse<MemberVO> updateStatus(@PathVariable Long id, @RequestBody Requests.StatusRequest request) {
        return ApiResponse.ok(service.updateMemberStatus(id, request == null ? null : request.status()));
    }

    @PostMapping("/{id}/reset-password")
    public ApiResponse<Map<String, Object>> resetPassword(@PathVariable Long id) {
        return ApiResponse.ok(service.resetMemberPassword(id));
    }

    @DeleteMapping("/{id}")
    public ApiResponse<Void> delete(@PathVariable Long id) {
        service.deleteMember(id);
        return ApiResponse.ok();
    }
}
