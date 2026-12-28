package com.gym.vo;

import lombok.Data;

import java.time.LocalDateTime;
import java.time.LocalTime;

@Data
public class VenueVO {

    private Long id;
    private String name;
    private String type;
    private String location;
    private Integer capacity;
    private String status;
    private LocalTime openTime;
    private LocalTime closeTime;
    private String description;
    private Long upcomingClasses;
    private Long equipmentCount;
    private LocalDateTime createdAt;
}
