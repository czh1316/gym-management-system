package com.gym.controller;

import com.gym.common.ApiResponse;
import com.gym.common.PageResult;
import com.gym.dto.Requests;
import com.gym.service.AdminCatalogService;
import com.gym.vo.MemberCardVO;
import com.gym.vo.PlanVO;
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

@RestController
@RequestMapping("/api/admin")
public class AdminCardController {

    private final AdminCatalogService service;

    public AdminCardController(AdminCatalogService service) {
        this.service = service;
    }

    @GetMapping("/card-plans")
    public ApiResponse<List<PlanVO>> listPlans() {
        return ApiResponse.ok(service.listPlans());
    }

    @PostMapping("/card-plans")
    public ApiResponse<PlanVO> createPlan(@RequestBody Requests.PlanRequest request) {
        return ApiResponse.ok(service.createPlan(request));
    }

    @PutMapping("/card-plans/{id}")
    public ApiResponse<PlanVO> updatePlan(@PathVariable Long id, @RequestBody Requests.PlanRequest request) {
        return ApiResponse.ok(service.updatePlan(id, request));
    }

    @DeleteMapping("/card-plans/{id}")
    public ApiResponse<Void> deletePlan(@PathVariable Long id) {
        service.deletePlan(id);
        return ApiResponse.ok();
    }

    @GetMapping("/member-cards")
    public ApiResponse<PageResult<MemberCardVO>> listCards(@RequestParam(required = false) String keyword,
                                                           @RequestParam(required = false) String status,
                                                           @RequestParam(required = false) Long memberId,
                                                           @RequestParam(required = false) Integer page,
                                                           @RequestParam(required = false) Integer pageSize) {
        return ApiResponse.ok(service.listMemberCards(keyword, status, memberId, page, pageSize));
    }

    @PatchMapping("/member-cards/{id}/status")
    public ApiResponse<MemberCardVO> updateCardStatus(@PathVariable Long id, @RequestBody Requests.StatusRequest request) {
        return ApiResponse.ok(service.updateMemberCardStatus(id, request == null ? null : request.status()));
    }
}
