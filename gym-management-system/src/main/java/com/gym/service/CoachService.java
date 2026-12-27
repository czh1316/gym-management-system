package com.gym.service;

import com.gym.common.PageResult;
import com.gym.dto.Requests;
import com.gym.vo.BookingVO;
import com.gym.vo.SlotVO;
import com.gym.vo.StudentVO;
import com.gym.vo.TrainingRecordVO;

import java.util.List;
import java.util.Map;

/**
 * 教练端：工作台、预约排期、学员、训练记录、可约时段。
 */
public interface CoachService {

    Map<String, Object> dashboard(Long coachId);

    PageResult<BookingVO> listBookings(Long coachId, String type, String scope, Integer page, Integer pageSize);

    PageResult<StudentVO> listStudents(Long coachId, String keyword, Integer page, Integer pageSize);

    Map<String, Object> studentDetail(Long coachId, Long memberId);

    PageResult<TrainingRecordVO> listTrainingRecords(Long coachId, Long memberId, Integer page, Integer pageSize);

    TrainingRecordVO createTrainingRecord(Long coachId, Requests.TrainingRecordRequest request);

    void deleteTrainingRecord(Long coachId, Long id);

    List<SlotVO> listSlots(Long coachId, String scope);

    SlotVO createSlot(Long coachId, Requests.SlotRequest request);

    void deleteSlot(Long coachId, Long id);
}
