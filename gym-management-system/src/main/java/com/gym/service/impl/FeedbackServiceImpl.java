package com.gym.service.impl;

import com.gym.common.BusinessException;
import com.gym.common.PageResult;
import com.gym.common.Params;
import com.gym.common.Rules;
import com.gym.dto.Requests;
import com.gym.mapper.FeedbackMapper;
import com.gym.service.FeedbackService;
import com.gym.vo.FeedbackVO;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class FeedbackServiceImpl implements FeedbackService {

    private final FeedbackMapper feedbackMapper;

    @Override
    public void submit(long memberId, Requests.FeedbackRequest request) {
        String category = Rules.requireIn(request.category(), Rules.FEEDBACK_CATEGORIES, "反馈类型");
        feedbackMapper.insert(memberId, category, message(request.content(), "反馈内容"));
    }

    @Override
    public PageResult<FeedbackVO> mine(long memberId, Integer page, Integer pageSize) {
        Map<String, Object> query = new HashMap<>();
        query.put("memberId", memberId);
        return feedbackPage(query, page, pageSize);
    }

    @Override
    public PageResult<FeedbackVO> list(String keyword, String category, String status, Integer page, Integer pageSize) {
        Map<String, Object> query = new HashMap<>();
        query.put("keyword", Params.trimToNull(keyword));
        query.put("category", Rules.optionalIn(category, Rules.FEEDBACK_CATEGORIES, "反馈类型", null));
        query.put("status", Rules.optionalIn(status, Rules.FEEDBACK_STATUSES, "回复状态", null));
        return feedbackPage(query, page, pageSize);
    }

    private PageResult<FeedbackVO> feedbackPage(Map<String, Object> query, Integer page, Integer pageSize) {
        int p = Params.page(page);
        int size = Params.pageSize(pageSize, 10);
        query.put("offset", (long) (p - 1) * size);
        query.put("pageSize", size);
        return new PageResult<>(feedbackMapper.findFeedback(query), feedbackMapper.countFeedback(query), p, size);
    }

    @Override
    public void reply(Long id, long adminId, Requests.FeedbackReplyRequest request) {
        String reply = message(request.reply(), "回复内容");
        if (feedbackMapper.replyIfPending(id, adminId, reply) == 0) {
            if (!feedbackMapper.exists(id)) {
                throw BusinessException.notFound("反馈不存在");
            }
            throw BusinessException.conflict("该反馈已回复，请刷新后查看");
        }
    }

    private String message(String value, String label) {
        String text = Params.requireText(value == null ? null : value.strip(), label);
        if (text.length() > 1000) {
            throw BusinessException.badRequest(label + "不能超过 1000 个字符");
        }
        return text;
    }
}
