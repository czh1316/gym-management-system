package com.gym.vo;

import lombok.Data;

import java.time.LocalTime;

@Data
public class MemberVenueVO {

    private Long id;
    private String name;
    private String type;
    private String location;
    private Integer capacity;
    private String status;
    private LocalTime openTime;
    private LocalTime closeTime;
}
