package com.gym.cache;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.web.servlet.HandlerInterceptor;
import redis.clients.jedis.JedisPool;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.time.LocalDate;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;

/** 只缓存管理员的汇总报表。Redis 不可用时仍由原查询返回结果。 */
@Slf4j
@RequiredArgsConstructor
public class AnalyticsCache implements HandlerInterceptor, AutoCloseable {

    private static final int TTL_SECONDS = 30;
    private static final Set<String> WRITES = Set.of("POST", "PATCH", "PUT", "DELETE");
    private static final TypeReference<Map<String, Object>> REPORT = new TypeReference<>() {};

    private final JedisPool pool;
    private final ObjectMapper json;
    private final String prefix;

    public Map<String, Object> getOrLoad(LocalDate today, int days, boolean refresh,
                                         Supplier<Map<String, Object>> load) {
        String key;
        try (var redis = pool.getResource()) {
            String version = redis.get(prefix + "version");
            key = prefix + today + ":" + days + ":" + (version == null ? "0" : version);
            if (!refresh) {
                String cached = redis.get(key);
                if (cached != null) return json.readValue(cached, REPORT);
            }
        } catch (RuntimeException ex) {
            log.warn("读取统计缓存失败，改查数据库 ({})", ex.getClass().getSimpleName());
            return load.get();
        }

        // 查询期间释放连接，数据库异常按原有流程处理。
        var result = load.get();
        try (var redis = pool.getResource()) {
            redis.setex(key, TTL_SECONDS, json.writeValueAsString(result));
        } catch (RuntimeException ex) {
            log.warn("写入统计缓存失败 ({})", ex.getClass().getSimpleName());
        }
        return result;
    }

    @Override
    public void afterCompletion(HttpServletRequest request, HttpServletResponse response,
                                Object handler, Exception exception) {
        if (exception != null || response.getStatus() >= 300 || !WRITES.contains(request.getMethod())) return;
        // 成功写入后换一组键，避免并发查询把旧结果回填到新版本。
        try (var redis = pool.getResource()) {
            redis.setex(prefix + "version", TTL_SECONDS * 4, UUID.randomUUID().toString());
        } catch (RuntimeException ex) {
            log.warn("统计缓存失效通知失败，等待自然过期 ({})", ex.getClass().getSimpleName());
        }
    }

    @Override
    public void close() {
        pool.close();
    }
}
