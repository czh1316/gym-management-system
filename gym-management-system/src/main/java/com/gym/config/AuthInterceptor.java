package com.gym.config;

import com.gym.vo.LoginUser;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.nio.charset.StandardCharsets;

/**
 * 会话鉴权拦截器：
 * /api/admin/** 仅 ADMIN；/api/member/** 仅 MEMBER；/api/coach/** 仅 COACH。
 * 未登录 401，角色不匹配 403。
 */
@Component
public class AuthInterceptor implements HandlerInterceptor {

    public static final String SESSION_KEY = "LOGIN_USER";

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler)
            throws Exception {
        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return true;
        }
        HttpSession session = request.getSession(false);
        LoginUser user = session == null ? null : (LoginUser) session.getAttribute(SESSION_KEY);
        if (user == null) {
            writeError(response, 401, "未登录或登录已过期，请重新登录");
            return false;
        }
        String uri = request.getRequestURI();
        String contextPath = request.getContextPath();
        if (contextPath != null && !contextPath.isEmpty() && uri.startsWith(contextPath)) {
            uri = uri.substring(contextPath.length());
        }
        if (uri.startsWith("/api/admin/") || uri.equals("/api/admin")) {
            if (!"ADMIN".equals(user.getRole())) {
                writeError(response, 403, "无权访问：该接口仅管理员可用");
                return false;
            }
        } else if (uri.startsWith("/api/member/") || uri.equals("/api/member")) {
            if (!"MEMBER".equals(user.getRole())) {
                writeError(response, 403, "无权访问：该接口仅会员可用");
                return false;
            }
        } else if (uri.startsWith("/api/coach/") || uri.equals("/api/coach")) {
            if (!"COACH".equals(user.getRole())) {
                writeError(response, 403, "无权访问：该接口仅教练可用");
                return false;
            }
        } else {
            // 非角色前缀的 /api 路径交给 Spring 处理（通常返回 404 JSON）
            return true;
        }
        return true;
    }

    private void writeError(HttpServletResponse response, int status, String message) throws Exception {
        response.setStatus(status);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setContentType("application/json;charset=UTF-8");
        response.getWriter().write("{\"code\":" + status + ",\"message\":\"" + message + "\",\"data\":null}");
        response.getWriter().flush();
    }
}
