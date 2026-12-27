package com.gym.controller;

import com.gym.common.ApiResponse;
import com.gym.common.PageResult;
import com.gym.common.SessionUser;
import com.gym.dto.Requests;
import com.gym.service.MemberService;
import com.gym.service.PaymentService;
import com.gym.vo.BookingVO;
import com.gym.vo.CheckinVO;
import com.gym.vo.MemberCardVO;
import com.gym.vo.MemberClassVO;
import com.gym.vo.MemberCoachVO;
import com.gym.vo.MemberEquipmentVO;
import com.gym.vo.MemberVO;
import com.gym.vo.MemberVenueVO;
import com.gym.vo.PaymentVO;
import com.gym.vo.PlanVO;
import com.gym.vo.SlotVO;
import jakarta.servlet.http.HttpSession;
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
@RequestMapping("/api/member")
public class MemberController {

    private final MemberService memberService;
    private final PaymentService paymentService;

    public MemberController(MemberService memberService, PaymentService paymentService) {
        this.memberService = memberService;
        this.paymentService = paymentService;
    }

    private Long uid(HttpSession session) {
        return SessionUser.get(session).getId();
    }

    // ==================== 首页 / 资料 / 打卡 ====================

    @GetMapping("/dashboard")
    public ApiResponse<Map<String, Object>> dashboard(HttpSession session) {
        return ApiResponse.ok(memberService.dashboard(uid(session)));
    }

    @GetMapping("/profile")
    public ApiResponse<MemberVO> profile(HttpSession session) {
        return ApiResponse.ok(memberService.profile(uid(session)));
    }

    @PutMapping("/profile")
    public ApiResponse<MemberVO> updateProfile(@RequestBody Requests.ProfileRequest request, HttpSession session) {
        return ApiResponse.ok(memberService.updateProfile(uid(session), request));
    }

    @GetMapping("/venues")
    public ApiResponse<List<MemberVenueVO>> venues() {
        return ApiResponse.ok(memberService.venues());
    }

    @GetMapping("/equipment")
    public ApiResponse<List<MemberEquipmentVO>> equipment(@RequestParam(required = false) Long venueId) {
        return ApiResponse.ok(memberService.equipment(venueId));
    }

    @GetMapping("/checkins")
    public ApiResponse<PageResult<CheckinVO>> checkins(@RequestParam(required = false) Integer page,
                                                       @RequestParam(required = false) Integer pageSize,
                                                       HttpSession session) {
        return ApiResponse.ok(memberService.listCheckins(uid(session), page, pageSize));
    }

    @PostMapping("/checkins")
    public ApiResponse<CheckinVO> createCheckin(@RequestBody Requests.CheckinRequest request, HttpSession session) {
        return ApiResponse.ok(memberService.createCheckin(uid(session), request));
    }

    // ==================== 会员卡 ====================

    @GetMapping("/card-plans")
    public ApiResponse<List<PlanVO>> cardPlans() {
        return ApiResponse.ok(memberService.cardPlans());
    }

    @GetMapping("/cards")
    public ApiResponse<List<MemberCardVO>> cards(HttpSession session) {
        return ApiResponse.ok(memberService.cards(uid(session)));
    }

    // ==================== 缴费（模拟支付） ====================

    @GetMapping("/payments")
    public ApiResponse<PageResult<PaymentVO>> payments(@RequestParam(required = false) String status,
                                                       @RequestParam(required = false) Integer page,
                                                       @RequestParam(required = false) Integer pageSize,
                                                       HttpSession session) {
        return ApiResponse.ok(paymentService.listMemberPayments(uid(session), status, page, pageSize));
    }

    @PostMapping("/payments")
    public ApiResponse<PaymentVO> createPayment(@RequestBody Requests.MemberPaymentCreateRequest request,
                                                HttpSession session) {
        return ApiResponse.ok(paymentService.createMemberPayment(uid(session), request == null ? null : request.planId()));
    }

    @PostMapping("/payments/{id}/pay")
    public ApiResponse<PaymentVO> pay(@PathVariable Long id, @RequestBody Requests.MemberPayRequest request,
                                      HttpSession session) {
        return ApiResponse.ok(paymentService.payMemberPayment(uid(session), id, request == null ? null : request.paymentMethod()));
    }

    @PostMapping("/payments/{id}/cancel")
    public ApiResponse<PaymentVO> cancelPayment(@PathVariable Long id, HttpSession session) {
        return ApiResponse.ok(paymentService.cancelMemberPayment(uid(session), id));
    }

    // ==================== 团课预约 ====================

    @GetMapping("/classes")
    public ApiResponse<PageResult<MemberClassVO>> classes(@RequestParam(required = false) String keyword,
                                                          @RequestParam(required = false) String category,
                                                          @RequestParam(required = false) Integer page,
                                                          @RequestParam(required = false) Integer pageSize,
                                                          HttpSession session) {
        return ApiResponse.ok(memberService.listClasses(uid(session), keyword, category, page, pageSize));
    }

    @PostMapping("/classes/{id}/book")
    public ApiResponse<BookingVO> bookClass(@PathVariable Long id, HttpSession session) {
        return ApiResponse.ok(memberService.bookClass(uid(session), id));
    }

    @GetMapping("/class-bookings")
    public ApiResponse<PageResult<BookingVO>> classBookings(@RequestParam(required = false) String scope,
                                                            @RequestParam(required = false) Integer page,
                                                            @RequestParam(required = false) Integer pageSize,
                                                            HttpSession session) {
        return ApiResponse.ok(memberService.listClassBookings(uid(session), scope, page, pageSize));
    }

    @PostMapping("/class-bookings/{id}/cancel")
    public ApiResponse<Void> cancelClassBooking(@PathVariable Long id, HttpSession session) {
        memberService.cancelClassBooking(uid(session), id);
        return ApiResponse.ok();
    }

    // ==================== 私教预约 ====================

    @GetMapping("/coaches")
    public ApiResponse<List<MemberCoachVO>> coaches(@RequestParam(required = false) String keyword,
                                                    @RequestParam(required = false) String specialty) {
        return ApiResponse.ok(memberService.coaches(keyword, specialty));
    }

    @GetMapping("/coaches/{id}/slots")
    public ApiResponse<List<SlotVO>> coachSlots(@PathVariable Long id) {
        return ApiResponse.ok(memberService.coachSlots(id));
    }

    @PostMapping("/coach-bookings")
    public ApiResponse<BookingVO> bookCoach(@RequestBody Requests.CoachBookingRequest request, HttpSession session) {
        return ApiResponse.ok(memberService.bookCoach(uid(session), request));
    }

    @GetMapping("/coach-bookings")
    public ApiResponse<PageResult<BookingVO>> coachBookings(@RequestParam(required = false) String scope,
                                                            @RequestParam(required = false) Integer page,
                                                            @RequestParam(required = false) Integer pageSize,
                                                            HttpSession session) {
        return ApiResponse.ok(memberService.listCoachBookings(uid(session), scope, page, pageSize));
    }

    @PostMapping("/coach-bookings/{id}/cancel")
    public ApiResponse<Void> cancelCoachBooking(@PathVariable Long id, HttpSession session) {
        memberService.cancelCoachBooking(uid(session), id);
        return ApiResponse.ok();
    }
}
