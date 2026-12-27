package com.gym.vo;

/**
 * MemberCoachVO（继承 CoachVO）。
 */
public class MemberCoachVO extends CoachVO {

    private Integer availableSlots;

    public Integer getAvailableSlots() {
        return availableSlots;
    }

    public void setAvailableSlots(Integer availableSlots) {
        this.availableSlots = availableSlots;
    }

}
