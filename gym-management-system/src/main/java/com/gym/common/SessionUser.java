package com.gym.common;

import com.gym.config.AuthInterceptor;
import com.gym.vo.LoginUser;
import jakarta.servlet.http.HttpSession;

/**
 * 从会话中读取当前登录用户（受保护接口由拦截器保证已登录）。
 */
public final class SessionUser {

    private SessionUser() {
    }

    public static LoginUser get(HttpSession session) {
        Object value = session == null ? null : session.getAttribute(AuthInterceptor.SESSION_KEY);
        if (value instanceof LoginUser user) {
            return user;
        }
        throw BusinessException.unauthorized("未登录或登录已过期，请重新登录");
    }
}
