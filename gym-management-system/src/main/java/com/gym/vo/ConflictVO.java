package com.gym.vo;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class ConflictVO {

    private String type;
    private String name;
    private LocalDateTime startTime;
    private LocalDateTime endTime;
}
