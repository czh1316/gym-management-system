package com.gym.controller;

import com.gym.common.ApiResponse;
import com.gym.common.BusinessException;
import com.gym.config.AuthInterceptor;
import com.gym.dto.Requests;
import com.gym.service.AuthService;
import com.gym.vo.LoginUser;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 认证：登录 / 会员注册 / 退出 / 当前登录用户（HttpSession + JSESSIONID）。
 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @PostMapping("/login")
    public ApiResponse<LoginUser> login(@RequestBody Requests.LoginRequest request, HttpSession session) {
        LoginUser user = authService.login(request);
        session.setAttribute(AuthInterceptor.SESSION_KEY, user);
        return ApiResponse.ok(user);
    }

    @PostMapping("/register")
    public ApiResponse<LoginUser> register(@RequestBody Requests.RegisterRequest request, HttpSession session) {
        LoginUser user = authService.register(request);
        session.setAttribute(AuthInterceptor.SESSION_KEY, user);
        return ApiResponse.ok(user);
    }

    @PostMapping("/logout")
    public ApiResponse<Void> logout(HttpSession session) {
        if (session != null) {
            try {
                session.invalidate();
            } catch (IllegalStateException ignored) {
                // 会话已失效，视为已退出
            }
        }
        return ApiResponse.ok();
    }

    @GetMapping("/me")
    public ApiResponse<LoginUser> me(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        Object value = session == null ? null : session.getAttribute(AuthInterceptor.SESSION_KEY);
        if (value instanceof LoginUser user) {
            return ApiResponse.ok(user);
        }
        throw BusinessException.unauthorized("未登录或登录已过期，请重新登录");
    }
}
