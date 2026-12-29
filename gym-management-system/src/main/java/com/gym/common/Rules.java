package com.gym.common;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * 业务枚举与通用校验/数值工具。所有非法参数统一抛 400 中文提示。
 */
public final class Rules {

    private Rules() {
    }

    public static final Set<String> ROLES = ordered("ADMIN", "COACH", "MEMBER");
    public static final Set<String> GENDERS = ordered("男", "女");
    public static final Set<String> MEMBER_STATUSES = ordered("ACTIVE", "FROZEN");
    public static final Set<String> COACH_STATUSES = ordered("ACTIVE", "INACTIVE");
    public static final Set<String> PLAN_CARD_TYPES = ordered("DURATION", "SESSION");
    public static final Set<String> ACTIVE_INACTIVE = ordered("ACTIVE", "INACTIVE");
    public static final Set<String> PAYMENT_METHODS = ordered("WECHAT", "ALIPAY", "BANK_CARD", "CASH");
    public static final Set<String> MEMBER_PAY_METHODS = ordered("WECHAT", "ALIPAY", "BANK_CARD");
    public static final Set<String> VENUE_TYPES = ordered("力量区", "有氧区", "团课教室", "瑜伽室", "私教区", "格斗区");
    public static final Set<String> VENUE_STATUSES = ordered("ACTIVE", "MAINTENANCE", "INACTIVE");
    public static final Set<String> EQUIPMENT_CATEGORIES = ordered("有氧器械", "力量器械", "自由重量", "康复器械", "瑜伽普拉提", "格斗器材");
    public static final Set<String> EQUIPMENT_STATUSES = ordered("NORMAL", "MAINTENANCE", "SCRAPPED");
    public static final Set<String> COURSE_CATEGORIES = ordered("力量塑形", "瑜伽普拉提", "有氧燃脂", "体能训练", "运动康复", "格斗搏击");
    public static final Set<String> DIFFICULTIES = ordered("初级", "中级", "高级");
    public static final Set<String> INTENSITIES = ordered("LOW", "MEDIUM", "HIGH");
    public static final Set<String> CHECKIN_TYPES = ordered("GYM", "CLASS", "COACH");
    public static final Set<String> FEEDBACK_CATEGORIES = ordered("FACILITY", "COURSE", "SERVICE", "OTHER");
    public static final Set<String> FEEDBACK_STATUSES = ordered("PENDING", "REPLIED");
    public static final Set<String> EXPENSE_CATEGORIES = ordered("房租物业", "员工薪酬", "器械采购", "设备维护", "水电能耗", "市场推广", "其他");
    public static final Set<String> BOOKING_TYPES = ordered("ALL", "CLASS", "COACH");
    public static final Set<String> BOOKING_SCOPES = ordered("all", "upcoming", "history");
    public static final Set<String> CLASS_SCOPES = ordered("all", "upcoming", "history");

    /** 会员自助注册时自定义的登录账号：3-20 位，以字母或中文开头，可含数字/下划线。 */
    public static final Pattern MEMBER_USERNAME_PATTERN =
            Pattern.compile("^[A-Za-z\\u4e00-\\u9fa5][A-Za-z0-9_\\u4e00-\\u9fa5]{2,19}$");
    public static final Pattern MOBILE_PHONE_PATTERN = Pattern.compile("^1[3-9]\\d{9}$");

    public static final DateTimeFormatter HH_MM = DateTimeFormatter.ofPattern("HH:mm");
    public static final DateTimeFormatter MM_DD = DateTimeFormatter.ofPattern("MM-dd");

    private static Set<String> ordered(String... values) {
        return new LinkedHashSet<>(List.of(values));
    }

    public static String requireIn(String value, Set<String> allowed, String label) {
        String v = Params.requireText(value, label);
        if (!allowed.contains(v)) {
            throw BusinessException.badRequest(label + "不正确，可选值：" + String.join("、", allowed));
        }
        return v;
    }

    public static String optionalIn(String value, Set<String> allowed, String label, String fallback) {
        String v = Params.trimToNull(value);
        if (v == null) {
            return fallback;
        }
        if (!allowed.contains(v)) {
            throw BusinessException.badRequest(label + "不正确，可选值：" + String.join("、", allowed));
        }
        return v;
    }

    public static long toLong(Object value) {
        if (value == null) {
            return 0L;
        }
        if (value instanceof Number number) {
            return number.longValue();
        }
        try {
            return Long.parseLong(String.valueOf(value));
        } catch (NumberFormatException ex) {
            return 0L;
        }
    }

    public static BigDecimal toDecimal(Object value) {
        if (value == null) {
            return BigDecimal.ZERO;
        }
        if (value instanceof BigDecimal decimal) {
            return decimal;
        }
        if (value instanceof Number number) {
            return new BigDecimal(number.toString());
        }
        try {
            return new BigDecimal(String.valueOf(value));
        } catch (NumberFormatException ex) {
            return BigDecimal.ZERO;
        }
    }

    public static BigDecimal money(BigDecimal value) {
        return value == null ? BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP) : value.setScale(2, RoundingMode.HALF_UP);
    }

    public static double round1(double value) {
        return Math.round(value * 10.0) / 10.0;
    }

    public static BigDecimal round1(BigDecimal value) {
        if (value == null) {
            return BigDecimal.ZERO;
        }
        return value.setScale(1, RoundingMode.HALF_UP);
    }

    public static long toLongOrZero(Object value) {
        return toLong(value);
    }

    public static String timeRange(LocalDateTime start, LocalDateTime end) {
        if (start == null || end == null) {
            return "";
        }
        return start.format(HH_MM) + "-" + end.format(HH_MM);
    }

    public static long nextSeq(int maxSeq) {
        return (long) maxSeq + 1;
    }

    public static String padNumber(long value, int width) {
        return String.format("%0" + width + "d", value);
    }

    public static boolean isBlank(String value) {
        return value == null || value.trim().isEmpty();
    }

    public static String mmdd(LocalDate date) {
        return date.format(MM_DD);
    }

    /** 将 Map 中可能为 null 的数值规范为 long。 */
    public static Map<String, Object> putLong(Map<String, Object> map, String key) {
        map.put(key, toLong(map.get(key)));
        return map;
    }
}
