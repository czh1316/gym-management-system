package com.gym.vo;

import lombok.Data;
import lombok.EqualsAndHashCode;

@Data
@EqualsAndHashCode(callSuper = true)
public class MemberCoachVO extends CoachVO {

    private Integer availableSlots;
}
