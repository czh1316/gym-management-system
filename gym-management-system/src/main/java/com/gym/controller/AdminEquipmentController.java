package com.gym.controller;

import com.gym.common.ApiResponse;
import com.gym.common.PageResult;
import com.gym.dto.Requests;
import com.gym.service.AdminCatalogService;
import com.gym.vo.EquipmentVO;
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

@RestController
@RequestMapping("/api/admin/equipment")
public class AdminEquipmentController {

    private final AdminCatalogService service;

    public AdminEquipmentController(AdminCatalogService service) {
        this.service = service;
    }

    @GetMapping
    public ApiResponse<PageResult<EquipmentVO>> list(@RequestParam(required = false) String keyword,
                                                     @RequestParam(required = false) String category,
                                                     @RequestParam(required = false) String status,
                                                     @RequestParam(required = false) Long venueId,
                                                     @RequestParam(required = false) Integer page,
                                                     @RequestParam(required = false) Integer pageSize) {
        return ApiResponse.ok(service.listEquipment(keyword, category, status, venueId, page, pageSize));
    }

    @PostMapping
    public ApiResponse<EquipmentVO> create(@RequestBody Requests.EquipmentRequest request) {
        return ApiResponse.ok(service.createEquipment(request));
    }

    @PutMapping("/{id}")
    public ApiResponse<EquipmentVO> update(@PathVariable Long id, @RequestBody Requests.EquipmentRequest request) {
        return ApiResponse.ok(service.updateEquipment(id, request));
    }

    @PatchMapping("/{id}/status")
    public ApiResponse<EquipmentVO> updateStatus(@PathVariable Long id, @RequestBody Requests.StatusRequest request) {
        return ApiResponse.ok(service.updateEquipmentStatus(id, request == null ? null : request.status()));
    }

    @DeleteMapping("/{id}")
    public ApiResponse<Void> delete(@PathVariable Long id) {
        service.deleteEquipment(id);
        return ApiResponse.ok();
    }
}
