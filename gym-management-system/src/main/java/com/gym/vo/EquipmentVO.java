package com.gym.vo;

import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
public class EquipmentVO {

    private Long id;
    private String equipmentNo;
    private String name;
    private String category;
    private Long venueId;
    private String venueName;
    private String brand;
    private Integer quantity;
    private String status;
    private LocalDate purchaseDate;
    private LocalDate lastMaintenanceDate;
    private LocalDate nextMaintenanceDate;
    private String remark;
    private Long usageCount;
    private LocalDateTime createdAt;
}
