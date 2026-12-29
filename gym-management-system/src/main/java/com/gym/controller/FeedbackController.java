package com.gym.controller;

import com.gym.common.ApiResponse;
import com.gym.common.PageResult;
import com.gym.common.SessionUser;
import com.gym.dto.Requests;
import com.gym.service.FeedbackService;
import com.gym.vo.FeedbackVO;
import jakarta.servlet.http.HttpSession;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class FeedbackController {

    private final FeedbackService service;

    @PostMapping("/member/feedback")
    public ApiResponse<Void> submit(@RequestBody Requests.FeedbackRequest request, HttpSession session) {
        service.submit(SessionUser.get(session).getId(), request);
        return ApiResponse.ok();
    }

    @GetMapping("/member/feedback")
    public ApiResponse<PageResult<FeedbackVO>> mine(@RequestParam(required = false) Integer page,
                                                    @RequestParam(required = false) Integer pageSize,
                                                    HttpSession session) {
        return ApiResponse.ok(service.mine(SessionUser.get(session).getId(), page, pageSize));
    }

    @GetMapping("/admin/feedback")
    public ApiResponse<PageResult<FeedbackVO>> list(@RequestParam(required = false) String keyword,
                                                    @RequestParam(required = false) String category,
                                                    @RequestParam(required = false) String status,
                                                    @RequestParam(required = false) Integer page,
                                                    @RequestParam(required = false) Integer pageSize) {
        return ApiResponse.ok(service.list(keyword, category, status, page, pageSize));
    }

    @PostMapping("/admin/feedback/{id}/reply")
    public ApiResponse<Void> reply(@PathVariable Long id, @RequestBody Requests.FeedbackReplyRequest request,
                                   HttpSession session) {
        service.reply(id, SessionUser.get(session).getId(), request);
        return ApiResponse.ok();
    }
}
