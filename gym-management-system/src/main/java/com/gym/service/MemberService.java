package com.gym.service;

import com.gym.common.PageResult;
import com.gym.dto.Requests;
import com.gym.vo.BookingVO;
import com.gym.vo.CheckinVO;
import com.gym.vo.MemberCardVO;
import com.gym.vo.MemberClassVO;
import com.gym.vo.MemberCoachVO;
import com.gym.vo.MemberEquipmentVO;
import com.gym.vo.MemberVO;
import com.gym.vo.MemberVenueVO;
import com.gym.vo.PlanVO;
import com.gym.vo.SlotVO;

import java.util.List;
import java.util.Map;

/**
 * 会员端：首页、资料、打卡、课程/私教预约、会员卡。
 */
public interface MemberService {

    Map<String, Object> dashboard(Long memberId);

    MemberVO profile(Long memberId);

    MemberVO updateProfile(Long memberId, Requests.ProfileRequest request);

    List<MemberVenueVO> venues();

    List<MemberEquipmentVO> equipment(Long venueId);

    PageResult<CheckinVO> listCheckins(Long memberId, Integer page, Integer pageSize);

    CheckinVO createCheckin(Long memberId, Requests.CheckinRequest request);

    List<PlanVO> cardPlans();

    List<MemberCardVO> cards(Long memberId);

    PageResult<MemberClassVO> listClasses(Long memberId, String keyword, String category, Integer page, Integer pageSize);

    BookingVO bookClass(Long memberId, Long classId);

    PageResult<BookingVO> listClassBookings(Long memberId, String scope, Integer page, Integer pageSize);

    void cancelClassBooking(Long memberId, Long bookingId);

    List<MemberCoachVO> coaches(String keyword, String specialty);

    List<SlotVO> coachSlots(Long coachId);

    BookingVO bookCoach(Long memberId, Requests.CoachBookingRequest request);

    PageResult<BookingVO> listCoachBookings(Long memberId, String scope, Integer page, Integer pageSize);

    void cancelCoachBooking(Long memberId, Long bookingId);
}
