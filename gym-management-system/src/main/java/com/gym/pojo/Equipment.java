package com.gym.pojo;

import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
public class Equipment {

    private Long id;
    private String equipmentNo;
    private String name;
    private String category;
    private Long venueId;
    private String brand;
    private Integer quantity;
    private String status;
    private LocalDate purchaseDate;
    private LocalDate lastMaintenanceDate;
    private LocalDate nextMaintenanceDate;
    private String remark;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
