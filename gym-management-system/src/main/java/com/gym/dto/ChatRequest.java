package com.gym.dto;

import com.gym.common.BusinessException;

import java.util.ArrayList;
import java.util.List;

/** 历史只能是完整的问答对，消息角色和系统指令由服务端指定。 */
public record ChatRequest(String question, List<Turn> history, Integer days, Training training) {
    public record Turn(String question, String answer) {}
    public record Message(String role, String content) {}
    public record Training(Double heightCm, Double weightKg, String goal, String experience,
                           Integer daysPerWeek, Integer minutes) {
        public void validate() {
            if (heightCm == null || !Double.isFinite(heightCm) || heightCm < 100 || heightCm > 250
                    || weightKg == null || !Double.isFinite(weightKg) || weightKg < 20 || weightKg > 300) {
                throw BusinessException.badRequest("请填写有效的身高（100–250 cm）和体重（20–300 kg）");
            }
            if (goal == null || !List.of("增强体能", "减脂塑形", "增肌增力", "改善耐力").contains(goal)
                    || experience == null || !List.of("刚开始", "有一定基础", "长期训练").contains(experience)
                    || daysPerWeek == null || daysPerWeek < 1 || daysPerWeek > 7
                    || minutes == null || minutes < 10 || minutes > 120) {
                throw BusinessException.badRequest("请检查训练目标、经验、频率与时长");
            }
        }
    }

    public List<Message> messages(String system) {
        var messages = new ArrayList<Message>();
        messages.add(new Message("system", system));
        if (history != null) {
            if (history.size() > 4) throw BusinessException.badRequest("最多携带最近四轮对话");
            for (Turn turn : history) {
                if (turn == null) throw BusinessException.badRequest("历史消息不能为空");
                messages.add(new Message("user", checked(turn.question(), 800)));
                messages.add(new Message("assistant", checked(turn.answer(), 4000)));
            }
        }
        messages.add(new Message("user", checked(question, 800)));
        return messages;
    }

    private static String checked(String text, int limit) {
        if (text == null || text.isBlank() || text.length() > limit) {
            throw BusinessException.badRequest("消息不能为空或超过 " + limit + " 字符");
        }
        return text.strip();
    }
}
