package com.gym.vo;

/**
 * MemberClassVO（继承 ClassVO）。
 */
public class MemberClassVO extends ClassVO {

    private Boolean booked;
    private Long myBookingId;
    private Boolean conflict;

    public Boolean getBooked() {
        return booked;
    }

    public void setBooked(Boolean booked) {
        this.booked = booked;
    }

    public Long getMyBookingId() {
        return myBookingId;
    }

    public void setMyBookingId(Long myBookingId) {
        this.myBookingId = myBookingId;
    }

    public Boolean getConflict() {
        return conflict;
    }

    public void setConflict(Boolean conflict) {
        this.conflict = conflict;
    }

}
