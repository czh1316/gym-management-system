package com.gym.vo;

import lombok.Data;
import lombok.EqualsAndHashCode;

@Data
@EqualsAndHashCode(callSuper = true)
public class MemberClassVO extends ClassVO {

    private Boolean booked;
    private Long myBookingId;
    private Boolean conflict;
}
