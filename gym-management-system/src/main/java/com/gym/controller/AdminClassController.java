package com.gym.controller;

import com.gym.common.ApiResponse;
import com.gym.common.PageResult;
import com.gym.dto.Requests;
import com.gym.service.AdminClassService;
import com.gym.vo.BookingVO;
import com.gym.vo.ClassVO;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin")
public class AdminClassController {

    private final AdminClassService service;

    public AdminClassController(AdminClassService service) {
        this.service = service;
    }

    @GetMapping("/classes")
    public ApiResponse<PageResult<ClassVO>> listClasses(@RequestParam(required = false) String keyword,
                                                        @RequestParam(required = false) String scope,
                                                        @RequestParam(required = false) Integer page,
                                                        @RequestParam(required = false) Integer pageSize) {
        return ApiResponse.ok(service.listClasses(keyword, scope, page, pageSize));
    }

    @PostMapping("/classes")
    public ApiResponse<ClassVO> createClass(@RequestBody Requests.ClassRequest request) {
        return ApiResponse.ok(service.createClass(request));
    }

    @PutMapping("/classes/{id}")
    public ApiResponse<ClassVO> updateClass(@PathVariable Long id, @RequestBody Requests.ClassRequest request) {
        return ApiResponse.ok(service.updateClass(id, request));
    }

    @PostMapping("/classes/{id}/cancel")
    public ApiResponse<ClassVO> cancelClass(@PathVariable Long id) {
        return ApiResponse.ok(service.cancelClass(id));
    }

    @DeleteMapping("/classes/{id}")
    public ApiResponse<Void> deleteClass(@PathVariable Long id) {
        service.deleteClass(id);
        return ApiResponse.ok();
    }

    @GetMapping("/bookings")
    public ApiResponse<PageResult<BookingVO>> listBookings(@RequestParam(required = false) String type,
                                                           @RequestParam(required = false) String keyword,
                                                           @RequestParam(required = false) String status,
                                                           @RequestParam(required = false) String scope,
                                                           @RequestParam(required = false) Integer page,
                                                           @RequestParam(required = false) Integer pageSize) {
        return ApiResponse.ok(service.listBookings(type, keyword, status, scope, page, pageSize));
    }

    @PostMapping("/class-bookings/{id}/cancel")
    public ApiResponse<Void> cancelClassBooking(@PathVariable Long id) {
        service.cancelClassBooking(id);
        return ApiResponse.ok();
    }

    @PostMapping("/coach-bookings/{id}/cancel")
    public ApiResponse<Void> cancelCoachBooking(@PathVariable Long id) {
        service.cancelCoachBooking(id);
        return ApiResponse.ok();
    }
}
