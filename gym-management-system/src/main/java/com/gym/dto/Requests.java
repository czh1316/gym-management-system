package com.gym.dto;

import java.math.BigDecimal;
import java.util.List;

/**
 * 请求 DTO 集合（Java record）。时间/日期字段用字符串接收，由 Params 统一解析并给出中文校验提示。
 */
public final class Requests {

    private Requests() {
    }

    public record LoginRequest(String role, String account, String password) {
    }

    public record RegisterRequest(String username, String password, String name, String gender, String phone) {
    }

    public record StatusRequest(String status) {
    }

    public record MemberRequest(
            String name, String gender, Integer age, BigDecimal heightCm, BigDecimal weightKg,
            String phone, String email, String status, String joinedAt,
            String emergencyContact, String notes, String initialPassword) {
    }

    public record ProfileRequest(
            String name, String gender, Integer age, BigDecimal heightCm, BigDecimal weightKg,
            String phone, String email, String emergencyContact, String notes) {
    }

    public record FeedbackRequest(String category, String content) {
    }

    public record FeedbackReplyRequest(String reply) {
    }

    public record CoachRequest(
            String name, String gender, String phone, String email, String username, String password,
            String specialty, String title, Integer yearsExperience, BigDecimal hourlyRate,
            String hireDate, String bio, String status) {
    }

    public record PlanRequest(
            String name, String cardType, BigDecimal price, Integer durationDays, Integer totalSessions,
            String description, Object benefits, String color, String tag, Boolean recommended,
            String status, Integer sortOrder) {
    }

    public record PaymentCreateRequest(Long memberId, Long planId, String paymentMethod, String remark) {
    }

    public record ConfirmPaymentRequest(String paymentMethod) {
    }

    public record MemberPaymentCreateRequest(Long planId) {
    }

    public record MemberPayRequest(String paymentMethod) {
    }

    public record ClassRequest(
            String name, String category, Long coachId, Long venueId,
            String startTime, String endTime, Integer capacity, Integer calories,
            String difficulty, String description) {
    }

    public record CoachBookingRequest(Long slotId, String focus, String note) {
    }

    public record VenueRequest(
            String name, String type, String location, Integer capacity, String status,
            String openTime, String closeTime, String description) {
    }

    public record EquipmentRequest(
            String name, String category, Long venueId, String brand, Integer quantity, String status,
            String purchaseDate, String lastMaintenanceDate, String nextMaintenanceDate, String remark) {
    }

    public record CheckinRequest(
            Long venueId, Integer durationMinutes, String intensity, List<Long> equipmentIds, String note) {
    }

    public record TrainingRecordRequest(
            Long memberId, String recordDate, String trainingContent, Integer durationMinutes,
            String intensity, String notes) {
    }

    public record SlotRequest(String startTime, String endTime, String note) {
    }

    public record ExpenseRequest(String category, BigDecimal amount, String expenseDate, String description) {
    }
}
