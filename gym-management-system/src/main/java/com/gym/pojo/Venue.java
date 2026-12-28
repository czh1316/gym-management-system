package com.gym.pojo;

import lombok.Data;

import java.time.LocalDateTime;
import java.time.LocalTime;

@Data
public class Venue {

    private Long id;
    private String name;
    private String type;
    private String location;
    private Integer capacity;
    private String status;
    private LocalTime openTime;
    private LocalTime closeTime;
    private String description;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
