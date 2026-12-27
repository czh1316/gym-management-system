package com.gym.vo;

import java.time.LocalDate;
import java.time.LocalDateTime;

/**
 * StudentVO。
 */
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

    public Long getMemberId() {
        return memberId;
    }

    public void setMemberId(Long memberId) {
        this.memberId = memberId;
    }

    public String getMemberNo() {
        return memberNo;
    }

    public void setMemberNo(String memberNo) {
        this.memberNo = memberNo;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getGender() {
        return gender;
    }

    public void setGender(String gender) {
        this.gender = gender;
    }

    public Integer getAge() {
        return age;
    }

    public void setAge(Integer age) {
        this.age = age;
    }

    public String getPhone() {
        return phone;
    }

    public void setPhone(String phone) {
        this.phone = phone;
    }

    public String getActiveCardName() {
        return activeCardName;
    }

    public void setActiveCardName(String activeCardName) {
        this.activeCardName = activeCardName;
    }

    public Long getCheckinCount() {
        return checkinCount;
    }

    public void setCheckinCount(Long checkinCount) {
        this.checkinCount = checkinCount;
    }

    public LocalDateTime getLastCheckinAt() {
        return lastCheckinAt;
    }

    public void setLastCheckinAt(LocalDateTime lastCheckinAt) {
        this.lastCheckinAt = lastCheckinAt;
    }

    public Long getCoachSessions() {
        return coachSessions;
    }

    public void setCoachSessions(Long coachSessions) {
        this.coachSessions = coachSessions;
    }

    public Long getClassSessions() {
        return classSessions;
    }

    public void setClassSessions(Long classSessions) {
        this.classSessions = classSessions;
    }

    public Long getTotalSessions() {
        return totalSessions;
    }

    public void setTotalSessions(Long totalSessions) {
        this.totalSessions = totalSessions;
    }

    public LocalDate getLastTrainingAt() {
        return lastTrainingAt;
    }

    public void setLastTrainingAt(LocalDate lastTrainingAt) {
        this.lastTrainingAt = lastTrainingAt;
    }

}
