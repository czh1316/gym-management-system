package com.gym.common;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;

/**
 * 参数与时间解析工具：所有解析失败统一转成 400 + 中文提示。
 */
public final class Params {

    private static final DateTimeFormatter DT_MINUTE = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");
    private static final DateTimeFormatter DT_SECOND = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final DateTimeFormatter DATE_DASH = DateTimeFormatter.ofPattern("yyyy-MM-dd");

    private Params() {
    }

    public static String trimToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    public static String requireText(String value, String label) {
        String v = trimToNull(value);
        if (v == null) {
            throw BusinessException.badRequest("请填写" + label);
        }
        return v;
    }

    /** 可选文本：null/空串归一化为 null，并去掉首尾空白。 */
    public static String optionalText(String value) {
        return trimToNull(value);
    }

    public static int page(Integer page) {
        return page == null || page < 1 ? 1 : page;
    }

    public static int pageSize(Integer pageSize, int defaultSize) {
        if (pageSize == null || pageSize < 1) {
            return defaultSize;
        }
        return Math.min(pageSize, 100);
    }

    public static int offset(int page, int pageSize) {
        return (page - 1) * pageSize;
    }

    public static LocalDateTime dateTime(String raw, String label) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String s = raw.trim();
        try {
            return LocalDateTime.parse(s);
        } catch (DateTimeParseException ignored) {
            // 尝试其它常见格式
        }
        for (DateTimeFormatter formatter : new DateTimeFormatter[]{DT_MINUTE, DT_SECOND}) {
            try {
                return LocalDateTime.parse(s, formatter);
            } catch (DateTimeParseException ignored) {
                // continue
            }
        }
        throw BusinessException.badRequest(label + "格式不正确，请使用 ISO 格式（如 2026-12-24T19:00:00）");
    }

    public static LocalDateTime requireDateTime(String raw, String label) {
        LocalDateTime value = dateTime(raw, label);
        if (value == null) {
            throw BusinessException.badRequest("请填写" + label);
        }
        return value;
    }

    public static LocalDate date(String raw, String label) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String s = raw.trim();
        try {
            return LocalDate.parse(s);
        } catch (DateTimeParseException ignored) {
            // 尝试带时间的输入，如前端误传 2026-12-24 00:00:00
        }
        try {
            return LocalDateTime.parse(s, s.length() > 16 ? DT_SECOND : DT_MINUTE).toLocalDate();
        } catch (DateTimeParseException ignored) {
            // continue
        }
        try {
            return LocalDate.parse(s, DATE_DASH);
        } catch (DateTimeParseException ignored) {
            // fallthrough
        }
        throw BusinessException.badRequest(label + "格式不正确，请使用 yyyy-MM-dd 格式");
    }

    public static LocalDate requireDate(String raw, String label) {
        LocalDate value = date(raw, label);
        if (value == null) {
            throw BusinessException.badRequest("请填写" + label);
        }
        return value;
    }

    public static LocalTime time(String raw, String label) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String s = raw.trim();
        try {
            return LocalTime.parse(s);
        } catch (DateTimeParseException ignored) {
            // continue
        }
        for (String pattern : new String[]{"HH:mm", "H:mm", "HH:mm:ss"}) {
            try {
                return LocalTime.parse(s, DateTimeFormatter.ofPattern(pattern));
            } catch (DateTimeParseException ignored) {
                // continue
            }
        }
        throw BusinessException.badRequest(label + "格式不正确，请使用 HH:mm 格式");
    }

    public static LocalTime requireTime(String raw, String label) {
        LocalTime value = time(raw, label);
        if (value == null) {
            throw BusinessException.badRequest("请填写" + label);
        }
        return value;
    }

    /** 解析 benefits 字段：支持数组或换行/逗号分隔字符串，统一存为换行分隔文本。 */
    public static String benefitsToText(Object benefits) {
        if (benefits == null) {
            return null;
        }
        List<String> lines = new ArrayList<>();
        if (benefits instanceof Iterable<?> iterable) {
            for (Object item : iterable) {
                if (item != null) {
                    String s = String.valueOf(item).trim();
                    if (!s.isEmpty()) {
                        lines.add(s);
                    }
                }
            }
        } else {
            String text = String.valueOf(benefits).replace("\r\n", "\n").replace('\r', '\n');
            for (String item : text.split("\n")) {
                String s = item.trim();
                if (!s.isEmpty()) {
                    lines.add(s);
                }
            }
        }
        if (lines.isEmpty()) {
            return null;
        }
        return String.join("\n", lines);
    }

    public static List<String> benefitsToList(String text) {
        List<String> result = new ArrayList<>();
        if (text == null || text.isBlank()) {
            return result;
        }
        for (String item : text.replace("\r\n", "\n").replace('\r', '\n').split("\n")) {
            String s = item.trim();
            if (!s.isEmpty()) {
                result.add(s);
            }
        }
        return result;
    }
}
