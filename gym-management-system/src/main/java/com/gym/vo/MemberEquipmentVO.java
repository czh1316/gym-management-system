package com.gym.vo;

import lombok.Data;

@Data
public class MemberEquipmentVO {

    private Long id;
    private String equipmentNo;
    private String name;
    private String category;
    private Long venueId;
    private String venueName;
    private String status;
}
