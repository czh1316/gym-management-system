package com.gym.service;

import com.gym.common.PageResult;
import com.gym.dto.Requests;
import com.gym.vo.CoachVO;
import com.gym.vo.MemberVO;

import java.util.List;
import java.util.Map;

/**
 * 管理员：会员管理 + 教练管理。
 */
public interface AdminMemberService {

    PageResult<MemberVO> listMembers(String keyword, String status, Integer page, Integer pageSize);

    List<Map<String, Object>> memberOptions(String keyword);

    Map<String, Object> memberDetail(Long id);

    MemberVO createMember(Requests.MemberRequest request);

    MemberVO updateMember(Long id, Requests.MemberRequest request);

    MemberVO updateMemberStatus(Long id, String status);

    Map<String, Object> resetMemberPassword(Long id);

    void deleteMember(Long id);

    PageResult<CoachVO> listCoaches(String keyword, String status, Integer page, Integer pageSize);

    List<Map<String, Object>> coachOptions();

    CoachVO createCoach(Requests.CoachRequest request);

    CoachVO updateCoach(Long id, Requests.CoachRequest request);

    CoachVO updateCoachStatus(Long id, String status);

    Map<String, Object> resetCoachPassword(Long id);

    void deleteCoach(Long id);
}
