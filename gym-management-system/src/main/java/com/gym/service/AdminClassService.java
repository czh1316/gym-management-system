package com.gym.service;

import com.gym.common.PageResult;
import com.gym.dto.Requests;
import com.gym.vo.BookingVO;
import com.gym.vo.ClassVO;

/**
 * 管理员：课程管理 + 全部预约管理。
 */
public interface AdminClassService {

    PageResult<ClassVO> listClasses(String keyword, String scope, Integer page, Integer pageSize);

    ClassVO createClass(Requests.ClassRequest request);

    ClassVO updateClass(Long id, Requests.ClassRequest request);

    ClassVO cancelClass(Long id);

    void deleteClass(Long id);

    PageResult<BookingVO> listBookings(String type, String keyword, String status, String scope,
                                       Integer page, Integer pageSize);

    void cancelClassBooking(Long bookingId);

    void cancelCoachBooking(Long bookingId);
}
