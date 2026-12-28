package com.gym.vo;

import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
public class StudentVO {

    private Long memberId;
    private String memberNo;
    private String name;
    private String gender;
    private Integer age;
    private String phone;
    private String activeCardName;
    private Long checkinCount;
    private LocalDateTime lastCheckinAt;
    private Long coachSessions;
    private Long classSessions;
    private Long totalSessions;
    private LocalDate lastTrainingAt;
}
