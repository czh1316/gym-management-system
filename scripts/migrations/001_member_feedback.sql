-- 在已有的健身房数据库中执行一次。保留会员、订单、预约及已有反馈，不写入演示数据。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `member_feedback` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `member_id` BIGINT NOT NULL,
  `category` VARCHAR(16) NOT NULL COMMENT 'FACILITY / COURSE / SERVICE / OTHER',
  `content` VARCHAR(1000) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `reply` VARCHAR(1000) NULL COMMENT '为空表示待回复',
  `replied_at` DATETIME NULL,
  `admin_id` BIGINT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_feedback_member_time` (`member_id`, `created_at`, `id`),
  KEY `idx_feedback_time` (`created_at`, `id`),
  CONSTRAINT `fk_feedback_member` FOREIGN KEY (`member_id`) REFERENCES `member` (`id`),
  CONSTRAINT `fk_feedback_admin` FOREIGN KEY (`admin_id`) REFERENCES `admin` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='会员意见反馈';
