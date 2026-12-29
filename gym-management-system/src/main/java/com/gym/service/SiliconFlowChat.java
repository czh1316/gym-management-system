package com.gym.service;

import com.gym.common.BusinessException;
import com.gym.dto.ChatRequest.Message;
import jakarta.annotation.PreDestroy;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import tools.jackson.databind.ObjectMapper;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.*;

@Service
public class SiliconFlowChat {
    private static final URI API = URI.create("https://api.siliconflow.cn/v1/chat/completions");
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    private final ExecutorService workers = new ThreadPoolExecutor(0, 8, 30, TimeUnit.SECONDS, new SynchronousQueue<>());
    private final Set<String> active = ConcurrentHashMap.newKeySet();
    private final ObjectMapper json;
    private final String key;
    private final String model;

    public SiliconFlowChat(ObjectMapper json, @Value("${gym.ai.api-key}") String key, @Value("${gym.ai.model}") String model) {
        this.json = json;
        this.key = key.strip();
        this.model = model;
    }

    @PreDestroy
    void close() {
        workers.shutdownNow();
    }

    public SseEmitter stream(String account, List<Message> messages, DecisionReport.Snapshot snapshot,
                             HttpServletResponse response) {
        if (key.isEmpty()) throw new BusinessException(503, "AI 服务尚未配置，请联系管理员");
        var request = HttpRequest.newBuilder(API).timeout(Duration.ofSeconds(35))
                .header("Authorization", "Bearer " + key).header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(Map.of(
                        "model", model, "messages", messages, "stream", true, "enable_thinking", false,
                        "max_tokens", 1800, "temperature", 0.4)))).build();
        if (!active.add(account)) throw new BusinessException(429, "上一次回答尚未结束，请稍后重试");
        var emitter = new SseEmitter(100_000L);
        response.setHeader("Cache-Control", "no-store, no-transform");
        response.setHeader("X-Accel-Buffering", "no");
        try {
            var task = workers.submit(() -> {
                try {
                    if (snapshot != null) emitter.send(SseEmitter.event().name("report").data(snapshot));
                    relay(request, emitter);
                    emitter.send(SseEmitter.event().name("done").data(Map.of("ok", true)));
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                } catch (Exception ex) {
                    if (!Thread.currentThread().isInterrupted()) {
                        String message = ex instanceof BusinessException ? ex.getMessage() : "模型连接中断，请稍后重试";
                        try {
                            emitter.send(SseEmitter.event().name("error").data(Map.of("message", message)));
                        } catch (IOException | IllegalStateException ignored) {
                            // 浏览器已停止接收。
                        }
                    }
                } finally {
                    active.remove(account);
                    emitter.complete();
                }
            });
            emitter.onTimeout(() -> {
                task.cancel(true);
                emitter.complete();
            });
            emitter.onError(error -> task.cancel(true));
            emitter.onCompletion(() -> task.cancel(true));
            return emitter;
        } catch (RejectedExecutionException ex) {
            active.remove(account);
            throw new BusinessException(429, "当前咨询人数较多，请稍后重试");
        }
    }

    private void relay(HttpRequest request, SseEmitter emitter) throws IOException, InterruptedException {
        var upstream = client.send(request, HttpResponse.BodyHandlers.ofInputStream());
        try (var input = upstream.body();
             var reader = new BufferedReader(new InputStreamReader(input, StandardCharsets.UTF_8))) {
            if (upstream.statusCode() != 200) {
                throw new BusinessException(switch (upstream.statusCode()) {
                    case 401, 403 -> "模型授权失败，请联系管理员检查密钥与访问权限";
                    case 402 -> "模型服务额度不足，请联系管理员";
                    case 429 -> "模型请求过于频繁，请稍后重试";
                    default -> "模型服务暂时不可用，请稍后重试";
                });
            }
            boolean hasText = false;
            String line;
            while ((line = reader.readLine()) != null) {
                if (!line.startsWith("data:")) continue;
                String data = line.substring(5).strip();
                if (data.isEmpty()) continue;
                if ("[DONE]".equals(data)) {
                    if (!hasText) throw new BusinessException("模型未返回正文，请换个问题重试");
                    return;
                }
                var chunk = json.readTree(data);
                if (chunk.has("error")) throw new BusinessException("模型生成失败，请稍后重试");
                var choice = chunk.path("choices").path(0);
                var content = choice.path("delta").path("content");
                if (content.isString() && !content.asString().isEmpty()) {
                    String text = content.asString();
                    hasText |= !text.isBlank();
                    emitter.send(SseEmitter.event().name("delta").data(Map.of("text", text)));
                }
                if ("length".equals(choice.path("finish_reason").asString(""))) {
                    throw new BusinessException("回答达到长度上限，请缩小问题范围后重试");
                }
            }
            throw new BusinessException("模型未完成回答，请重试");
        }
    }
}
