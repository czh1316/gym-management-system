package com.gym.controller;

import com.gym.common.ApiResponse;
import com.gym.common.PageResult;
import com.gym.dto.Requests;
import com.gym.service.AdminCatalogService;
import com.gym.vo.VenueVO;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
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
@RequestMapping("/api/admin/venues")
public class AdminVenueController {

    private final AdminCatalogService service;

    public AdminVenueController(AdminCatalogService service) {
        this.service = service;
    }

    @GetMapping
    public ApiResponse<PageResult<VenueVO>> list(@RequestParam(required = false) String keyword,
                                                 @RequestParam(required = false) String status,
                                                 @RequestParam(required = false) Integer page,
                                                 @RequestParam(required = false) Integer pageSize) {
        return ApiResponse.ok(service.listVenues(keyword, status, page, pageSize));
    }

    @GetMapping("/options")
    public ApiResponse<List<Map<String, Object>>> options() {
        return ApiResponse.ok(service.venueOptions());
    }

    @PostMapping
    public ApiResponse<VenueVO> create(@RequestBody Requests.VenueRequest request) {
        return ApiResponse.ok(service.createVenue(request));
    }

    @PutMapping("/{id}")
    public ApiResponse<VenueVO> update(@PathVariable Long id, @RequestBody Requests.VenueRequest request) {
        return ApiResponse.ok(service.updateVenue(id, request));
    }

    @DeleteMapping("/{id}")
    public ApiResponse<Void> delete(@PathVariable Long id) {
        service.deleteVenue(id);
        return ApiResponse.ok();
    }
}
