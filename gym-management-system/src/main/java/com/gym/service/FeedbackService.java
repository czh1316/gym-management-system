package com.gym.service;

import com.gym.common.PageResult;
import com.gym.dto.Requests;
import com.gym.vo.FeedbackVO;

public interface FeedbackService {

    void submit(long memberId, Requests.FeedbackRequest request);

    PageResult<FeedbackVO> mine(long memberId, Integer page, Integer pageSize);

    PageResult<FeedbackVO> list(String keyword, String category, String status, Integer page, Integer pageSize);

    void reply(Long id, long adminId, Requests.FeedbackReplyRequest request);
}
