package com.gym.vo;

import lombok.Data;

import java.time.LocalDateTime;
import java.util.List;

@Data
public class CheckinVO {

    private Long id;
    private Long memberId;
    private String memberName;
    private String memberNo;
    private Long venueId;
    private String venueName;
    private LocalDateTime checkinTime;
    private Integer durationMinutes;
    private String intensity;
    private Integer calories;
    private String checkinType;
    private String note;
    private List<EquipmentBrief> equipment;
}
