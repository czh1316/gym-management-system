package com.gym.controller;

import com.gym.common.ApiResponse;
import com.gym.common.PageResult;
import com.gym.common.SessionUser;
import com.gym.dto.Requests;
import com.gym.service.CoachService;
import com.gym.vo.BookingVO;
import com.gym.vo.SlotVO;
import com.gym.vo.StudentVO;
import com.gym.vo.TrainingRecordVO;
import jakarta.servlet.http.HttpSession;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/coach")
public class CoachController {

    private final CoachService coachService;

    public CoachController(CoachService coachService) {
        this.coachService = coachService;
    }

    private Long uid(HttpSession session) {
        return SessionUser.get(session).getId();
    }

    @GetMapping("/dashboard")
    public ApiResponse<Map<String, Object>> dashboard(HttpSession session) {
        return ApiResponse.ok(coachService.dashboard(uid(session)));
    }

    @GetMapping("/bookings")
    public ApiResponse<PageResult<BookingVO>> bookings(@RequestParam(required = false) String type,
                                                       @RequestParam(required = false) String scope,
                                                       @RequestParam(required = false) Integer page,
                                                       @RequestParam(required = false) Integer pageSize,
                                                       HttpSession session) {
        return ApiResponse.ok(coachService.listBookings(uid(session), type, scope, page, pageSize));
    }

    @GetMapping("/students")
    public ApiResponse<PageResult<StudentVO>> students(@RequestParam(required = false) String keyword,
                                                       @RequestParam(required = false) Integer page,
                                                       @RequestParam(required = false) Integer pageSize,
                                                       HttpSession session) {
        return ApiResponse.ok(coachService.listStudents(uid(session), keyword, page, pageSize));
    }

    @GetMapping("/students/{memberId}")
    public ApiResponse<Map<String, Object>> studentDetail(@PathVariable Long memberId, HttpSession session) {
        return ApiResponse.ok(coachService.studentDetail(uid(session), memberId));
    }

    @GetMapping("/training-records")
    public ApiResponse<PageResult<TrainingRecordVO>> trainingRecords(@RequestParam(required = false) Long memberId,
                                                                     @RequestParam(required = false) Integer page,
                                                                     @RequestParam(required = false) Integer pageSize,
                                                                     HttpSession session) {
        return ApiResponse.ok(coachService.listTrainingRecords(uid(session), memberId, page, pageSize));
    }

    @PostMapping("/training-records")
    public ApiResponse<TrainingRecordVO> createTrainingRecord(@RequestBody Requests.TrainingRecordRequest request,
                                                              HttpSession session) {
        return ApiResponse.ok(coachService.createTrainingRecord(uid(session), request));
    }

    @DeleteMapping("/training-records/{id}")
    public ApiResponse<Void> deleteTrainingRecord(@PathVariable Long id, HttpSession session) {
        coachService.deleteTrainingRecord(uid(session), id);
        return ApiResponse.ok();
    }

    @GetMapping("/slots")
    public ApiResponse<List<SlotVO>> slots(@RequestParam(required = false) String scope, HttpSession session) {
        return ApiResponse.ok(coachService.listSlots(uid(session), scope));
    }

    @PostMapping("/slots")
    public ApiResponse<SlotVO> createSlot(@RequestBody Requests.SlotRequest request, HttpSession session) {
        return ApiResponse.ok(coachService.createSlot(uid(session), request));
    }

    @DeleteMapping("/slots/{id}")
    public ApiResponse<Void> deleteSlot(@PathVariable Long id, HttpSession session) {
        coachService.deleteSlot(uid(session), id);
        return ApiResponse.ok();
    }
}
